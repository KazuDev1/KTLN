import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type {
  FineractClient,
  FineractLoanProduct,
} from '@integrations/integration.types';
import { FineractService } from '@modules/fineract/fineract.service';
import { OverduePolicyService } from '@modules/system-settings/overdue-policy.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model } from 'mongoose';
import { CreateLoanDto } from './dto/create-loan.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import {
  DEFAULT_EARLY_SETTLEMENT_POLICY,
  type EarlySettlementPolicy,
} from './early-settlement.policy';
import { LoanEligibilityService } from './loan-eligibility.service';
import {
  isMonthlyRepaymentFrequency,
  repaymentProduct,
  productChargesForSchedule,
  scheduleFeeAmount,
  scheduleTotalRepayment,
} from './loan-schedule-input';
import {
  DEFAULT_PLATFORM_FEE_POLICY,
  quotePlatformFee,
  snapshotFromRecord,
  type PlatformFeeSnapshot,
} from './platform-fee-policy';
import { buildOverduePreview } from './overdue-preview';
import { PlatformFeePolicyService } from './platform-fee-policy.service';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanPreviewService {
  private readonly logger = new Logger(LoanPreviewService.name);

  constructor(
    private readonly fineract: FineractService,
    private readonly loanEligibility: LoanEligibilityService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @Inject(SystemSettingsService)
    @Optional()
    private readonly systemSettings: SystemSettingsService | undefined,
    @Inject(PlatformFeePolicyService)
    @Optional()
    private readonly platformFeePolicy: PlatformFeePolicyService | undefined,
    @Optional() private readonly overduePolicy?: OverduePolicyService,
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
    if (
      product.repaymentFrequencyType?.id == null ||
      product.interestRateFrequencyType?.id == null ||
      product.amortizationType?.id == null ||
      product.interestType?.id == null ||
      product.interestCalculationPeriodType?.id == null
    ) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    const principal = Number(loan.amount.toString());
    const acceptedRate = Number(loan.acceptedInterestRatePerPeriod.toString());
    const expectedDisbursementDate =
      this.canonicalExpectedDisbursementDate(loan);
    const submittedOnDate = this.canonicalSubmittedOnDate(
      expectedDisbursementDate,
      client,
    );
    const expectedNumberOfRepayments = isMonthlyRepaymentFrequency(product)
      ? loan.termMonths / product.repaymentEvery
      : product.numberOfRepayments;
    if (
      !Number.isInteger(expectedNumberOfRepayments) ||
      expectedNumberOfRepayments <= 0
    ) {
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

  private canonicalSubmittedOnDate(
    expectedDisbursementDate: string,
    client?: FineractClient,
  ): string {
    const date = new Date(`${expectedDisbursementDate}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    const calculatedSubmitted = date.toISOString().slice(0, 10);

    let minAllowedDate = new Date().toISOString().slice(0, 10);
    if (
      client?.activationDate &&
      Array.isArray(client.activationDate) &&
      client.activationDate.length >= 3
    ) {
      const [y, m, d] = client.activationDate;
      minAllowedDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    return calculatedSubmitted < minAllowedDate
      ? minAllowedDate
      : calculatedSubmitted;
  }

  async previewRepaymentFromInput(
    borrowerId: string,
    input: CreateLoanDto,
  ): Promise<RepaymentPreviewResponse> {
    const { product, loanData } = await this.loanEligibility.validateLoanInput(
      borrowerId,
      input,
    );
    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

    const preview = await this.calculateRepaymentPreview(
      loanData as Loan,
      product,
      client,
      null,
    );
    return this.withOverduePreview(preview);
  }

  async previewRepayment(
    borrowerId: string,
    draftId: string,
  ): Promise<RepaymentPreviewResponse> {
    const loan = await this.loans.findOne({ id: draftId, borrowerId });
    if (!loan)
      throw new AppException(ErrorCode.LOAN_NOT_FOUND, {
        message: 'Loan draft not found',
      });
    if (loan.status !== 'APPLICATION' || loan.applicationStep !== 'DRAFT')
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT, {
        message: 'Can only preview DRAFT loans',
      });

    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

    const products = (await this.fineract.listLoanProducts()).map((p) =>
      repaymentProduct(p),
    );
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product)
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE, {
        message: 'Loan product not found in Fineract',
      });
    const preview = await this.calculateRepaymentPreview(
      loan,
      product,
      client,
      draftId,
    );
    return this.withOverduePreview(preview);
  }

  // Illustrations are not signed terms and must not change the preview fingerprint.
  private async withOverduePreview(preview: RepaymentPreviewResponse) {
    if (!this.overduePolicy || !preview.installments.length) return preview;
    const config = await this.overduePolicy
      .getOverdueConfiguration()
      .catch(() => {
        this.logger.warn('Overdue estimates unavailable for repayment preview');
        return null;
      });
    if (!config) return preview;
    return { ...preview, overduePreview: buildOverduePreview(preview, config) };
  }

  async calculateRepaymentPreview(
    loan: Loan,
    product: FineractLoanProduct,
    client: FineractClient,
    draftId: string | null,
    feeOverride?: PlatformFeeSnapshot,
    earlyPolicyOverride?: EarlySettlementPolicy | null,
  ): Promise<RepaymentPreviewResponse> {
    const principal = Number(loan.amount.toString());
    const earlySettlementPolicy =
      earlyPolicyOverride !== undefined
        ? (earlyPolicyOverride ?? undefined)
        : (loan.earlySettlementPolicySnapshot ??
          (loan.acceptedRepaymentPreview?.earlySettlementPolicy as
            EarlySettlementPolicy | undefined) ??
          (this.systemSettings?.getSection
            ? ((await this.systemSettings.getSection('early-settlement-policy'))
                .value as unknown as EarlySettlementPolicy)
            : DEFAULT_EARLY_SETTLEMENT_POLICY));
    const platformFeeSnapshot =
      feeOverride ??
      snapshotFromRecord(loan.acceptedRepaymentPreview, principal) ??
      (this.platformFeePolicy
        ? await this.platformFeePolicy.quote(principal)
        : quotePlatformFee(principal, DEFAULT_PLATFORM_FEE_POLICY));
    const scheduleInput = this.buildFineractScheduleInput(
      loan,
      product,
      client,
    );
    const expectedDisbursementDate = scheduleInput.expectedDisbursementDate;
    const expectedNumberOfRepayments = scheduleInput.numberOfRepayments;
    const scheduleResponse =
      await this.fineract.calculateLoanSchedule(scheduleInput);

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

    const platformFee = platformFeeSnapshot.platformFee;
    const otherScheduleFees = scheduleFeeAmount(scheduleResponse);
    const totalInterest = Number(scheduleResponse.totalInterestCharged || 0);
    const totalRepayment = scheduleTotalRepayment(
      scheduleResponse,
      principal,
      totalInterest,
      otherScheduleFees,
    );
    const totalFees = platformFee + otherScheduleFees;
    const totalCost = totalInterest + totalFees;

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
        platformFeeSnapshot,
        earlySettlementPolicy,
        netDisbursementAmount: platformFeeSnapshot.netDisbursementAmount,
        otherScheduleFees,
        totalFees,
        totalCost,
        totalRepayment,
      },
    };

    const interestTypeCode =
      product.interestType?.code || loan.productInterestType || '';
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
      annualInterestRate: Number(
        loan.annualInterestRate?.toString?.() ??
          loan.annualInterestRate ??
          scheduleInput.interestRatePerPeriod,
      ),
      termMonths: loan.termMonths,
      repaymentFrequencyType: product.repaymentFrequencyType?.code || 'MONTHS',
      interestCalculationMethod,
      totalPrincipal: Number(
        scheduleResponse.totalPrincipalExpected || principal,
      ),
      totalInterest,
      platformFee,
      grossPrincipal: principal,
      netDisbursementAmount: platformFeeSnapshot.netDisbursementAmount,
      platformFeeSnapshot,
      earlySettlementPolicy,
      platformFeeBreakdown: {
        policyVersion: platformFeeSnapshot.policyVersion,
        tierId: platformFeeSnapshot.tierId,
        percentageRate: platformFeeSnapshot.percentageRate,
        percentageAmount: platformFeeSnapshot.percentageAmount,
        fixedAmount: platformFeeSnapshot.fixedAmount,
        minFee: platformFeeSnapshot.minFee,
        maxFee: platformFeeSnapshot.maxFee,
      },
      expectedInterest: totalInterest,
      otherScheduleFees,
      expectedTotalRepayment: totalRepayment,
      totalFees,
      totalCost,
      totalRepayment,
      numberOfRepayments: installments.length,
      installments,
      previewFingerprint: this.generatePreviewFingerprint(fingerprintData),
      statelessPreviewFingerprint: this.generatePreviewFingerprint({
        ...fingerprintData,
        draftId: null,
      }),
    };
  }

  generatePreviewFingerprint(data: any): string {
    const canonicalString = JSON.stringify(data, (_key, value) => {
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
}
