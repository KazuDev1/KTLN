import { Injectable, Logger, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SubmitLoanDto } from './dto/submit-loan.dto';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import * as crypto from 'crypto';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { CREDIT_SCORING_PORT } from '@integrations/credit-scoring.port';
import type { CreditScoringPort } from '@integrations/credit-scoring.port';
import type {
  FineractClient,
  FineractLoanProduct,
  FineractLoanSchedule,
} from '@integrations/integration.types';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { deriveExpectedDisbursementDate } from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const DEV_DEBT_GROUP_POLICY = {
  GROUP_1_MAX_DPD: 9,
  GROUP_2_MAX_DPD: 90,
  GROUP_3_MAX_DPD: 180,
  GROUP_4_MAX_DPD: 360,
};

function determineDebtGroup(dpd: number): number {
  if (dpd <= DEV_DEBT_GROUP_POLICY.GROUP_1_MAX_DPD) return 1;
  if (dpd <= DEV_DEBT_GROUP_POLICY.GROUP_2_MAX_DPD) return 2;
  if (dpd <= DEV_DEBT_GROUP_POLICY.GROUP_3_MAX_DPD) return 3;
  if (dpd <= DEV_DEBT_GROUP_POLICY.GROUP_4_MAX_DPD) return 4;
  return 5;
}

function calculateDaysPastDue(coreLoan: any): number {
  if (coreLoan.summary?.daysInArrears != null) {
    return coreLoan.summary.daysInArrears;
  }

  if (coreLoan.repaymentSchedule?.periods) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let earliestOverdue: Date | null = null;
    for (const period of coreLoan.repaymentSchedule.periods) {
      if (
        period.totalOutstandingForPeriod &&
        period.totalOutstandingForPeriod > 0
      ) {
        if (period.dueDate && period.dueDate.length >= 3) {
          const [y, m, d] = period.dueDate;
          const pd = new Date(y, m - 1, d);
          pd.setHours(0, 0, 0, 0);
          if (pd < today) {
            if (!earliestOverdue || pd < earliestOverdue) {
              earliestOverdue = pd;
            }
          }
        }
      }
    }

    if (earliestOverdue) {
      const diffTime = today.getTime() - earliestOverdue.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return Math.max(0, diffDays);
    }
  }

  return 0;
}

function isMonthlyRepaymentFrequency(product: FineractLoanProduct): boolean {
  const code = product.repaymentFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.repaymentFrequencyType?.value?.toLowerCase() ?? '';
  return code === 'repaymentfrequency.periodmonths' || code === 'repaymentfrequency.month' || code.endsWith('.months') || value === 'months' || value === 'month';
}

function isMonthlyInterestFrequency(product: FineractLoanProduct): boolean {
  const code = product.interestRateFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.interestRateFrequencyType?.value?.toLowerCase() ?? '';
  return code === 'interest.month' || code.endsWith('.months') || value.includes('month');
}

function scheduleFeeAmount(schedule: FineractLoanSchedule): number {
  const summaryFees = [
    schedule.totalFeeChargesCharged,
    schedule.totalFeeChargesDue,
  ]
    .filter((value): value is number => value != null)
    .map((value) => Number(value) || 0);
  if (summaryFees.length > 0) {
    return Math.max(...summaryFees);
  }
  return (schedule.periods ?? []).reduce(
    (total, period) => total + Number(period.feeChargesDue ?? 0),
    0,
  );
}

function scheduleTotalRepayment(
  schedule: FineractLoanSchedule,
  principal: number,
  interest: number,
  fees: number,
): number {
  const base = principal + interest;
  const expected = Number(schedule.totalRepaymentExpected ?? 0);
  // Fineract normally includes disbursement fees in totalRepaymentExpected.
  // If a connector returns the base total only, add the fee exactly once.
  return expected >= base + fees - 0.01 ? expected : base + fees;
}

function productChargesForSchedule(product: FineractLoanProduct) {
  return (product.charges ?? [])
    .filter((charge) => charge.id != null && !charge.penalty)
    .map((charge) => ({
      chargeId: charge.id,
      amount: Number(charge.amount ?? charge.amountOrPercentage ?? 0),
      chargeTimeType: charge.chargeTimeType?.id,
      chargeCalculationType: charge.chargeCalculationType?.id,
      chargePaymentMode: charge.chargePaymentMode?.id,
    }))
    .filter(
      (charge) =>
        charge.chargeTimeType != null &&
        charge.chargeCalculationType != null,
    );
}

function platformFeeMetadata(product: FineractLoanProduct) {
  const charge = (product.charges ?? []).find(
    (item) =>
      !item.penalty &&
      item.name?.toLowerCase().includes('platform service fee'),
  );
  if (!charge) return undefined;
  const calculationCode = charge.chargeCalculationType?.code?.toLowerCase() ?? '';
  const timeCode = charge.chargeTimeType?.code?.toLowerCase() ?? '';
  return {
    name: charge.name ?? 'P2P Platform Service Fee',
    calculationType: calculationCode.includes('percent.of.amount')
      ? 'PERCENT_OF_AMOUNT'
      : charge.chargeCalculationType?.code ?? 'PERCENT_OF_AMOUNT',
    rate: Number(charge.amount ?? charge.amountOrPercentage ?? 0),
    chargeTime: timeCode.includes('disbursement')
      ? 'DISBURSEMENT'
      : charge.chargeTimeType?.code ?? 'DISBURSEMENT',
    currency: charge.currency?.code ?? product.currency?.code,
  };
}

