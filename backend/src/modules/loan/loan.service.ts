import {
  BadRequestException,
  Injectable,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import { MIN_LOAN_ELIGIBILITY_CREDIT_SCORE } from './loan.constants';
import * as crypto from 'crypto';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';

@Injectable()
export class LoanService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly reducingBalance: ReducingBalanceService,
    private readonly fineract: FineractService,
  ) {}

  async createDraft(borrowerId: string, input: CreateLoanDto) {
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new BadRequestException('Borrower is not eligible for a loan');
    }

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(input.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new NotFoundException('Loan product not found or inactive');
    }

    if (product.minPrincipal == null || product.maxPrincipal == null) {
      throw new InternalServerErrorException(
        'LOAN_PRODUCT_CONFIGURATION_INVALID',
      );
    }

    if (
      input.amount < product.minPrincipal ||
      input.amount > product.maxPrincipal
    ) {
      throw new BadRequestException('Loan amount is outside allowed limits');
    }

    if (
      product.repaymentFrequencyType?.code !== 'repaymentFrequency.periodMonths'
    ) {
      throw new InternalServerErrorException(
        'LOAN_PRODUCT_CONFIGURATION_INVALID',
      );
    }

    if (input.termMonths % product.repaymentEvery !== 0) {
      throw new BadRequestException(
        'Loan term is not a valid multiple of the repayment frequency',
      );
    }

    const expectedNumberOfRepayments =
      input.termMonths / product.repaymentEvery;

    if (
      product.minNumberOfRepayments == null ||
      product.maxNumberOfRepayments == null ||
      expectedNumberOfRepayments < product.minNumberOfRepayments ||
      expectedNumberOfRepayments > product.maxNumberOfRepayments
    ) {
      throw new BadRequestException('Loan term is outside allowed limits');
    }

    if (
      input.expectedDisbursementDate &&
      new Date(input.expectedDisbursementDate) <
        new Date(new Date().setHours(0, 0, 0, 0))
    ) {
      throw new BadRequestException(
        'Expected disbursement date cannot be in the past',
      );
    }

    if (input.receivingAccountId) {
      const client = await this.fineract.findClient(borrowerId);
      if (!client) throw new BadRequestException('Fineract client not found');

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        input.receivingAccountId,
      );
      if (!ownsAccount)
        throw new BadRequestException(
          'Receiving account is invalid or not owned by borrower',
        );
    }

    const amount = toDecimal128(input.amount);

    let annualRate = product.interestRatePerPeriod;
    if (product.interestRateFrequencyType?.code === 'interest.month') {
      annualRate *= 12;
    }

    return this.loans.create({
      amount,
      annualInterestRate: toDecimal128(annualRate, 4),
      borrowerId,
      outstandingPrincipal: amount,
      purpose: input.purpose.trim(),
      status: 'DRAFT',
      termMonths: input.termMonths,
      loanProductId: input.loanProductId,
      expectedDisbursementDate: input.expectedDisbursementDate,
      receivingAccountId: input.receivingAccountId,
      productInterestRatePerPeriod: toDecimal128(
        product.interestRatePerPeriod,
        4,
      ),
      productInterestRateFrequencyType:
        product.interestRateFrequencyType?.code ?? '',
      productAmortizationType: product.amortizationType?.code ?? '',
      productInterestType: product.interestType?.code ?? '',
      productRepaymentEvery: product.repaymentEvery,
      productRepaymentFrequencyType: product.repaymentFrequencyType.code,
      expectedNumberOfRepayments,
    });
  }

  async submitLoan(
    borrowerId: string,
    draftId: string,
    input: { expectedTotalRepayment: number },
  ) {
    // 1. Re-check eligibility
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new BadRequestException({
        error: 'ELIGIBILITY_CHANGED',
        message: 'Borrower is no longer eligible',
        reasons: eligibility.reasons,
      });
    }

    // 2. Find Draft or already submitted loan for idempotency
    const loan = await this.loans.findOne({
      _id: draftId,
      borrowerId,
    });
    if (!loan) {
      throw new NotFoundException('Loan not found');
    }

    if (loan.status === 'SUBMITTED' || loan.status === 'PENDING') {
      return loan; // Idempotency: return already submitted loan
    }

    if (loan.status !== 'DRAFT') {
      throw new BadRequestException('Loan is not in DRAFT status');
    }

    // 3. Find Fineract Client & Re-validate Product
    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new BadRequestException('Fineract client not found');

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new BadRequestException({
        error: 'PRODUCT_UNAVAILABLE',
        message: 'Loan product is no longer active or available',
      });
    }

    if (loan.receivingAccountId) {
      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        loan.receivingAccountId,
      );
      if (!ownsAccount)
        throw new BadRequestException(
          'Receiving account is invalid or not owned by borrower',
        );
    }

    const principal = Number(loan.amount.toString());

    if (
      principal < (product.principal?.min || 0) ||
      principal > (product.principal?.max || Infinity)
    ) {
      throw new BadRequestException('Amount is outside allowed product limits');
    }

    let expectedNumberOfRepayments = product.numberOfRepayments;
    if (product.repaymentFrequencyType?.code === 'repaymentFrequency.month') {
      if (loan.termMonths % product.repaymentEvery !== 0) {
        throw new BadRequestException('Term is not a multiple of repaymentEvery');
      }
      expectedNumberOfRepayments = loan.termMonths / product.repaymentEvery;
    }

    if (
      expectedNumberOfRepayments < (product.numberOfRepayments || 0) ||
      (product.term?.max && loan.termMonths > product.term.max) ||
      (product.term?.min && loan.termMonths < product.term.min)
    ) {
      throw new BadRequestException('Term is outside allowed product limits');
    }

    let annualRate = product.interestRatePerPeriod;
    if (product.interestRateFrequencyType?.code === 'interest.month') {
      annualRate *= 12;
    }

    const expectedDisbursementDate = loan.expectedDisbursementDate
      ? new Date(loan.expectedDisbursementDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const submittedOnDate = new Date().toISOString().slice(0, 10);

    const scheduleResponse = await this.fineract.calculateLoanSchedule({
      clientId: Number(client.id),
      productId: Number(product.id),
      principal: principal,
      loanTermFrequency: loan.termMonths,
      loanTermFrequencyType: 2,
      loanType: 'individual',
      numberOfRepayments: expectedNumberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType?.id,
      interestRatePerPeriod: product.interestRatePerPeriod,
      amortizationType: product.amortizationType?.id,
      interestType: product.interestType?.id,
      interestCalculationPeriodType: 1,
      transactionProcessingStrategyCode: '1',
      expectedDisbursementDate,
      submittedOnDate,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
    });

    const installments = (scheduleResponse.periods || [])
      .filter((p) => p.period && p.period > 0)
      .map((p) => {
        let dueDate = new Date(expectedDisbursementDate);
        if (p.dueDate && p.dueDate.length >= 3) {
          dueDate = new Date(
            Date.UTC(p.dueDate[0], p.dueDate[1] - 1, p.dueDate[2]),
          );
        }
        return {
          installmentNumber: p.period!,
          dueDate,
          principal: p.principalDue || 0,
          interest: p.interestDue || 0,
          total: p.totalDueForPeriod || 0,
        };
      });

    const fingerprintData = {
      draftId,
      loanProductId: product.id,
      principal,
      currency: product.currency?.code,
      termMonths: loan.termMonths,
      expectedNumberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType?.code,
      interestRatePerPeriod: product.interestRatePerPeriod,
      interestRateFrequencyType: product.interestRateFrequencyType?.code,
      interestType: product.interestType?.code,
      amortizationType: product.amortizationType?.code,
      expectedDisbursementDate,
      installments: installments.map((i) => ({
        installmentNumber: i.installmentNumber,
        dueDate: i.dueDate.toISOString().slice(0, 10),
        principal: i.principal,
        interest: i.interest,
        total: i.total,
      })),
      summary: {
        totalPrincipal: scheduleResponse.totalPrincipalExpected || 0,
        totalInterest: scheduleResponse.totalInterestCharged || 0,
        totalRepayment: scheduleResponse.totalRepaymentExpected || 0,
      },
    };

    const currentFingerprint = this.generatePreviewFingerprint(fingerprintData);

    // 4. Staleness check
    if (currentFingerprint !== input.previewFingerprint) {
      throw new BadRequestException({
        error: 'LOAN_PREVIEW_STALE',
        message:
          'Loan product terms have changed. Please review the new repayment schedule.',
      });
    }

    const currentTotalRepayment = scheduleResponse.totalRepaymentExpected || 0;

    // 5. Update Loan to SUBMITTED
    const updated = await this.loans.findOneAndUpdate(
      { _id: draftId, status: 'DRAFT', borrowerId },
      {
        $set: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
          termsSnapshottedAt: new Date(),
          currency: product.currency?.code,
          annualInterestRate: toDecimal128(annualRate, 4),
          expectedNumberOfRepayments,
          productInterestRatePerPeriod: toDecimal128(
            product.interestRatePerPeriod,
            4,
          ),
          productInterestRateFrequencyType:
            product.interestRateFrequencyType?.code ?? '',
          productAmortizationType: product.amortizationType?.code ?? '',
          productInterestType: product.interestType?.code ?? '',
          productRepaymentEvery: product.repaymentEvery,
          productRepaymentFrequencyType: product.repaymentFrequencyType.code,
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new BadRequestException(
        'Failed to submit loan. It may have been concurrently modified.',
      );
    }

    // 6. Record Audit Event
    await this.auditLogs.create({
      action: 'LOAN_SUBMITTED',
      actorUserId: borrowerId,
      result: 'SUCCESS',
      targetId: String(updated._id),
      targetType: 'LOAN',
      metadata: {
        amount: principal,
        currency: updated.currency,
        termMonths: updated.termMonths,
        loanProductId: updated.loanProductId,
        submittedAt: updated.submittedAt,
        previewFingerprint: currentFingerprint,
        termsSnapshottedAt: updated.termsSnapshottedAt,
      },
    });

    return updated;
  }

  async previewRepayment(
    borrowerId: string,
    draftId: string,
  ): Promise<RepaymentPreviewResponse> {
    const loan = await this.loans.findOne({ _id: draftId, borrowerId });
    if (!loan) throw new NotFoundException('Loan draft not found');
    if (loan.status !== 'DRAFT')
      throw new BadRequestException('Can only preview DRAFT loans');

    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new BadRequestException('Fineract client not found');

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product)
      throw new InternalServerErrorException(
        'Loan product not found in Fineract',
      );

    const principal = Number(loan.amount.toString());
    const expectedDisbursementDate = loan.expectedDisbursementDate
      ? new Date(loan.expectedDisbursementDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const submittedOnDate = new Date().toISOString().slice(0, 10);

    const scheduleResponse = await this.fineract.calculateLoanSchedule({
      clientId: Number(client.id),
      productId: Number(product.id),
      principal: principal,
      loanTermFrequency: loan.termMonths,
      loanTermFrequencyType: 2, // 2 = Months
      loanType: 'individual',
      numberOfRepayments:
        loan.expectedNumberOfRepayments || product.numberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType?.id,
      interestRatePerPeriod: product.interestRatePerPeriod,
      amortizationType: product.amortizationType?.id,
      interestType: product.interestType?.id,
      interestCalculationPeriodType: 1, // Same as repayment period
      transactionProcessingStrategyCode: '1',
      expectedDisbursementDate,
      submittedOnDate,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
    });

    const installments = (scheduleResponse.periods || [])
      .filter((p) => p.period && p.period > 0)
      .map((p) => {
        let dueDate = new Date(expectedDisbursementDate);
        if (p.dueDate && p.dueDate.length >= 3) {
          dueDate = new Date(
            Date.UTC(p.dueDate[0], p.dueDate[1] - 1, p.dueDate[2]),
          );
        }
        return {
          installmentNumber: p.period!,
          dueDate,
          principal: p.principalDue || 0,
          interest: p.interestDue || 0,
          total: p.totalDueForPeriod || 0,
        };
      });

    const fingerprintData = {
      draftId,
      loanProductId: product.id,
      principal,
      currency: product.currency?.code,
      termMonths: loan.termMonths,
      expectedNumberOfRepayments: loan.expectedNumberOfRepayments || product.numberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType?.code,
      interestRatePerPeriod: product.interestRatePerPeriod,
      interestRateFrequencyType: product.interestRateFrequencyType?.code,
      interestType: product.interestType?.code,
      amortizationType: product.amortizationType?.code,
      expectedDisbursementDate,
      installments: installments.map((i) => ({
        installmentNumber: i.installmentNumber,
        dueDate: i.dueDate.toISOString().slice(0, 10),
        principal: i.principal,
        interest: i.interest,
        total: i.total,
      })),
      summary: {
        totalPrincipal: scheduleResponse.totalPrincipalExpected || 0,
        totalInterest: scheduleResponse.totalInterestCharged || 0,
        totalRepayment: scheduleResponse.totalRepaymentExpected || 0,
      },
    };

    return {
      draftId,
      principal,
      totalInterest: scheduleResponse.totalInterestCharged || 0,
      totalRepayment: scheduleResponse.totalRepaymentExpected || 0,
      numberOfRepayments: installments.length,
      installments,
      previewFingerprint: this.generatePreviewFingerprint(fingerprintData),
    };
  }

  private money(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private generatePreviewFingerprint(data: any): string {
    const canonicalString = JSON.stringify(data, (key, value) => {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        return Object.keys(value)
          .sort()
          .reduce((acc, k) => {
            acc[k] = value[k];
            return acc;
          }, {} as any);
      }
      return value;
    });
    return crypto.createHash('sha256').update(canonicalString).digest('hex');
  }

  async checkEligibility(borrowerId: string): Promise<LoanEligibilityResponse> {
    const reasons: string[] = [];

    const user = await this.users
      .findOne({ id: borrowerId })
      .select('+transactionPinHash')
      .lean()
      .exec();
    if (!user) {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'User was not found',
      });
    }

    if (!user.roles.includes('BORROWER')) {
      reasons.push('NOT_BORROWER');
    }

    if (user.status !== 'ACTIVE') {
      reasons.push('ACCOUNT_NOT_ACTIVE');
    }

    if (user.ekycStatus !== 'APPROVED') {
      reasons.push('EKYC_NOT_VERIFIED');
    }

    if (!user.transactionPinHash) {
      reasons.push('TRANSACTION_PIN_NOT_CONFIGURED');
    }

    const profile = await this.borrowerProfiles
      .findOne({ userId: borrowerId })
      .lean()
      .exec();

    // Debt Group 3+ / Severe current delinquency
    if (
      !profile ||
      profile.debtGroup === null ||
      profile.debtGroup === undefined
    ) {
      reasons.push('RISK_DATA_UNAVAILABLE');
    } else if (profile.debtGroup >= 3) {
      reasons.push('SEVERE_DELINQUENCY');
    }

    if (
      !profile ||
      profile.creditScore === null ||
      profile.creditScore === undefined
    ) {
      reasons.push('CREDIT_SCORE_UNAVAILABLE');
    } else if (profile.creditScore < MIN_LOAN_ELIGIBILITY_CREDIT_SCORE) {
      reasons.push('CREDIT_SCORE_TOO_LOW');
    }

    return {
      eligible: reasons.length === 0,
      reasons,
    };
  }

  async listProducts(borrowerId: string): Promise<LoanProductResponse[]> {
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      // Return empty products if borrower is not eligible.
      // This protects the backend from exposing financial configs to ineligible users.
      return [];
    }

    const fineractProducts = await this.fineract.listLoanProducts();
    return fineractProducts.map((p) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      description: p.description,
      currency: p.currency,
      principal: {
        default: p.principal,
        min: p.minPrincipal,
        max: p.maxPrincipal,
      },
      term: {
        default: p.numberOfRepayments,
        min: p.minNumberOfRepayments,
        max: p.maxNumberOfRepayments,
      },
      termFrequencyType: p.repaymentFrequencyType.value,
      interest: {
        default: p.interestRatePerPeriod,
        min: p.minInterestRatePerPeriod,
        max: p.maxInterestRatePerPeriod,
      },
      interestFrequencyType: p.interestRateFrequencyType.value,
      amortizationType: p.amortizationType.value,
      interestType: p.interestType.value,
    }));
  }

  listMine(borrowerId: string) {
    return this.loans.find({ borrowerId }).sort({ createdAt: -1 }).exec();
  }

  marketplace() {
    return this.loans
      .find({ status: { $in: ['APPROVED', 'FUNDING'] } })
      .select(
        'amount annualInterestRate fundedAmount id purpose status termMonths -_id',
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.loans.findOne({ borrowerId, id: loanId }).exec();
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }
    return this.reducingBalance.calculate(
      decimalToSafeNumber(loan.amount),
      decimalToSafeNumber(loan.annualInterestRate),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
    );
  }
}