@Injectable()
export class LoanService {
  private readonly logger = new Logger(LoanService.name);

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name)
    private readonly borrowerProfiles: Model<BorrowerProfile>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @Inject(CREDIT_SCORING_PORT)
    private readonly creditScoring: CreditScoringPort,
    private readonly reducingBalance: ReducingBalanceService,
    private readonly fineract: FineractService,
    private readonly notifications: NotificationService,
    private readonly creditScore: CreditScoreService,
  ) {}

  /**
   * Build the complete calculateLoanSchedule request in one place.  Preview
   * and submit must use byte-for-byte equivalent financial inputs; submit is
   * only allowed to revalidate the same request before accepting the draft.
   */
  private buildFineractScheduleInput(
    loan: Loan,
    product: FineractLoanProduct,
    client: FineractClient,
  ) {
    if (!client?.id) {
      throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    }
    if (!product.transactionProcessingStrategyCode) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }
    if (product.repaymentFrequencyType?.id == null ||
        product.interestRateFrequencyType?.id == null ||
        product.amortizationType?.id == null ||
        product.interestType?.id == null ||
        product.interestCalculationPeriodType?.id == null) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    const principal = Number(loan.amount.toString());
    const acceptedRate = Number(loan.acceptedInterestRatePerPeriod.toString());
    const expectedDisbursementDate = this.canonicalExpectedDisbursementDate(loan);
    const submittedOnDate = this.canonicalSubmittedOnDate(expectedDisbursementDate);
    const expectedNumberOfRepayments = isMonthlyRepaymentFrequency(product)
      ? loan.termMonths / product.repaymentEvery
      : product.numberOfRepayments;
    if (!Number.isInteger(expectedNumberOfRepayments) || expectedNumberOfRepayments <= 0) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Term is not a valid multiple of repaymentEvery',
      });
    }

    const productCharges = productChargesForSchedule(product);
    return {
      clientId: Number(client.id),
      productId: Number(product.id),
      principal,
      loanTermFrequency: loan.termMonths,
      loanTermFrequencyType: 2,
      loanType: 'individual',
      numberOfRepayments: expectedNumberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType.id,
      interestRatePerPeriod: acceptedRate,
      interestRateFrequencyType: product.interestRateFrequencyType.id,
      amortizationType: product.amortizationType.id,
      interestType: product.interestType.id,
      interestCalculationPeriodType: product.interestCalculationPeriodType.id,
      transactionProcessingStrategyCode:
        product.transactionProcessingStrategyCode,
      expectedDisbursementDate,
      submittedOnDate,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
      ...(productCharges.length ? { charges: productCharges } : {}),
    };
  }

  private canonicalExpectedDisbursementDate(loan: Loan): string {
    if (!loan.expectedDisbursementDate) {
      throw new AppException(ErrorCode.LOAN_EXPECTED_DISBURSEMENT_DATE_MISSING);
    }
    const date = new Date(loan.expectedDisbursementDate);
    if (Number.isNaN(date.getTime())) {
      throw new AppException(ErrorCode.LOAN_EXPECTED_DISBURSEMENT_DATE_INVALID);
    }
    return date.toISOString().slice(0, 10);
  }

  private canonicalSubmittedOnDate(expectedDisbursementDate: string): string {
    const date = new Date(`${expectedDisbursementDate}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  }

  private async getEffectiveBorrowingLimit(
    borrowerId: string,
    product: FineractLoanProduct,
  ) {
    if (product.minPrincipal == null || product.maxPrincipal == null) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
    if (!creditProfile.band) throw new AppException(ErrorCode.CREDIT_SCORE_INVALID);
    const effectiveMinPrincipal = product.minPrincipal;
    const effectiveMaxPrincipal = Math.min(product.maxPrincipal, creditProfile.maxLoanAmount);

    return {
      creditScore: creditProfile.score,
      borrowerMinPrincipal: product.minPrincipal,
      borrowerMaxPrincipal: creditProfile.maxLoanAmount,
      effectiveMinPrincipal,
      effectiveMaxPrincipal,
      eligibleForProduct: effectiveMinPrincipal <= effectiveMaxPrincipal,
    };
  }

  private throwAmountOutsideEligibleLimit(limit: {
    creditScore: number;
    borrowerMaxPrincipal: number;
    effectiveMinPrincipal: number;
    effectiveMaxPrincipal: number;
  }, requestedAmount: number, productMaxPrincipal: number): never {
    throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
      details: {
        requestedAmount,
        creditLimit: limit.borrowerMaxPrincipal,
        productLimit: productMaxPrincipal,
        effectiveLimit: limit.effectiveMaxPrincipal,
      },
    });
  }

  async createDraft(borrowerId: string, input: CreateLoanDto) {
    const expectedDisbursementDate = deriveExpectedDisbursementDate();
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        message: 'Borrower is not eligible for a loan',
        details: { reasons: eligibility.reasons },
      });
    }

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(input.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE, {
        message: 'Loan product not found or inactive',
      });
    }

    const effectiveLimit = await this.getEffectiveBorrowingLimit(
      borrowerId,
      product,
    );
    if (
      !effectiveLimit.eligibleForProduct ||
      input.amount < effectiveLimit.effectiveMinPrincipal ||
      input.amount > effectiveLimit.effectiveMaxPrincipal
    ) {
      this.throwAmountOutsideEligibleLimit(effectiveLimit, input.amount, product.maxPrincipal!);
    }

    if (
      product.minInterestRatePerPeriod == null ||
      product.maxInterestRatePerPeriod == null ||
      product.interestRatePerPeriod < product.minInterestRatePerPeriod ||
      product.interestRatePerPeriod > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    if (
      input.requestedInterestRate < product.minInterestRatePerPeriod ||
      input.requestedInterestRate > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_INTEREST_RATE_OUT_OF_RANGE);
    }

    if (!isMonthlyRepaymentFrequency(product)) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    if (input.termMonths % product.repaymentEvery !== 0) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Loan term is not a valid multiple of the repayment frequency',
      });
    }

    const expectedNumberOfRepayments =
      input.termMonths / product.repaymentEvery;

    if (
      product.minNumberOfRepayments == null ||
      product.maxNumberOfRepayments == null ||
      expectedNumberOfRepayments < product.minNumberOfRepayments ||
      expectedNumberOfRepayments > product.maxNumberOfRepayments
    ) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Loan term is outside allowed limits',
      });
    }

    if (input.receivingAccountId) {
      const client = await this.fineract.findClient(borrowerId);
      if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        input.receivingAccountId,
      );
      if (!ownsAccount)
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
    }

    const amount = toDecimal128(input.amount);

    let annualRate = input.requestedInterestRate;
    if (isMonthlyInterestFrequency(product)) {
      annualRate *= 12;
    }

    return this.loans.create({
      amount,
      annualInterestRate: toDecimal128(annualRate, 4),
      borrowerId,
      outstandingPrincipal: amount,
      purpose: input.purpose?.trim() || '',
      status: 'DRAFT',
      termMonths: input.termMonths,
      loanProductId: input.loanProductId,
      expectedDisbursementDate,
      receivingAccountId: input.receivingAccountId,
      acceptedInterestRatePerPeriod: toDecimal128(
        input.requestedInterestRate,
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

  async submitLoan(borrowerId: string, draftId: string, input: SubmitLoanDto) {
    // 1. Re-check eligibility
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        details: { reasons: eligibility.reasons },
      });
    }

    // 2. Find Draft or already submitted loan for idempotency
    const loan = await this.loans.findOne({
      id: draftId,
      borrowerId,
    });
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    if (loan.status === 'SUBMITTED') {
      return loan; // Idempotency: return already submitted loan
    }

    if (loan.status !== 'DRAFT') {
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    }

    // 3. Resolve the canonical Fineract client for every schedule request.
    // The Mongo borrower UUID is never a valid Fineract clientId.
    const client = await this.fineract.findClient(borrowerId);
    if (!client) {
      throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
    }
    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product || product.status !== 'loanProduct.active') {
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE);
    }

    if (loan.receivingAccountId) {
      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        loan.receivingAccountId,
      );
      if (!ownsAccount)
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
    }

    const principal = Number(loan.amount.toString());
    const effectiveLimit = await this.getEffectiveBorrowingLimit(
      borrowerId,
      product,
    );
    if (
      !effectiveLimit.eligibleForProduct ||
      principal < effectiveLimit.effectiveMinPrincipal ||
      principal > effectiveLimit.effectiveMaxPrincipal
    ) {
      this.throwAmountOutsideEligibleLimit(effectiveLimit, principal, product.maxPrincipal!);
    }

    const acceptedRate = Number(loan.acceptedInterestRatePerPeriod.toString());
    if (
      product.minInterestRatePerPeriod == null ||
      product.maxInterestRatePerPeriod == null ||
      acceptedRate < product.minInterestRatePerPeriod ||
      acceptedRate > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE, {
        message: 'Product interest rate limits have changed. Re-preview required.',
      });
    }

    let expectedNumberOfRepayments = product.numberOfRepayments;
    if (isMonthlyRepaymentFrequency(product)) {
      if (loan.termMonths % product.repaymentEvery !== 0) {
        throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
          message: 'Term is not a multiple of repaymentEvery',
        });
      }
      expectedNumberOfRepayments = loan.termMonths / product.repaymentEvery;
    }

    if (
      (product.maxNumberOfRepayments &&
        loan.termMonths > product.maxNumberOfRepayments) ||
      (product.minNumberOfRepayments &&
        loan.termMonths < product.minNumberOfRepayments)
    ) {
      throw new AppException(ErrorCode.LOAN_TERM_INVALID, {
        message: 'Term is outside allowed product limits',
      });
    }

    let annualRate = acceptedRate;
    if (isMonthlyInterestFrequency(product)) {
      annualRate *= 12;
    }

    const scheduleInput = this.buildFineractScheduleInput(loan, product, client);
    // Keep the validation above as an explicit submit-time guard, while the
    // canonical builder remains the sole owner of the actual Fineract mapping.
    expectedNumberOfRepayments = scheduleInput.numberOfRepayments;
    const expectedDisbursementDate = scheduleInput.expectedDisbursementDate;
    const scheduleResponse = await this.fineract.calculateLoanSchedule(scheduleInput);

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
      interestRatePerPeriod: acceptedRate,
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
        totalInterest: Number(scheduleResponse.totalInterestCharged || 0),
        platformFee: scheduleFeeAmount(scheduleResponse),
        totalFees: scheduleFeeAmount(scheduleResponse),
        totalCost:
          Number(scheduleResponse.totalInterestCharged || 0) +
          scheduleFeeAmount(scheduleResponse),
        totalRepayment: scheduleTotalRepayment(
          scheduleResponse,
          principal,
          Number(scheduleResponse.totalInterestCharged || 0),
          scheduleFeeAmount(scheduleResponse),
        ),
      },
    };

    const currentFingerprint = this.generatePreviewFingerprint(fingerprintData);

    // 4. Staleness check
    if (currentFingerprint !== input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    // 5. Update Loan to SUBMITTED
    const updated = await this.loans.findOneAndUpdate(
      { id: draftId, status: 'DRAFT', borrowerId },
      {
        $set: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
          termsSnapshottedAt: new Date(),
          currency: product.currency?.code,
          annualInterestRate: toDecimal128(annualRate, 4),
          expectedNumberOfRepayments,
          acceptedInterestRatePerPeriod: toDecimal128(acceptedRate, 4),
          productInterestRateFrequencyType:
            product.interestRateFrequencyType?.code ?? '',
          productAmortizationType: product.amortizationType?.code ?? '',
          productInterestType: product.interestType?.code ?? '',
          productRepaymentEvery: product.repaymentEvery,
          productRepaymentFrequencyType: product.repaymentFrequencyType.code,
          acceptedPlatformFee: toDecimal128(scheduleFeeAmount(scheduleResponse), 4),
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new AppException(ErrorCode.LOAN_SUBMISSION_FAILED);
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

    // 7. Trigger AI Scoring in background
    this.executeAiScoring(String(updated._id)).catch((err) => {
      this.logger.error(
        `Background AI scoring failed for loan ${updated._id}`,
        err.stack,
      );
    });

    return updated;
  }

  async executeAiScoring(loanId: string) {
    // 1. Fetch loan and lock state for scoring
    const loan = await this.loans.findOneAndUpdate(
      {
        _id: loanId,
        status: 'SUBMITTED',
        aiScoringStatus: { $ne: 'COMPLETED' },
      },
      { $set: { status: 'CREDIT_ASSESSMENT', aiScoringStatus: 'RUNNING' } },
      { new: true },
    );

    if (!loan) {
      this.logger.log(
        `Loan ${loanId} is not in SUBMITTED state or already scored. Skipping AI scoring.`,
      );
      return;
    }

    // 2. Fetch Borrower Profile
    const profile = await this.borrowerProfiles
      .findOne({ userId: loan.borrowerId })
      .lean()
      .exec();

    // Simulate AI Service Call
    try {
      this.logger.log(`[AI Scoring] Starting for Loan ${loanId}`);

      const features = {
        creditScore: profile?.creditScore ?? null,
        amount: Number(loan.amount?.toString() ?? '0'),
        termMonths: loan.termMonths,
        purpose: loan.purpose,
      };

      const aiResponse = await this.creditScoring.scoreLoan(loanId, features);

      // 3. Update Loan with AI results
      await this.loans.findByIdAndUpdate(loanId, {
        $set: {
          aiRiskScore: aiResponse.score,
          aiProbabilityOfDefault: aiResponse.probabilityOfDefault,
          aiRiskLevel: aiResponse.riskLevel,
          aiRecommendation: aiResponse.recommendation,
          aiModelVersion: aiResponse.modelVersion,
          aiScoredAt: new Date(),
          aiScoringStatus: 'COMPLETED',
        },
      });

      // 4. Audit Log
      await this.auditLogs.create({
        action: 'AI_SCORING_COMPLETED',
        actorUserId: 'system',
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          modelVersion: aiResponse.modelVersion,
          score: aiResponse.score,
          riskLevel: aiResponse.riskLevel,
        },
      });

      this.logger.log(`[AI Scoring] Completed for Loan ${loanId}`);
    } catch (error) {
      this.logger.error(
        `[AI Scoring] Failed for Loan ${loanId}`,
        error instanceof Error ? error.stack : String(error),
      );

      // 5. Recovery: Update aiScoringStatus to RETRY_REQUIRED, keep status as CREDIT_ASSESSMENT
      await this.loans.findByIdAndUpdate(loanId, {
        $set: { aiScoringStatus: 'RETRY_REQUIRED' },
      });

      await this.auditLogs.create({
        action: 'AI_SCORING_FAILED',
        actorUserId: 'system',
        result: 'FAILURE',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  async previewRepayment(
    borrowerId: string,
    draftId: string,
  ): Promise<RepaymentPreviewResponse> {
    const loan = await this.loans.findOne({ id: draftId, borrowerId });
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND, { message: 'Loan draft not found' });
    if (loan.status !== 'DRAFT')
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT, { message: 'Can only preview DRAFT loans' });

    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product)
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE, {
        message: 'Loan product not found in Fineract',
      });
    const scheduleInput = this.buildFineractScheduleInput(loan, product, client);
    const principal = scheduleInput.principal;
    const expectedDisbursementDate = scheduleInput.expectedDisbursementDate;
    const expectedNumberOfRepayments = scheduleInput.numberOfRepayments;
    const scheduleResponse = await this.fineract.calculateLoanSchedule(scheduleInput);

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

    const platformFee = scheduleFeeAmount(scheduleResponse);
    const totalInterest = Number(scheduleResponse.totalInterestCharged || 0);
    const totalRepayment = scheduleTotalRepayment(
      scheduleResponse,
      principal,
      totalInterest,
      platformFee,
    );
    const totalCost = totalInterest + platformFee;

    const fingerprintData = {
      draftId,
      loanProductId: product.id,
      principal,
      currency: product.currency?.code,
      termMonths: loan.termMonths,
      expectedNumberOfRepayments,
      repaymentEvery: product.repaymentEvery,
      repaymentFrequencyType: product.repaymentFrequencyType?.code,
      interestRatePerPeriod: scheduleInput.interestRatePerPeriod,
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
        totalInterest,
        platformFee,
        totalFees: platformFee,
        totalCost,
        totalRepayment,
      },
    };

    const interestTypeCode = product.interestType?.code || loan.productInterestType || '';
    let interestCalculationMethod = 'DECLINING_BALANCE';
    if (interestTypeCode.toLowerCase().includes('flat')) {
      interestCalculationMethod = 'FLAT';
    }

    return {
      draftId,
      principal,
      acceptedInterestRatePerPeriod: Number(
        loan.acceptedInterestRatePerPeriod.toString(),
      ),
      annualInterestRate: Number(loan.annualInterestRate.toString()),
      termMonths: loan.termMonths,
      repaymentFrequencyType: product.repaymentFrequencyType?.code || 'MONTHS',
      interestCalculationMethod,
      totalPrincipal: Number(scheduleResponse.totalPrincipalExpected || principal),
      totalInterest,
      platformFee,
      totalFees: platformFee,
      totalCost,
      totalRepayment,
      numberOfRepayments: installments.length,
      installments,
      previewFingerprint: this.generatePreviewFingerprint(fingerprintData),
    };
  }

  private generatePreviewFingerprint(data: any): string {
    const canonicalString = JSON.stringify(data, (key, value) => {
      if (
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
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
      throw new AppException(ErrorCode.USER_NOT_FOUND);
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
    if (!profile) {
      reasons.push('RISK_DATA_UNAVAILABLE');
    } else if (profile.debtGroup === null || profile.debtGroup === undefined) {
      // A borrower with no current obligations has a clean baseline (group 1).
      // Only fail closed when an active/overdue loan exists but its servicing
      // snapshot is missing.
      const currentDebtCount = await this.loans
        .countDocuments({ borrowerId, status: { $in: ['ACTIVE', 'OVERDUE'] } })
        .exec();
      if (Number(currentDebtCount) > 0) reasons.push('RISK_DATA_UNAVAILABLE');
    } else {
      if (profile.debtGroup >= 3) {
        reasons.push('SEVERE_DELINQUENCY');
      }
    }

    if (!profile) reasons.push('CREDIT_SCORE_INVALID');
    else {
      const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
      if (!creditProfile.band) reasons.push('CREDIT_SCORE_INVALID');
      else if (creditProfile.maxLoanAmount <= 0) reasons.push('CREDIT_SCORE_INSUFFICIENT');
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

    const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
    if (!creditProfile.band) return [];

    const fineractProducts = await this.fineract.listLoanProducts();
    return fineractProducts
      .filter(
        (p) =>
          p.status === 'loanProduct.active' &&
          p.minPrincipal != null &&
          p.maxPrincipal != null,
      )
      .map((p) => {
        const effectiveMinPrincipal = p.minPrincipal!;
        const effectiveMaxPrincipal = Math.min(
          p.maxPrincipal!,
          creditProfile.maxLoanAmount,
        );
        return {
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
          minPrincipal: p.minPrincipal!,
          maxPrincipal: p.maxPrincipal!,
          borrowerMinPrincipal: p.minPrincipal!,
          borrowerMaxPrincipal: creditProfile.maxLoanAmount,
          effectiveMinPrincipal,
          effectiveMaxPrincipal,
          eligibleForProduct: effectiveMinPrincipal <= effectiveMaxPrincipal,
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
          platformFee: platformFeeMetadata(p),
        };
      });
  }

  async provisionFineractLoan(loanId: string) {
    const loan = await this.loans.findOne({ _id: loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED, {
        message: 'Loan must be in FUNDED state to provision',
      });
    }

    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    // Contract must be ACTIVE
    const contract = await this.contracts
      .findOne({ loanId: String(loan._id), type: 'LOAN' })
      .exec();
    if (!contract || contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID, {
        message: 'An ACTIVE contract is required before provisioning',
      });
    }

    // Idempotency check in our DB
    if (
      loan.fineractLoanId &&
      loan.fineractProvisioningStatus === 'PROVISIONED'
    ) {
      return loan; // Already provisioned
    }

    const staleThreshold = new Date(Date.now() - 60000); // 1 minute stale threshold

    const lockedLoan = await this.loans
      .findOneAndUpdate(
        {
          _id: loanId,
          $or: [
            { fineractProvisioningStatus: null },
            { fineractProvisioningStatus: 'FAILED' },
            {
              fineractProvisioningStatus: 'PROVISIONING',
              fineractProvisioningAttemptAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            fineractProvisioningStatus: 'PROVISIONING',
            fineractProvisioningAttemptAt: new Date(),
          },
        },
        { new: true },
      )
      .exec();

    if (!lockedLoan) {
      // Either it was provisioned concurrently, or deleted, or actively PROVISIONING
      const currentLoan = await this.loans.findOne({ _id: loanId }).exec();
      if (
        currentLoan &&
        currentLoan.fineractProvisioningStatus === 'PROVISIONED'
      ) {
        return currentLoan;
      }
      if (
        currentLoan &&
        currentLoan.fineractProvisioningStatus === 'PROVISIONING'
      ) {
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Loan is currently being provisioned by another process',
        });
      }
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan cannot be provisioned due to invalid state',
      });
    }

    // Use lockedLoan for the rest of the flow
    const activeLoan = lockedLoan;

    // Resolve Fineract Client
    const fineractClient = await this.fineract.findClient(
      activeLoan.borrowerId,
    );
    if (!fineractClient) {
      // Release lock
      activeLoan.fineractProvisioningStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND, {
        message: 'Borrower does not have a linked Fineract Client',
      });
    }

    const externalId = `p2p-loan-${String(activeLoan._id)}`;

    let coreLoanId: string;
    let coreLoanAccountNo: string;

    // Lookup in Fineract for crash recovery idempotency
    const existingFineractLoan =
      await this.fineract.findLoanByExternalId(externalId);

    if (existingFineractLoan) {
      coreLoanId = String(existingFineractLoan.id);
      coreLoanAccountNo = existingFineractLoan.accountNo;
    } else {
      // Fetch Product to get IDs for mapping enum codes, and validate terms
      const products = await this.fineract.listLoanProducts();
      const product = products.find((p) => p.id === activeLoan.loanProductId);
      if (!product) {
        // Release lock
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'Accepted loan product no longer exists in Fineract core',
        });
      }

      // 13. ACCEPTED CURRENCY check
      if (product.currency?.code !== activeLoan.currency) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Core product currency does not match accepted loan currency',
        });
      }

      if (
        product.repaymentFrequencyType.code !==
          activeLoan.productRepaymentFrequencyType ||
        product.interestRateFrequencyType.code !==
          activeLoan.productInterestRateFrequencyType ||
        product.amortizationType.code !== activeLoan.productAmortizationType ||
        product.interestType.code !== activeLoan.productInterestType
      ) {
        // Release lock
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Core product terms have changed incompatibly. Cannot provision accepted terms.',
        });
      }

      // Format dates
      const formatDate = (d: Date) => {
        const months = [
          'January',
          'February',
          'March',
          'April',
          'May',
          'June',
          'July',
          'August',
          'September',
          'October',
          'November',
          'December',
        ];
        return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
      };

      const submittedOnDate = formatDate(new Date());
      const expectedDisbursementDate = activeLoan.expectedDisbursementDate
        ? formatDate(activeLoan.expectedDisbursementDate)
        : submittedOnDate;

      // Extract accepted terms from Phase 05 snapshot
      const payload = {
        clientId: fineractClient.id,
        productId: activeLoan.loanProductId,
        principal: Number(activeLoan.amount.toString()),
        loanTermFrequency: activeLoan.termMonths,
        loanTermFrequencyType: 2, // 2 = Months (Matches termMonths which is in months)
        loanType: 'individual',
        numberOfRepayments: activeLoan.expectedNumberOfRepayments,
        repaymentEvery: activeLoan.productRepaymentEvery,
        repaymentFrequencyType: product.repaymentFrequencyType.id,
        interestRatePerPeriod: Number(
          activeLoan.acceptedInterestRatePerPeriod?.toString() || 0,
        ),
        interestRateFrequencyType: product.interestRateFrequencyType.id,
        amortizationType: product.amortizationType.id,
        interestType: product.interestType.id,
        interestCalculationPeriodType: 1, // 1 = Same as repayment period
        transactionProcessingStrategyId: 1, // 1 = Standard
        expectedDisbursementDate,
        submittedOnDate,
        externalId,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      };

      try {
        const createdFineractLoan = await this.fineract.createLoan(payload);
        coreLoanId = String(
          createdFineractLoan.loanId || createdFineractLoan.resourceId,
        );
        coreLoanAccountNo = createdFineractLoan.loanAccountNo;
      } catch (err: any) {
        this.logger.error(
          `Fineract Loan Provisioning Failed: ${err.message}`,
          err.stack,
        );
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        await this.auditLogs.create([
          {
            action: 'FINERACT_LOAN_PROVISIONING_FAILED',
            actorUserId: 'SYSTEM',
            result: 'FAILURE',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: { error: err.message },
          },
        ]);
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'Failed to provision loan in Fineract core',
        });
      }
    }

    // Persist Mapping
    activeLoan.fineractLoanId = coreLoanId;
    activeLoan.fineractLoanAccountNo = coreLoanAccountNo;
    activeLoan.fineractProvisioningStatus = 'PROVISIONED';
    activeLoan.fineractProvisionedAt = new Date();
    // Keep status as FUNDED or move to FINERACT_PROVISIONED based on state machine
    // As per docs: "Possible after successful provisioning: status stays FUNDED + fineractProvisioningStatus = PROVISIONED. Use canonical docs. Do not jump to DISBURSED."

    await activeLoan.save();

    await this.auditLogs.create([
      {
        action: 'FINERACT_LOAN_PROVISIONED',
        actorUserId: 'SYSTEM',
        result: 'SUCCESS',
        targetId: activeLoan.id,
        targetType: 'LOAN',
        metadata: {
          fineractLoanId: activeLoan.fineractLoanId,
          accountNo: activeLoan.fineractLoanAccountNo,
        },
      },
    ]);

    return activeLoan;
  }

  async disburseFineractLoan(loanId: string, staffUserId: string) {
    const loan = await this.loans.findOne({ _id: loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }
    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({ loanId: String(loan._id), type: 'LOAN' })
      .exec();
    if (!contract || contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID, {
        message: 'An ACTIVE contract is required before disbursement',
      });
    }

    if (
      !loan.fineractLoanId ||
      loan.fineractProvisioningStatus !== 'PROVISIONED'
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED, {
        message: 'Loan must be successfully provisioned in Fineract core first',
      });
    }

    if (loan.fineractDisbursementStatus === 'DISBURSED') {
      return loan; // Idempotent
    }

    const staleThreshold = new Date(Date.now() - 60000);
    const lockedLoan = await this.loans
      .findOneAndUpdate(
        {
          _id: loanId,
          $or: [
            { fineractDisbursementStatus: null },
            { fineractDisbursementStatus: 'FAILED' },
            {
              fineractDisbursementStatus: 'DISBURSING',
              fineractDisbursementAttemptAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            fineractDisbursementStatus: 'DISBURSING',
            fineractDisbursementAttemptAt: new Date(),
          },
        },
        { new: true },
      )
      .exec();

    if (!lockedLoan) {
      const currentLoan = await this.loans.findOne({ _id: loanId }).exec();
      if (currentLoan && currentLoan.fineractDisbursementStatus === 'DISBURSED')
        return currentLoan;
      if (
        currentLoan &&
        currentLoan.fineractDisbursementStatus === 'DISBURSING'
      ) {
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Loan is currently being disbursed by another process',
        });
      }
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan cannot be disbursed due to invalid state',
      });
    }
    const activeLoan = lockedLoan;

    if (activeLoan.receivingAccountId) {
      const client = await this.fineract.findClient(activeLoan.borrowerId);
      if (!client) {
        activeLoan.fineractDisbursementStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
      }

      const ownsAccount = await this.fineract.verifySavingsAccountOwnership(
        String(client.id),
        activeLoan.receivingAccountId,
      );
      if (!ownsAccount) {
        activeLoan.fineractDisbursementStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_RECEIVING_ACCOUNT_INVALID);
      }
    }

    let coreLoan: any = null;
    try {
      coreLoan = await this.fineract.getLoan(activeLoan.fineractLoanId!);
    } catch (e) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot verify loan status in core banking',
      });
    }

    if (!coreLoan) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'Core loan not found for mapped ID',
      });
    }

    const statusCode = coreLoan.status?.code;

    if (
      statusCode === 'loanStatusType.rejected' ||
      statusCode === 'loanStatusType.closed' ||
      statusCode === 'loanStatusType.cancelled'
    ) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.CORE_LOAN_STATE_INVALID);
    }

    const formatDate = (d: Date) => {
      const months = [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ];
      return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
    };
    const nowStr = formatDate(new Date());

    try {
      if (statusCode === 'loanStatusType.submitted.and.pending.approval') {
        await this.fineract.approveLoan(activeLoan.fineractLoanId!, {
          approvedLoanAmount: Number(activeLoan.amount.toString()),
          approvedOnDate: nowStr,
          expectedDisbursementDate: activeLoan.expectedDisbursementDate
            ? formatDate(activeLoan.expectedDisbursementDate)
            : nowStr,
        });

        await this.auditLogs.create([
          {
            action: 'FINERACT_LOAN_APPROVED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'SUCCESS',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: { fineractLoanId: activeLoan.fineractLoanId },
          },
        ]);
      }

      // Re-fetch status if we just approved, or proceed if already approved.
      // Wait, we can just proceed because if it was 'submitted', we just approved it.
      if (
        statusCode === 'loanStatusType.submitted.and.pending.approval' ||
        statusCode === 'loanStatusType.approved'
      ) {
        await this.fineract.disburseLoan(activeLoan.fineractLoanId!, {
          transactionAmount: Number(activeLoan.amount.toString()),
          actualDisbursementDate: nowStr,
        });

        await this.auditLogs.create([
          {
            action: 'LOAN_DISBURSEMENT_STARTED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'SUCCESS',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: { fineractLoanId: activeLoan.fineractLoanId },
          },
        ]);
      }
    } catch (err: any) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      await this.auditLogs.create([
        {
          action: 'LOAN_DISBURSEMENT_FAILED',
          actorUserId: staffUserId || 'SYSTEM',
          result: 'FAILURE',
          targetId: activeLoan.id,
          targetType: 'LOAN',
          metadata: { error: err.message },
        },
      ]);
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'Disbursement failed in Fineract core',
      });
    }

    let finalCoreLoan: any = null;
    try {
      finalCoreLoan = await this.fineract.getLoan(activeLoan.fineractLoanId!);
    } catch (e) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot verify final loan status in core banking after disbursement',
      });
    }

    if (!finalCoreLoan || finalCoreLoan.summary?.principalOutstanding == null) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Fineract servicing outstanding is unavailable',
      });
    }

    activeLoan.status = 'ACTIVE';
    activeLoan.fineractDisbursementStatus = 'DISBURSED';
    activeLoan.outstandingPrincipal = toDecimal128(
      finalCoreLoan.summary.principalOutstanding,
    );
    await activeLoan.save();

    await this.auditLogs.create([
      {
        action: 'LOAN_DISBURSED',
        actorUserId: staffUserId || 'SYSTEM',
        result: 'SUCCESS',
        targetId: activeLoan.id,
        targetType: 'LOAN',
        metadata: { fineractLoanId: activeLoan.fineractLoanId },
      },
    ]);

    await this.notifications.create(
      activeLoan.borrowerId,
      'Giải ngân thành công',
      'Khoản vay đã được giải ngân.',
    );

    return activeLoan;
  }

  listMine(borrowerId: string) {
    return this.loans
      .find({ borrowerId })
      .select('-aiRiskScore -aiRiskLevel -aiRecommendation')
      .sort({ createdAt: -1 })
      .exec();
  }

  async getOfficialRepaymentSchedule(loanId: string, borrowerId: string) {
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (
      loan.status !== 'ACTIVE' &&
      loan.status !== 'OVERDUE' &&
      loan.status !== 'REPAID' &&
      loan.status !== 'SETTLED'
    ) {
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE, {
        message: 'Loan is not active. No official schedule available.',
      });
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }

    try {
      const coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
      if (coreLoan && coreLoan.timeline) {
        return coreLoan;
      }
      return coreLoan;
    } catch (e) {
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot fetch official schedule from core banking',
      });
    }
  }

  async syncLoanServicing(loanId: string) {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan || !loan.fineractLoanId) return null;

    let coreLoan: any;
    try {
      coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
    } catch (e) {
      this.logger.error(`Failed to sync loan servicing for ${loanId}`, e);
      return null;
    }

    if (!coreLoan || !coreLoan.summary) return loan;

    if (coreLoan.summary.principalOutstanding != null) {
      loan.outstandingPrincipal = toDecimal128(
        coreLoan.summary.principalOutstanding,
      );
    }

    if (coreLoan.status?.code === 'loanStatusType.closed.obligations.met') {
      loan.status = 'REPAID';
    } else if (coreLoan.status?.code === 'loanStatusType.overdue') {
      loan.status = 'OVERDUE';
    } else if (coreLoan.status?.code === 'loanStatusType.active') {
      loan.status = 'ACTIVE';
    }

    await loan.save();

    await this.recalculateBorrowerDebtGroup(loan.borrowerId);

    return loan;
  }

  async recalculateBorrowerDebtGroup(borrowerId: string) {
    const activeLoans = await this.loans
      .find({
        borrowerId,
        status: { $in: ['ACTIVE', 'OVERDUE'] },
      })
      .exec();

    let maxGroup = 1;

    for (const activeLoan of activeLoans) {
      if (activeLoan.fineractLoanId) {
        try {
          const coreLoan = await this.fineract.getLoan(
            activeLoan.fineractLoanId,
          );
          if (coreLoan) {
            const dpd = calculateDaysPastDue(coreLoan);
            const group = determineDebtGroup(dpd);
            if (group > maxGroup) {
              maxGroup = group;
            }
          }
        } catch (e) {
          this.logger.error(
            `Failed to fetch core loan for debt group calc: ${activeLoan.fineractLoanId}`,
            e,
          );
        }
      }
    }

    const profile = await this.borrowerProfiles
      .findOne({ userId: borrowerId })
      .exec();
    if (profile) {
      profile.debtGroup = maxGroup;
      await profile.save();
    }
  }

  async repayFineractLoan(
    loanId: string,
    borrowerId: string,
    amount: number,
    idempotencyKey: string,
  ) {
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (loan.status !== 'ACTIVE' && loan.status !== 'OVERDUE') {
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }

    let payment = await this.payments
      .findOne({ externalReference: idempotencyKey })
      .exec();
    if (payment) {
      if (payment.status === 'COMPLETED') {
        return payment;
      }
    } else {
      payment = await this.payments.create({
        userId: borrowerId,
        loanId: loan.id,
        type: 'REPAYMENT',
        status: 'PROCESSING',
        amount: toDecimal128(amount),
        externalReference: idempotencyKey,
      });
    }

    try {
      const now = new Date();
      const months = [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ];
      const dateStr = `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;

      await this.fineract.repayLoan(loan.fineractLoanId, {
        transactionDate: dateStr,
        transactionAmount: amount,
        externalId: idempotencyKey,
      });

      payment.status = 'COMPLETED';
      payment.completedAt = new Date();
      await payment.save();

      await this.syncLoanServicing(loan.id);

      return payment;
    } catch (e: any) {
      this.logger.error(`Repayment failed for ${loanId}`, e);
      payment.status = 'FAILED';
      await payment.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Repayment transaction failed in core banking',
      });
    }
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.loans.findOne({ borrowerId, id: loanId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    return this.reducingBalance.calculate(
      decimalToSafeNumber(loan.amount),
      decimalToSafeNumber(loan.annualInterestRate),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
    );
  }

  async getReviewableLoans() {
    return this.loans
      .find({ status: 'CREDIT_ASSESSMENT', aiScoringStatus: 'COMPLETED' })
      .select(
        'borrowerId amount termMonths purpose loanProductId status aiRiskScore aiRiskLevel aiRecommendation createdAt',
      )
      .lean()
      .exec();
  }

  async approveLoan(loanId: string, reviewerId: string) {
    const loan = await this.loans.findOneAndUpdate(
      {
        _id: loanId,
        status: 'CREDIT_ASSESSMENT',
        aiScoringStatus: 'COMPLETED',
      },
      {
        $set: {
          status: 'APPROVED',
          approvedBy: reviewerId,
          approvedAt: new Date(),
        },
      },
      { new: true },
    );

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan is not eligible for approval or was concurrently modified.',
      });
    }

    await this.auditLogs.create({
      action: 'LOAN_APPROVED',
      actorUserId: reviewerId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
      metadata: {
        decision: 'APPROVE',
        aiRiskLevel: loan.aiRiskLevel,
      },
    });

    return loan;
  }

  async rejectLoan(loanId: string, reviewerId: string, reason: string) {
    if (!reason || reason.trim().length === 0) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Rejection reason is required.',
      });
    }

    const loan = await this.loans.findOneAndUpdate(
      {
        _id: loanId,
        status: 'CREDIT_ASSESSMENT',
        aiScoringStatus: 'COMPLETED',
      },
      {
        $set: {
          status: 'REJECTED',
          rejectedBy: reviewerId,
          rejectedAt: new Date(),
          rejectionReason: reason.trim(),
        },
      },
      { new: true },
    );

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan is not eligible for rejection or was concurrently modified.',
      });
    }

    await this.auditLogs.create({
      action: 'LOAN_REJECTED',
      actorUserId: reviewerId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
      metadata: {
        decision: 'REJECT',
        reason: reason.trim(),
        aiRiskLevel: loan.aiRiskLevel,
      },
    });

    return loan;
  }

  async openFunding(loanId: string, staffId: string) {
    const loan = await this.loans.findOneAndUpdate(
      { _id: loanId, status: 'APPROVED' },
      {
        $set: {
          status: 'FUNDING',
          fundedAmount: toDecimal128(0),
        },
      },
      { new: true },
    );

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan is not eligible for funding (must be APPROVED).',
      });
    }

    await this.auditLogs.create({
      action: 'LOAN_FUNDING_OPENED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
    });

    return loan;
  }

  async marketplace() {
    const loans = await this.loans
      .find({ status: 'FUNDING' })
      .select(
        'amount fundedAmount termMonths purpose loanProductId status aiRiskScore aiRiskLevel aiRecommendation expectedDisbursementDate createdAt acceptedInterestRatePerPeriod productInterestRateFrequencyType annualInterestRate',
      )
      .lean()
      .exec();

    return loans
      .map((loan) => {
        const amount = Number(loan.amount.toString());
        const fundedAmount = Number(
          loan.fundedAmount ? loan.fundedAmount.toString() : 0,
        );
        return {
          ...loan,
          amount,
          fundedAmount,
          remainingAmount: amount - fundedAmount,
          fundingProgress: amount > 0 ? fundedAmount / amount : 0,
          acceptedInterestRatePerPeriod: loan.acceptedInterestRatePerPeriod
            ? Number(loan.acceptedInterestRatePerPeriod.toString())
            : 0,
          annualInterestRate: loan.annualInterestRate
            ? Number(loan.annualInterestRate.toString())
            : 0,
        };
      })
      .filter((loan) => loan.remainingAmount > 0);
  }
}
