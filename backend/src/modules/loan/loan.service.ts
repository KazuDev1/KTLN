import { FundingLifecycleService } from './funding-lifecycle.service';
import { installmentDisplayStatus } from './loan-installment-display';
import { deriveLoanCompletionType } from './loan-completion';
import { captureOriginalTermSnapshot } from './loan-original-term';
import {
  LOAN_DUE_SERVICING_STATUSES,
  LOAN_SERVICING_STATUSES,
  servicingSnapshotFreshnessCutoff,
  upcomingDueWindow,
} from './loan-servicing-snapshot';
import {
  Injectable,
  Logger,
  Inject,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, type HydratedDocument, type QueryFilter } from 'mongoose';
import { SubmitLoanDto } from './dto/submit-loan.dto';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
  toDecimal128,
} from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import type { DefaultDebtSnapshot } from './schemas/loan.schema';
import { LOAN_ACTIVE_APPLICATION_STATUSES } from './schemas/loan.schema';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { BorrowingCapacityService } from './borrowing-capacity.service';
import { LoanProductResponse } from './dto/loan-product.dto';
import { RepaymentPreviewResponse } from './dto/repayment-preview.dto';
import { DEFAULT_EARLY_SETTLEMENT_POLICY, quoteEarlySettlementFee, type EarlySettlementPolicy } from './early-settlement.policy';
import * as crypto from 'crypto';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { CREDIT_SCORING_PORT } from '@integrations/credit-scoring.port';
import type {
  CreditScoringPort,
  LoanRiskPredictionInput,
} from '@integrations/credit-scoring.port';
import type {
  FineractClient,
  FineractLoanProduct,
  FineractLoanSchedule,
  FineractLoanTransaction,
} from '@integrations/integration.types';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import {
  AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
  coreTermsEquivalent,
  deriveExpectedDisbursementDate,
} from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  isLoanReviewReady,
  LOAN_REVIEW_FILTER,
  SUBMITTED_APPLICATION_FILTER,
} from './loan-review.policy';
import { LOAN_STATUS_GROUPS } from './loan-status-group';
import {
  RejectLoanDto,
  STAFF_LOAN_REVIEW_STATUSES,
  StaffLoanReviewDetail,
  StaffLoanDisbursementSummary,
  StaffLoanReviewListItem,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';
import type { P2pCreditBand } from '@modules/credit-score/policies/credit-score.policy';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { EkycService } from '@modules/ekyc/ekyc.service';
import {
  BlockchainService,
  BlockchainEvidenceIntegrityError,
  sha256Canonical,
  buildLoanApplicationEvidenceInput,
} from '@modules/blockchain/blockchain.service';
import {
  BorrowerLoanListQueryDto,
  BorrowerLoanListResponse,
} from './dto/borrower-loan-list-query.dto';
import {
  InvestorMarketplaceQueryDto,
  InvestorMarketplaceResponse,
} from './dto/investor-marketplace-query.dto';
import { AI_HOME_OWNERSHIP_VALUES } from '../borrower/borrower-risk-profile.constants';
import { AI_LOAN_INTENTS } from './loan-risk-prediction.constants';
import { purposeCategoryForLoanProduct } from './loan-purpose.policy';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import {
  AI_INPUT_POLICY_VERSION,
  aiInputDiagnostic,
  sanitizeAiInputDiagnostics,
  type AiInputDiagnostic,
  type LoanAiInputSnapshot,
} from './loan-ai-input';
import {
  evaluateLoanDecision,
  LOAN_AUTO_APPROVAL_BATCH_LIMIT,
  type LoanDecisionPolicy,
} from './loan-decision.policy';
import type { TransactionClient } from '@infra/database/transaction/transaction-manager.service';
import { OverdueServicingService } from './overdue-servicing.service';
import { overdueChargeSemantics, overdueObligationSemantics } from './borrower-obligation-semantics';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import {
  DEFAULT_PLATFORM_FEE_POLICY,
  quotePlatformFee,
  snapshotFromRecord,
  type PlatformFeeSnapshot,
} from './platform-fee-policy';
import { PlatformFeePolicyService } from './platform-fee-policy.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
import {
  AiRecommendationService,
  type AiRecommendationContext,
} from './ai-recommendation.service';

const DEV_DEBT_GROUP_THRESHOLDS = [9, 90, 180, 360];
const AUTO_APPROVAL_ACTOR_ID = 'system:auto-approval';
const AI_SCORING_PROVIDER_DISABLED = 'disabled';
const AI_SCORING_FAILURE_CATEGORIES = {
  DISABLED: 'AI_DISABLED',
  UNAVAILABLE: 'AI_UNAVAILABLE',
  TEMPORARY: 'TEMPORARY_ERROR',
  PERMANENT: 'PERMANENT_ERROR',
} as const;
const AI_SCORING_MAX_AUTOMATIC_ATTEMPTS = 5;
const AI_SCORING_RETRY_BASE_DELAY_MS = 60_000;
const AI_SCORING_RETRY_MAX_DELAY_MS = 30 * 60_000;
const AI_SCORING_PROCESSING_STALE_MS = 15 * 60_000;
const AI_SCORING_RECOVERY_BATCH_SIZE = 20;

function determineDebtGroup(dpd: number): number {
  const index = DEV_DEBT_GROUP_THRESHOLDS.findIndex(
    (threshold) => dpd <= threshold,
  );
  return index === -1 ? 5 : index + 1;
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

function safeMoney(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

/** Actual principal changes only when a principal payment is recorded. */
export function calculateActualOutstandingPrincipal(
  originalPrincipal: number,
  principalActuallyPaid: number,
): number {
  return Math.max(0, safeMoney(originalPrincipal) - safeMoney(principalActuallyPaid));
}

const MONTHLY_REPAYMENT_CODES = new Set([
  'repaymentfrequency.periodmonths',
  'repaymentfrequency.month',
]);
const MONTHLY_REPAYMENT_VALUES = new Set(['months', 'month']);

function isMonthlyRepaymentFrequency(product: FineractLoanProduct): boolean {
  const code = product.repaymentFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.repaymentFrequencyType?.value?.toLowerCase() ?? '';
  return (
    MONTHLY_REPAYMENT_CODES.has(code) ||
    code.endsWith('.months') ||
    MONTHLY_REPAYMENT_VALUES.has(value)
  );
}

const MONTHLY_INTEREST_CODES = new Set(['interest.month']);

function isMonthlyInterestFrequency(product: FineractLoanProduct): boolean {
  const code = product.interestRateFrequencyType?.code?.toLowerCase() ?? '';
  const value = product.interestRateFrequencyType?.value?.toLowerCase() ?? '';
  return (
    MONTHLY_INTEREST_CODES.has(code) ||
    code.endsWith('.months') ||
    value.includes('month')
  );
}

function scheduleFeeAmount(schedule: FineractLoanSchedule): number {
  const summaryFees = [
    schedule.totalFeeChargesCharged,
    schedule.totalFeeChargesDue,
  ]
    .filter((v): v is number => v != null)
    .map(Number);
  if (summaryFees.length > 0) return Math.max(...summaryFees);
  return (schedule.periods ?? []).reduce(
    (total, p) => total + Number(p.feeChargesDue ?? 0),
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
  return expected >= base + fees - 0.01 ? expected : base + fees;
}

function productChargesForSchedule(product: FineractLoanProduct) {
  return (product.charges ?? [])
    .filter(
      (c) =>
        c.id != null &&
        !c.penalty &&
        !c.name?.toLowerCase().includes('platform service fee'),
    )
    .map((c) => ({
      chargeId: c.id,
      amount: Number(c.amount ?? c.amountOrPercentage ?? 0),
      chargeTimeType: c.chargeTimeType?.id,
      chargeCalculationType: c.chargeCalculationType?.id,
      chargePaymentMode: c.chargePaymentMode?.id,
    }))
    .filter((c) => c.chargeTimeType != null && c.chargeCalculationType != null);
}

@Injectable()
export class LoanService {
  private readonly logger = new Logger(LoanService.name);

  private async fundingSnapshotFields(startedAt: Date) {
    const policy = await this.systemSettings?.getFundingPolicy?.().catch(() => null);
    const fundingDurationDays = Number(policy?.fundingDurationDays ?? 30);
    if (!Number.isInteger(fundingDurationDays) || fundingDurationDays < 1 || fundingDurationDays > 365) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Funding duration must be configured from 1 to 365 days',
      });
    }
    return {
      fundingDurationDays,
      fundingStartedAt: startedAt,
      fundingExpiresAt: new Date(startedAt.getTime() + fundingDurationDays * 24 * 60 * 60 * 1000),
    };
  }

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
    private readonly creditHistory: BorrowerCreditHistoryDerivationService,
    @Optional()
    private readonly config?: ConfigService,
    @Optional()
    private readonly systemSettings?: SystemSettingsService,
    @Optional()
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles?: Model<EkycProfile>,
    @Optional()
    private readonly ekycService?: EkycService,
    @Optional()
    private readonly blockchain?: BlockchainService,
    @Optional()
    @InjectModel(StaffUser.name)
    private readonly staffUsers?: Model<StaffUser>,
    @Optional()
    private readonly supportingDocuments?: LoanSupportingDocumentService,
    @Optional()
    @Inject(BankingService)
    private readonly banking?: BankingService,
    @Optional()
    @Inject(FinancialMovementService)
    private readonly financialMovements?: FinancialMovementService,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investmentModel?: Model<Investment>,
    @Optional()
    @InjectModel(FinancialMovement.name)
    private readonly financialMovementModel?: Model<FinancialMovement>,
    @Optional()
    private readonly overdueServicing?: OverdueServicingService,
    @Optional() private readonly borrowingCapacity?: BorrowingCapacityService,
    @Optional() private readonly platformFeePolicy?: PlatformFeePolicyService,
    @Optional() private readonly platformFeeSettlement?: PlatformFeeSettlementService,
    @Optional() private readonly fundingLifecycle?: FundingLifecycleService,
    @Optional() private readonly aiRecommendation?: AiRecommendationService,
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

  private platformFeeChargeInput(loan: Loan, product: FineractLoanProduct) {
    const feeAmount = loan.acceptedPlatformFee
      ? decimalToSafeNumber(loan.acceptedPlatformFee)
      : 0;
    if (feeAmount <= 0) return null;
    const productFeeCharge = (product.charges ?? []).find((charge) =>
      charge.name?.toLowerCase().includes('platform service fee'),
    );
    const chargeId =
      this.fineract.getPlatformFeeChargeId?.() ??
      (productFeeCharge?.id != null ? String(productFeeCharge.id) : null);
    if (!chargeId || !/^\d+$/.test(String(chargeId))) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID, {
        message: 'A Fineract platform fee charge ID must be configured',
      });
    }
    return {
      chargeId: Number(chargeId),
      amount: feeAmount,
      chargeTimeType: 1,
      chargeCalculationType: 1,
      chargePaymentMode: 0,
      externalId: `PLATFORM_FEE:${loan.id}:CHARGE`,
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

  private async getEffectiveBorrowingLimit(
    borrowerId: string,
    product: FineractLoanProduct,
  ) {
    if (product.minPrincipal == null || product.maxPrincipal == null) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }

    const creditProfile = await this.creditScore.getCreditProfile(borrowerId);
    if (!creditProfile.band)
      throw new AppException(ErrorCode.CREDIT_SCORE_INVALID);
    const capacity = await this.borrowingCapacity?.getBorrowingCapacity(
      borrowerId,
    );
    const availableBorrowingLimit =
      capacity?.availableBorrowingLimit ?? creditProfile.maxLoanAmount;
    const effectiveMaxPrincipal = Math.min(
      product.maxPrincipal,
      creditProfile.maxLoanAmount,
      availableBorrowingLimit,
    );

    return {
      creditScore: creditProfile.score,
      borrowerMinPrincipal: product.minPrincipal,
      borrowerMaxPrincipal: creditProfile.maxLoanAmount,
      availableBorrowingLimit,
      activeLoanCount: capacity?.activeLoanCount ?? 0,
      maxConcurrentLoans:
        capacity?.maxConcurrentLoans ?? Number.MAX_SAFE_INTEGER,
      effectiveMinPrincipal: product.minPrincipal,
      effectiveMaxPrincipal,
      eligibleForProduct: product.minPrincipal <= effectiveMaxPrincipal,
    };
  }

  private async validateLoanInput(
    borrowerId: string,
    input: CreateLoanDto,
  ): Promise<{
    product: FineractLoanProduct;
    loanData: Record<string, any>;
  }> {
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

    const purposeCategory = purposeCategoryForLoanProduct(product.shortName);
    if (!purposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_UNMAPPED, {
        details: { productShortName: product.shortName },
      });
    }

    const effectiveLimit = await this.getEffectiveBorrowingLimit(
      borrowerId,
      product,
    );
    if (effectiveLimit.activeLoanCount >= effectiveLimit.maxConcurrentLoans) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    if (input.amount > effectiveLimit.borrowerMaxPrincipal) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Số tiền vay vượt hạn mức tối đa cho mỗi khoản vay.',
        details: {
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          effectiveLimit: effectiveLimit.borrowerMaxPrincipal,
        },
      });
    }
    if (input.amount > effectiveLimit.availableBorrowingLimit) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: `Hạn mức vay khả dụng hiện tại của bạn là ${effectiveLimit.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
        details: { availableBorrowingLimit: effectiveLimit.availableBorrowingLimit },
      });
    }
    if (
      !effectiveLimit.eligibleForProduct ||
      input.amount < effectiveLimit.effectiveMinPrincipal ||
      input.amount > effectiveLimit.effectiveMaxPrincipal
    ) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        details: {
          requestedAmount: input.amount,
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          productLimit: product.maxPrincipal!,
          effectiveLimit: effectiveLimit.effectiveMaxPrincipal,
        },
      });
    }

    const principalStep = Number(
      product.inMultiplesOf ?? product.currency?.inMultiplesOf ?? 1,
    );
    if (!Number.isInteger(principalStep) || principalStep <= 0) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID);
    }
    if (input.amount % principalStep !== 0) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_NOT_MULTIPLE, {
        details: {
          requestedAmount: input.amount,
          step: principalStep,
        },
      });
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
      annualRate = Number((annualRate * 12).toFixed(4));
    }

    return {
      product,
      loanData: {
        amount,
        annualInterestRate: toDecimal128(annualRate, 4),
        borrowerId,
        // The category is owned by the selected product. Keep accepting the
        // legacy client field for compatibility, but never trust its value.
        loanIntent: purposeCategory,
        outstandingPrincipal: amount,
        purpose: input.purpose?.trim() || '',
        status: 'APPLICATION',
        applicationStep: 'DRAFT',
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
        repaymentType: expectedNumberOfRepayments === 1 ? 'BULLET' : 'INSTALLMENT',
        draftCreationFingerprint: input.previewFingerprint ?? null,
      },
    };
  }

  async createDraft(borrowerId: string, input: CreateLoanDto) {
    const { product, loanData } = await this.validateLoanInput(
      borrowerId,
      input,
    );
    let draftPreview: RepaymentPreviewResponse | null = null;

    // A final submission may carry the stateless preview fingerprint. Validate
    // it before persistence so stale/tampered previews never create a Loan.
    if (input.previewFingerprint) {
      const client = await this.fineract.findClient(borrowerId);
      if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);
      draftPreview = await this.calculateRepaymentPreview(
        loanData as Loan,
        product,
        client,
        null,
      );
      if (draftPreview.previewFingerprint !== input.previewFingerprint) {
        throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
      }
    }

    const fingerprint = input.previewFingerprint;
    const findExistingByFingerprint = async () => {
      if (!fingerprint) return null;
      const existingQuery: any = this.loans.findOne({
        borrowerId,
        draftCreationFingerprint: fingerprint,
      });
      return typeof existingQuery?.exec === 'function'
        ? existingQuery.exec()
        : existingQuery;
    };
    const isIdempotentlyReusable = (loan: Loan) =>
      loan.status === 'APPLICATION' && (loan.applicationStep === 'DRAFT' || loan.applicationStep === 'RECEIVED');

    // Legacy /draft callers only reuse an actual draft or an already-submitted
    // record. The final-submission endpoint owns full active-application
    // idempotency; this endpoint must not hand an in-progress loan back as a
    // mutable draft.
    const existing = await findExistingByFingerprint();
    if (existing && isIdempotentlyReusable(existing)) {

      return existing;
    }
    try {
      const created = await this.loans.create({
        ...loanData,
        draftRepaymentPreview: draftPreview
          ? { ...draftPreview, currency: product.currency?.code ?? 'VND' }
          : null,
      });

      await this.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: String(created.id),
        eventType: 'LOAN_DRAFT_CREATED',
        actorRole: 'BORROWER',
        actorId: borrowerId,
        subjectId: borrowerId,
        idempotencyKey: 'draft-created',
        occurredAt: created.createdAt,
        details: {
          amount: String(Math.round(Number(created.amount?.toString?.() ?? created.amount))),
          currency: String(created.currency ?? 'VND'),
          termMonths: String(created.termMonths),
          annualInterestRate: String(created.annualInterestRate ?? '0'),
        },
      });

      return created;
    } catch (error: any) {
      // A concurrent retry can win the unique active-draft index between the
      // lookup above and insert. Re-read the winner and only reuse active
      // DRAFT/SUBMITTED records. Terminal records must never be reset/reused.
      if (error?.code === 11000 && fingerprint) {
        const concurrent = await findExistingByFingerprint();
        if (concurrent && isIdempotentlyReusable(concurrent)) {

          return concurrent;
        }

        // This is a defensive path for environments that still have the old
        // permanent unique index before the migration script is run. Nulling
        // the idempotency key creates a new attempt without mutating the old
        // terminal loan; the corrected partial index preserves the fingerprint
        // on normal CREATE_NEW inserts.
        if (concurrent) {
          const created = await this.loans.create({
            ...loanData,
            draftCreationFingerprint: null,
            draftRepaymentPreview: draftPreview
              ? { ...draftPreview, currency: product.currency?.code ?? 'VND' }
              : null,
          });

          await this.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: String(created.id),
            eventType: 'LOAN_DRAFT_CREATED',
            actorRole: 'BORROWER',
            actorId: borrowerId,
            subjectId: borrowerId,
            idempotencyKey: 'draft-created',
            occurredAt: created.createdAt,
            details: {
              amount: String(Math.round(Number(created.amount?.toString?.() ?? created.amount))),
              currency: String(created.currency ?? 'VND'),
              termMonths: String(created.termMonths),
              annualInterestRate: String(created.annualInterestRate ?? '0'),
            },
          });

          return created;
        }
      }
      throw error;
    }
  }

  async previewRepaymentFromInput(
    borrowerId: string,
    input: CreateLoanDto,
  ): Promise<RepaymentPreviewResponse> {
    const { product, loanData } = await this.validateLoanInput(
      borrowerId,
      input,
    );
    const client = await this.fineract.findClient(borrowerId);
    if (!client) throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND);

    return this.calculateRepaymentPreview(
      loanData as Loan,
      product,
      client,
      null,
    );
  }

  /**
   * Prepares exactly one application for borrower contract signing. Preview
   * remains stateless; this method only persists the accepted terms and keeps
   * the loan at PENDING_SIGNATURE. SUBMITTED is committed by the contract
   * signing flow after durable signature evidence exists.
   */
  async submitApplication(borrowerId: string, input: CreateLoanDto) {
    if (!input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_REQUIRED);
    }

    const { product, loanData } = await this.validateLoanInput(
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
    if (preview.previewFingerprint !== input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    const acceptedPreview = {
      ...preview,
      currency: product.currency?.code ?? 'VND',
    };
    const preparedData: Record<string, unknown> = {
      ...loanData,
      status: 'APPLICATION',
      applicationStep: 'SIGNATURE',
      currency: product.currency?.code ?? 'VND',
      submittedAt: null,
      termsSnapshottedAt: null,
      acceptedPlatformFee: toDecimal128(preview.platformFee, 4),
      platformFeePolicyVersion: preview.platformFeeSnapshot.policyVersion,
      earlySettlementPolicySnapshot: { ...preview.earlySettlementPolicy, snapshotAt: new Date().toISOString() },
      platformFeeTierId: preview.platformFeeSnapshot.tierId,
      platformFeePercentage: toDecimal128(
        preview.platformFeeSnapshot.percentageRate,
        8,
      ),
      platformFeeFixedAmount: toDecimal128(
        preview.platformFeeSnapshot.fixedAmount,
        4,
      ),
      platformFeeMin:
        preview.platformFeeSnapshot.minFee == null
          ? null
          : toDecimal128(preview.platformFeeSnapshot.minFee, 4),
      platformFeeMax:
        preview.platformFeeSnapshot.maxFee == null
          ? null
          : toDecimal128(preview.platformFeeSnapshot.maxFee, 4),
      grossPrincipal: toDecimal128(preview.grossPrincipal, 4),
      netDisbursementAmount: toDecimal128(
        preview.netDisbursementAmount,
        4,
      ),
      acceptedRepaymentPreview: acceptedPreview,
      draftRepaymentPreview: null,
      applicationSignatureStatus: 'PENDING',
      currentApplicationContractId: null,
      currentApplicationContractVersion: null,
      signedApplicationContractHash: null,
      applicationContractSignedAt: null,
      decisionOutcome: 'PENDING',
      decisionReasons: [],
      requiresHumanDecision: false,
      aiScoringStatus: 'PENDING',
      aiScoringFailureCode: null,
      aiScoringFailureCategory: null,
      aiScoringAttemptCount: 0,
      aiScoringLastAttemptAt: null,
      aiScoringNextRetryAt: null,
    };
    const fingerprint = input.previewFingerprint;

    const existingQuery: any = this.loans.findOne({
      borrowerId,
      draftCreationFingerprint: fingerprint,
      status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
    });
    const existing =
      typeof existingQuery?.exec === 'function'
        ? await existingQuery.exec()
        : existingQuery;
    if (existing && existing.applicationStep !== 'DRAFT') {
      return existing;
    }

    let submitted: any = null;
    if (existing?.status === 'APPLICATION' && existing.applicationStep === 'DRAFT') {
      const updateQuery: any = this.loans.findOneAndUpdate(
        {
          id: existing.id,
          borrowerId,
          status: 'APPLICATION',
          applicationStep: 'DRAFT',
          draftCreationFingerprint: fingerprint,
        },
        { $set: preparedData },
        { returnDocument: 'after' },
      );
      submitted =
        typeof updateQuery?.exec === 'function'
          ? await updateQuery.exec()
          : updateQuery;
    }

    if (!submitted) {
      try {
        submitted = await this.loans.create(preparedData);
      } catch (error: any) {
        if (error?.code === 11000) {
          const concurrentQuery: any = this.loans.findOne({
            borrowerId,
            draftCreationFingerprint: fingerprint,
            status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
          });
          const concurrent =
            typeof concurrentQuery?.exec === 'function'
              ? await concurrentQuery.exec()
              : concurrentQuery;
          if (concurrent) {
            return concurrent;
          }
        }
        throw error;
      }
    }

    await this.auditLogs.create({
      action: 'LOAN_APPLICATION_PREPARED_FOR_SIGNATURE',
      actorUserId: borrowerId,
      result: 'SUCCESS',
      targetId: submitted.id,
      targetType: 'LOAN',
      metadata: {
        amount: Number(submitted.amount.toString()),
        currency: submitted.currency,
        termMonths: submitted.termMonths,
        loanProductId: submitted.loanProductId,
        previewFingerprint: fingerprint,
        source: 'APPLICATION_PREPARE',
      },
    });

    return submitted;
  }

  async submitLoan(borrowerId: string, draftId: string, input: SubmitLoanDto) {
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        details: { reasons: eligibility.reasons },
      });
    }

    const loan = await this.loans.findOne({
      id: draftId,
      borrowerId,
    });
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    if (loan.status === 'APPLICATION' && loan.applicationStep === 'RECEIVED') {
      // A response interruption or a previous gateway outage may have left
      // Mongo submitted while the evidence is not confirmed. Retrying the
      // same submit repairs only that evidence and never creates a new Loan.
      // New applications start risk scoring only after application consent is
      // signed, so a SUBMITTED record cannot auto-fund before that gate.
      const signedApplicationQuery: any = this.contracts
        .findOne({
          id: loan.currentApplicationContractId,
          loanId: loan.id,
          scope: 'APPLICATION',
          type: 'LOAN',
          status: 'ACTIVE',
          userId: borrowerId,
        });
      const signedApplication =
        typeof signedApplicationQuery?.lean === 'function'
          ? await signedApplicationQuery.lean().exec()
          : typeof signedApplicationQuery?.exec === 'function'
            ? await signedApplicationQuery.exec()
            : signedApplicationQuery;
      if (
        loan.applicationSignatureStatus === 'SIGNED' &&
        loan.currentApplicationContractId &&
        signedApplication &&
        loan.aiScoringStatus !== 'RUNNING' &&
        loan.aiScoringStatus !== 'COMPLETED'
      ) {
        this.executeAiScoring(String(loan._id)).catch(() => {
          this.logger.error('Background AI scoring failed for loan [redacted]');
        });
      }
      return (await this.recordLoanApplicationEvidence(loan)) ?? loan;
    }

    if (loan.status !== 'APPLICATION' || loan.applicationStep !== 'DRAFT') {
      throw new AppException(ErrorCode.LOAN_NOT_DRAFT);
    }

    // The application Contract is generated and signed while a loan remains
    // DRAFT. Client-side button state is not an authorization boundary: only
    // a current, immutable, borrower-owned consent record can unlock submit.
    const signedApplicationContract = await this.contracts
      .findOne({
        id: loan.currentApplicationContractId,
        loanId: loan.id,
        scope: 'APPLICATION',
        status: 'ACTIVE',
        type: 'LOAN',
        userId: borrowerId,
        documentHash: loan.signedApplicationContractHash,
      })
      .exec();
    if (
      loan.applicationSignatureStatus !== 'SIGNED' ||
      !signedApplicationContract ||
      !loan.currentApplicationContractVersion ||
      signedApplicationContract.version !==
        loan.currentApplicationContractVersion
    ) {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }

    // A borrower may save an incomplete draft, but every new submitted
    // application must have the controlled model taxonomy. Purpose text is
    // never used as a substitute.
    if (!AI_LOAN_INTENTS.includes(loan.loanIntent as any)) {
      throw new AppException(ErrorCode.LOAN_AI_INPUT_INCOMPLETE, {
        details: {
          missingFeatures: ['loan_intent'],
          missingInputs: [
            aiInputDiagnostic(
              'loan_intent',
              'LOAN_APPLICATION',
              loan.loanIntent ? 'invalid' : 'missing',
            ),
          ],
        },
      });
    }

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

    const canonicalPurposeCategory = purposeCategoryForLoanProduct(
      product.shortName,
    );
    if (!canonicalPurposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_UNMAPPED, {
        details: { productShortName: product.shortName },
      });
    }
    if (loan.loanIntent !== canonicalPurposeCategory) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_PURPOSE_MISMATCH, {
        details: {
          productShortName: product.shortName,
          expected: canonicalPurposeCategory,
          received: loan.loanIntent ?? null,
        },
      });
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
    if (effectiveLimit.activeLoanCount >= effectiveLimit.maxConcurrentLoans) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    if (principal > effectiveLimit.borrowerMaxPrincipal) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Số tiền vay vượt hạn mức tối đa cho mỗi khoản vay.',
        details: {
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          effectiveLimit: effectiveLimit.borrowerMaxPrincipal,
        },
      });
    }
    if (principal > effectiveLimit.availableBorrowingLimit) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: `Hạn mức vay khả dụng hiện tại của bạn là ${effectiveLimit.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
        details: { availableBorrowingLimit: effectiveLimit.availableBorrowingLimit },
      });
    }
    if (
      !effectiveLimit.eligibleForProduct ||
      principal < effectiveLimit.effectiveMinPrincipal ||
      principal > effectiveLimit.effectiveMaxPrincipal
    ) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        details: {
          requestedAmount: principal,
          creditLimit: effectiveLimit.borrowerMaxPrincipal,
          productLimit: product.maxPrincipal!,
          effectiveLimit: effectiveLimit.effectiveMaxPrincipal,
        },
      });
    }

    const acceptedRate = Number(loan.acceptedInterestRatePerPeriod.toString());
    if (
      product.minInterestRatePerPeriod == null ||
      product.maxInterestRatePerPeriod == null ||
      acceptedRate < product.minInterestRatePerPeriod ||
      acceptedRate > product.maxInterestRatePerPeriod
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE, {
        message:
          'Product interest rate limits have changed. Re-preview required.',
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
      annualRate = Number((annualRate * 12).toFixed(4));
    }

    const signedTerms = signedApplicationContract.termsSnapshot as Record<
      string,
      any
    >;
    const legacyFee = Number(
      loan.acceptedPlatformFee?.toString?.() ??
        loan.acceptedPlatformFee ??
        signedTerms.platformFee ??
        0,
    );
    const acceptedFeeSnapshot =
      snapshotFromRecord(signedTerms, principal) ??
      snapshotFromRecord(loan.acceptedRepaymentPreview, principal) ??
      snapshotFromRecord(
        {
          platformFee: legacyFee,
          grossPrincipal: principal,
          netDisbursementAmount: principal - legacyFee,
        },
        principal,
      );
    if (!acceptedFeeSnapshot) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_STALE, {
        message: 'Signed application is missing the accepted platform fee snapshot',
      });
    }
    const acceptedPreview = await this.calculateRepaymentPreview(
      loan,
      product,
      client,
      String(loan.id),
      acceptedFeeSnapshot,
      signedTerms.earlySettlementPolicy ?? null,
    );
    expectedNumberOfRepayments = acceptedPreview.numberOfRepayments;
    const currentFingerprint = acceptedPreview.previewFingerprint;
    if (
      currentFingerprint !== input.previewFingerprint &&
      acceptedPreview.statelessPreviewFingerprint !== input.previewFingerprint
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    if (
      signedApplicationContract.previewFingerprint !==
        input.previewFingerprint ||
      Number(signedTerms.amount) !== principal ||
      Number(signedTerms.termMonths) !== loan.termMonths ||
      Number(signedTerms.annualInterestRate) !== annualRate
    ) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_STALE);
    }

    const submissionUpdate = {
        $set: {
          status: 'APPLICATION',
          applicationStep: 'RECEIVED',
          submittedAt: new Date(),
          termsSnapshottedAt: new Date(),
          currency: product.currency?.code,
          annualInterestRate: toDecimal128(annualRate, 4),
          expectedNumberOfRepayments,
          repaymentType: expectedNumberOfRepayments === 1 ? 'BULLET' : 'INSTALLMENT',
          acceptedInterestRatePerPeriod: toDecimal128(acceptedRate, 4),
          productInterestRateFrequencyType:
            product.interestRateFrequencyType?.code ?? '',
          productAmortizationType: product.amortizationType?.code ?? '',
          productInterestType: product.interestType?.code ?? '',
          productRepaymentEvery: product.repaymentEvery,
          productRepaymentFrequencyType: product.repaymentFrequencyType.code,
          acceptedPlatformFee: toDecimal128(acceptedFeeSnapshot.platformFee, 4),
          earlySettlementPolicySnapshot: signedTerms.earlySettlementPolicy
            ? { ...signedTerms.earlySettlementPolicy, snapshotAt: signedApplicationContract.signedAt?.toISOString?.() ?? new Date().toISOString() }
            : null,
          platformFeePolicyVersion: acceptedFeeSnapshot.policyVersion,
          platformFeeTierId: acceptedFeeSnapshot.tierId,
          platformFeePercentage: toDecimal128(acceptedFeeSnapshot.percentageRate, 8),
          platformFeeFixedAmount: toDecimal128(acceptedFeeSnapshot.fixedAmount, 4),
          platformFeeMin:
            acceptedFeeSnapshot.minFee == null
              ? null
              : toDecimal128(acceptedFeeSnapshot.minFee, 4),
          platformFeeMax:
            acceptedFeeSnapshot.maxFee == null
              ? null
              : toDecimal128(acceptedFeeSnapshot.maxFee, 4),
          grossPrincipal: toDecimal128(acceptedFeeSnapshot.grossPrincipal, 4),
          netDisbursementAmount: toDecimal128(
            acceptedFeeSnapshot.netDisbursementAmount,
            4,
          ),
          acceptedRepaymentPreview: {
            ...acceptedPreview,
            source: 'PLATFORM_FEE_POLICY',
            previewFingerprint: input.previewFingerprint,
            fingerprint: input.previewFingerprint,
            currency: product.currency?.code ?? 'VND',
          },
          aiScoringStatus: 'PENDING',
          aiScoringFailureCode: null,
          aiScoringFailureCategory: null,
          aiScoringAttemptCount: 0,
          aiScoringLastAttemptAt: null,
          aiScoringNextRetryAt: null,
        },
      };
    let updated: any;
    if (this.borrowingCapacity && this.loans.db?.startSession) {
      const session = await this.loans.db.startSession();
      try {
        await session.withTransaction(async () => {
          await this.borrowingCapacity!.reserveApplication(
            borrowerId,
            String(loan.id),
            principal,
            { session },
          );
          const updateQuery: any = this.loans.findOneAndUpdate(
            { id: draftId, status: 'APPLICATION', applicationStep: 'DRAFT', borrowerId },
            submissionUpdate,
            { returnDocument: 'after', session },
          );
          updated =
            typeof updateQuery?.exec === 'function'
              ? await updateQuery.exec()
              : updateQuery;
          if (!updated) throw new AppException(ErrorCode.LOAN_SUBMISSION_FAILED);
        });
      } finally {
        await session.endSession();
      }
    } else {
      await this.borrowingCapacity?.reserveApplication(
        borrowerId,
        String(loan.id),
        principal,
      );
      updated = await this.loans.findOneAndUpdate(
        { id: draftId, status: 'APPLICATION', applicationStep: 'DRAFT', borrowerId },
        submissionUpdate,
        { returnDocument: 'after' },
      );
    }

    if (!updated) {
      await this.borrowingCapacity?.releaseApplication(String(loan.id));
      throw new AppException(ErrorCode.LOAN_SUBMISSION_FAILED);
    }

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

    this.executeAiScoring(String(updated._id)).catch(() => {
      this.logger.error('Background AI scoring failed for loan [redacted]');
    });

    return (await this.recordLoanApplicationEvidence(updated)) ?? updated;
  }

  /**
   * Starts the same per-Loan risk workflow used by submission.  The Mongo
   * update acts as the concurrency claim, so a retry cannot launch a second
   * model call while one is already RUNNING.
   */
  async executeAiScoring(loanStorageId: string): Promise<void> {
    if (this.isAiScoringDisabled()) {
      await this.markAiScoringPending(loanStorageId, 'AI_DISABLED');
      return;
    }
    const loan = await this.claimAiScoring(loanStorageId);
    if (!loan) {
      return;
    }
    await this.runAiScoring(loan);
  }

  /**
   * Claims and processes one record selected by the recovery worker. Stale
   * RUNNING records are allowed here only after the worker timeout has passed.
   */
  private async executeAiScoringRecovery(
    loanStorageId: string,
  ): Promise<'SKIPPED' | 'COMPLETED' | 'RETRY_REQUIRED' | 'FAILED'> {
    if (this.isAiScoringDisabled()) return 'SKIPPED';
    const loan = await this.claimAiScoring(loanStorageId, {
      allowStaleProcessing: true,
      allowCompletedWithoutScore: true,
    });
    if (!loan) return 'SKIPPED';
    if ((loan.aiScoringAttemptCount ?? 0) >= AI_SCORING_MAX_AUTOMATIC_ATTEMPTS) {
      await this.markAiScoringExhausted(loanStorageId, String(loan.id ?? loanStorageId));
      return 'FAILED';
    }
    try {
      const outcome = await this.runAiScoring(loan);
      return outcome === 'COMPLETED'
        ? 'COMPLETED'
        : outcome === 'FAILED'
          ? 'FAILED'
          : 'RETRY_REQUIRED';
    } catch {
      this.logger.error(
        '[CREDIT_SCORING_RECOVERY] worker failed for loan [redacted]',
      );
      return 'FAILED';
    }
  }

  /**
   * Bounded database-side sweep for applications that still need their first
   * valid score. Each candidate is claimed atomically before calling the AI
   * provider, so multiple backend instances cannot duplicate a score.
   */
  async recoverPendingAiScorings(
    limit = AI_SCORING_RECOVERY_BATCH_SIZE,
  ): Promise<{
    pending: number;
    claimed: number;
    succeeded: number;
    retried: number;
    failed: number;
  }> {
    if (this.isAiScoringDisabled()) {
      return { pending: 0, claimed: 0, succeeded: 0, retried: 0, failed: 0 };
    }

    const now = new Date();
    const staleBefore = new Date(
      now.getTime() - AI_SCORING_PROCESSING_STALE_MS,
    );
    const boundedLimit = Math.min(
      AI_SCORING_RECOVERY_BATCH_SIZE,
      Math.max(1, Number(limit) || AI_SCORING_RECOVERY_BATCH_SIZE),
    );
    const retryableStatus = {
      $in: [null, 'PENDING', 'RETRY_REQUIRED', 'COMPLETED'],
    };
    const scoreMissing = {
      $or: [
        { aiRiskScore: null },
        { aiRiskScore: { $exists: false } },
      ],
    };
    const decisionPending = {
      $or: [
        { decisionOutcome: 'PENDING' },
        { decisionOutcome: null },
        { decisionOutcome: { $exists: false } },
      ],
    };
    const attemptAvailable = {
      $or: [
        { aiScoringAttemptCount: { $lt: AI_SCORING_MAX_AUTOMATIC_ATTEMPTS } },
        { aiScoringAttemptCount: { $exists: false } },
        { aiScoringAttemptCount: null },
      ],
    };
    const retryDue = {
      $or: [
        { aiScoringNextRetryAt: null },
        { aiScoringNextRetryAt: { $lte: now } },
        { aiScoringNextRetryAt: { $exists: false } },
      ],
    };
    const retryable = {
      aiScoringStatus: retryableStatus,
      $and: [retryDue, attemptAvailable],
    };
    const staleProcessing = {
      aiScoringStatus: 'RUNNING',
      $or: [
        { aiScoringLastAttemptAt: { $lt: staleBefore } },
        { aiScoringLastAttemptAt: null },
        { aiScoringLastAttemptAt: { $exists: false } },
      ],
    };
    const filter: Record<string, unknown> = {
      ...SUBMITTED_APPLICATION_FILTER,
      applicationSignatureStatus: 'SIGNED',
      $and: [
        { $or: [retryable, staleProcessing] },
        scoreMissing,
        decisionPending,
        { aiScoringFailureCategory: { $ne: AI_SCORING_FAILURE_CATEGORIES.PERMANENT } },
      ],
    };
    const query: any = this.loans
      .find(filter)
      .select('_id')
      .sort({ aiScoringNextRetryAt: 1, submittedAt: 1, _id: 1 })
      .limit(boundedLimit)
      .lean();
    const candidates =
      typeof query?.exec === 'function' ? await query.exec() : query;
    const summary = {
      pending: Array.isArray(candidates) ? candidates.length : 0,
      claimed: 0,
      succeeded: 0,
      retried: 0,
      failed: 0,
    };

    for (const candidate of Array.isArray(candidates) ? candidates : []) {
      const candidateId = candidate._id ?? candidate.id;
      if (!candidateId) {
        summary.failed += 1;
        continue;
      }
      const outcome = await this.executeAiScoringRecovery(String(candidateId));
      if (outcome !== 'SKIPPED') summary.claimed += 1;
      if (outcome === 'COMPLETED') summary.succeeded += 1;
      if (outcome === 'RETRY_REQUIRED') summary.retried += 1;
      if (outcome === 'FAILED') summary.failed += 1;
    }
    return summary;
  }

  /** Staff may reuse a completed assessment or request a retry after failure. */
  async requestAiRiskAssessment(
    loanPublicId: string,
    staffUserId: string,
  ): Promise<StaffLoanReviewDetail> {
    const existing = await this.loans.findOne({ id: loanPublicId }).exec();
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (existing.applicationSignatureStatus !== 'SIGNED') {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }

    if (
      existing.aiScoringStatus === 'RUNNING' ||
      this.isReusableAiAssessment(existing)
    ) {
      return this.getLoanReviewDetail(loanPublicId);
    }
    if (existing.status !== 'APPLICATION' || !['RECEIVED', 'REVIEW'].includes(existing.applicationStep ?? '')) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }

    const allowLegacyMockRescore = this.shouldRescoreLegacyMock(existing);
    const claimed = await this.claimAiScoring(String(existing._id), {
      allowLegacyMockRescore,
      allowCompletedWithoutScore:
        existing.aiRiskScore == null && !allowLegacyMockRescore,
      ignoreBackoff: true,
    });
    if (claimed) {
      await this.auditLogs.create({
        action: 'AI_SCORING_REQUESTED',
        actorUserId: staffUserId,
        result: 'SUCCESS',
        targetId: String(claimed._id),
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: { source: 'STAFF_REVIEW' },
      });
      void this.runAiScoring(claimed).catch(() => {
        this.logger.error(
          'Unexpected AI scoring worker failure for loan [redacted]',
        );
      });
    }
    return this.getLoanReviewDetail(loanPublicId);
  }

  async saveAutoApprovalSettings(
    value: Record<string, unknown>,
    staffId: string,
  ) {
    if (!this.systemSettings) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System settings are unavailable',
      });
    }

    const saved = await this.systemSettings.saveSection(
      'loan-risk',
      value,
      staffId,
    );
    let autoApprovedCount = 0;
    try {
      autoApprovedCount = await this.applyAutoApprovalPolicy();
    } catch {
      // The threshold is still saved. Existing applications remain reviewable
      // and can be picked up by a later save/retry if the bulk pass fails.
      this.logger.warn(
        'Unable to apply the updated auto-approval threshold to existing loans',
      );
    }
    return { ...saved, autoApprovedCount };
  }

  private async claimAiScoring(
    loanStorageId: string,
    options: {
      allowLegacyMockRescore?: boolean;
      allowStaleProcessing?: boolean;
      allowCompletedWithoutScore?: boolean;
      ignoreBackoff?: boolean;
    } = {},
  ) {
    const statusConditions: Array<Record<string, unknown>> = [
      { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } },
    ];
    if (options.allowStaleProcessing) {
      const staleBefore = new Date(
        Date.now() - AI_SCORING_PROCESSING_STALE_MS,
      );
      statusConditions.push({
        aiScoringStatus: 'RUNNING',
        $or: [
          { aiScoringLastAttemptAt: { $lt: staleBefore } },
          { aiScoringLastAttemptAt: null },
          { aiScoringLastAttemptAt: { $exists: false } },
        ],
      } as any);
    }
    if (options.allowLegacyMockRescore) {
      statusConditions.push({
        aiScoringStatus: 'COMPLETED',
        aiModelVersion: { $in: ['dev-mock-v1', null] },
      });
    }
    if (options.allowCompletedWithoutScore) {
      statusConditions.push({
        aiScoringStatus: 'COMPLETED',
        $or: [
          { aiRiskScore: null },
          { aiRiskScore: { $exists: false } },
        ],
      });
    }
    const aiScoringStatus =
      statusConditions.length === 1 &&
      !options.allowStaleProcessing &&
      !options.allowCompletedWithoutScore
        ? statusConditions[0]
        : { $or: statusConditions };
    const setFields: Record<string, unknown> = {
      applicationStep: 'REVIEW',
      aiScoringFailureCode: null,
      aiScoringFailureCategory: null,
      aiScoringMissingInputs: [],
      aiScoringStatus: 'RUNNING',
      aiScoringLastAttemptAt: new Date(),
      aiScoringNextRetryAt: null,
    };
    if (options.allowLegacyMockRescore) {
      // Do not expose a stale mock assessment while the real provider is
      // running (or if it later fails). The next completed result is written
      // atomically to these same Loan-only fields.
      Object.assign(setFields, {
        aiPredictedStatus: null,
        aiProbabilityOfDefault: null,
        aiRecommendation: null,
        aiRiskLevel: null,
        aiRiskScore: null,
        aiModelVersion: null,
        aiScoredAt: null,
        aiInputHash: null,
        aiInputSnapshot: null,
        aiScoringMissingInputs: [],
      });
    }
    const filter: Record<string, unknown> = {
      _id: loanStorageId,
      ...SUBMITTED_APPLICATION_FILTER,
      applicationSignatureStatus: 'SIGNED',
      ...aiScoringStatus,
    };
    if (!options.ignoreBackoff) {
      filter.$and = [
        {
          $or: [
            { aiScoringNextRetryAt: null },
            { aiScoringNextRetryAt: { $lte: new Date() } },
            { aiScoringNextRetryAt: { $exists: false } },
          ],
        },
      ];
    }
    return this.loans.findOneAndUpdate(
      filter,
      {
        $set: setFields,
      },
      { returnDocument: 'after' },
    );
  }

  private isAiScoringDisabled(): boolean {
    return (
      this.config?.get<string>('integrations.creditScoringProvider') ===
      AI_SCORING_PROVIDER_DISABLED
    );
  }

  private async markAiScoringPending(
    loanStorageId: string,
    failureCode: string,
  ): Promise<void> {
    await this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        ...SUBMITTED_APPLICATION_FILTER,
        applicationSignatureStatus: 'SIGNED',
        $or: [
          { aiScoringStatus: { $nin: ['COMPLETED'] } },
          { aiScoringStatus: null },
          { aiScoringStatus: { $exists: false } },
        ],
        $and: [
          {
            $or: [
              { aiRiskScore: null },
              { aiRiskScore: { $exists: false } },
            ],
          },
          {
            $or: [
              { decisionOutcome: 'PENDING' },
              { decisionOutcome: null },
              { decisionOutcome: { $exists: false } },
            ],
          },
        ],
      },
      {
        $set: {
          ...LOAN_REVIEW_FILTER,
          aiScoringStatus: 'RETRY_REQUIRED',
          aiScoringFailureCode: failureCode,
          aiScoringFailureCategory: AI_SCORING_FAILURE_CATEGORIES.DISABLED,
          aiScoringNextRetryAt: null,
          decisionMode: null,
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: [failureCode],
          requiresHumanDecision: false,
        },
      },
      { returnDocument: 'after' },
    );

  }

  private async markAiScoringExhausted(
    loanStorageId: string,
    loanPublicId: string,
  ): Promise<void> {
    const failed = await this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        ...LOAN_REVIEW_FILTER,
        aiScoringStatus: 'RUNNING',
      },
      {
        $set: {
          aiScoringStatus: 'FAILED',
          aiScoringFailureCategory: AI_SCORING_FAILURE_CATEGORIES.PERMANENT,
          aiScoringNextRetryAt: null,
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: ['AI_SCORING_MAX_ATTEMPTS_EXCEEDED'],
          requiresHumanDecision: true,
        },
      },
      { returnDocument: 'after' },
    );
    if (!failed) return;
    await this.auditLogs.create({
      action: 'AI_SCORING_FAILED',
      actorUserId: 'system',
      result: 'FAILURE',
      targetId: loanStorageId,
      targetType: 'LOAN',
      correlationId: loanPublicId,
      metadata: {
        failureCode: 'AI_SCORING_MAX_ATTEMPTS_EXCEEDED',
        failureCategory: AI_SCORING_FAILURE_CATEGORIES.PERMANENT,
      },
    });
  }

  /**
   * A completed score is reusable only when it came from the active runtime
   * provider.  This prevents old development-mock results from remaining
   * authoritative after switching the application to the real HTTP model.
   */
  private isReusableAiAssessment(loan: Loan): boolean {
    if (loan.aiScoringStatus !== 'COMPLETED') return false;
    const provider =
      this.config?.get<string>('integrations.creditScoringProvider') ??
      'development';
    if (provider !== 'http') return true;
    return (
      Boolean(loan.aiModelVersion) && loan.aiModelVersion !== 'dev-mock-v1'
    );
  }

  private shouldRescoreLegacyMock(loan: Loan): boolean {
    const provider =
      this.config?.get<string>('integrations.creditScoringProvider') ??
      'development';
    return (
      provider === 'http' &&
      loan.aiScoringStatus === 'COMPLETED' &&
      (!loan.aiModelVersion || loan.aiModelVersion === 'dev-mock-v1')
    );
  }

  private async runAiScoring(
    loan: Loan & { _id: unknown },
  ): Promise<'COMPLETED' | 'RETRY_REQUIRED' | 'FAILED'> {
    const loanStorageId = String(loan._id);
    const loanPublicId = String(loan.id ?? loanStorageId);
    try {
      let [profile, borrower] = await Promise.all([
        this.borrowerProfiles
          .findOne({ userId: loan.borrowerId })
          .lean()
          .exec(),
        this.users
          .findOne({ id: loan.borrowerId })
          .select('dateOfBirth')
          .lean()
          .exec(),
      ]);
      if (!borrower?.dateOfBirth && this.ekycService) {
        const restored =
          await this.ekycService.ensureApprovedDateOfBirthProjection(
            loan.borrowerId,
          );
        if (restored) {
          borrower = await this.users
            .findOne({ id: loan.borrowerId })
            .select('dateOfBirth')
            .lean()
            .exec();
        }
      }
      const { input, snapshot } = await this.buildLoanRiskPredictionInput(
        loan,
        profile,
        borrower,
      );
      const aiResponse = await this.creditScoring.scoreLoan(
        loanPublicId,
        input,
      );

      let recommendationText = aiResponse.recommendation;
      if (
        this.aiRecommendation &&
        (await this.aiRecommendation.hasConfiguredKeys())
      ) {
        const ctx = await this.buildRecommendationContextForLoan(loan, {
          probabilityOfDefault: aiResponse.probabilityOfDefault,
          riskLevel: aiResponse.riskLevel,
          modelScore: aiResponse.score,
          loanAmountVnd: input.loanAmountVnd,
          termMonths: Number(loan.termMonths ?? 12),
          annualInterestRate: input.loanAnnualInterestRate,
          monthlyIncomeVnd: input.personIncomeMonthlyVnd,
          loanPercentIncome: input.loanPercentIncome,
          age: input.personAge,
          employmentLengthYears: input.personEmploymentLengthYears,
          homeOwnership: input.personHomeOwnership,
          creditHistoryLengthYears: input.creditHistoryLengthYears,
          profile,
          borrower,
        });
        const generated = await this.aiRecommendation.generateRecommendation(ctx);
        if (generated.text) {
          recommendationText = generated.text;
        }
      }

      const aiResultUpdate: Record<string, unknown> = {
        aiPredictedStatus: aiResponse.predictedStatus,
        aiProbabilityOfDefault: aiResponse.probabilityOfDefault,
        aiRecommendation: recommendationText,
        aiRiskLevel: aiResponse.riskLevel,
        aiRiskScore: aiResponse.score,
        aiModelVersion: aiResponse.modelVersion,
        aiScoredAt: new Date(),
        aiScoringFailureCode: null,
        aiScoringFailureCategory: null,
        aiScoringMissingInputs: [],
        aiScoringStatus: 'COMPLETED',
        aiScoringNextRetryAt: null,
        aiInputHash: sha256Canonical(snapshot),
        aiInputSnapshot: snapshot,
      };
      // A missing optional settings provider must fail closed. The AI result
      // remains stored for staff context, but the loan must still be queued
      // for a human decision instead of becoming an unreviewable assessment.
      if (!this.systemSettings) {
        Object.assign(aiResultUpdate, {
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionSource: 'SYSTEM_POLICY',
          decisionReasons: ['DECISION_POLICY_UNAVAILABLE'],
          requiresHumanDecision: true,
        });
      }
      await this.loans.findByIdAndUpdate(loanStorageId, {
        $set: aiResultUpdate,
      });

      await this.auditLogs.create({
        action: 'AI_SCORING_COMPLETED',
        actorUserId: 'system',
        result: 'SUCCESS',
        targetId: loanStorageId,
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: {
          modelVersion: aiResponse.modelVersion,
          probabilityOfDefault: aiResponse.probabilityOfDefault,
          riskLevel: aiResponse.riskLevel,
        },
      });

      // The model's predictedStatus is a technical model flag. The operational
      // auto-approval policy is evaluated here from the admin-configured
      // probability threshold and is deliberately snapshotted in the audit log.
      try {
        await this.autoApproveFromAi(
          loanStorageId,
          loanPublicId,
          aiResponse.probabilityOfDefault,
        );
      } catch {
        // A settings/decision write failure must not turn a valid AI result into
        // a retryable scoring failure. The application remains reviewable.
        this.logger.warn(
          '[AI Scoring] Auto-approval was not completed for [redacted]',
        );
        await this.deferDecisionToManualReview(
          loanStorageId,
          loanPublicId,
          'DECISION_POLICY_UNAVAILABLE',
        );
      }
      return 'COMPLETED';
    } catch (error) {
      const failureCode = this.aiScoringFailureCode(error);
      const failureCategory = this.aiScoringFailureCategory(
        error,
        failureCode,
      );
      const missingInputs = this.aiScoringMissingInputs(error);
      const attemptCount = (loan.aiScoringAttemptCount ?? 0) + 1;
      const retryable =
        failureCategory !== AI_SCORING_FAILURE_CATEGORIES.PERMANENT &&
        attemptCount < AI_SCORING_MAX_AUTOMATIC_ATTEMPTS;
      const nextRetryAt = retryable
        ? new Date(
            Date.now() +
              Math.min(
                AI_SCORING_RETRY_MAX_DELAY_MS,
                AI_SCORING_RETRY_BASE_DELAY_MS * 2 ** Math.max(0, attemptCount - 1),
              ),
          )
        : null;
      const persistedStatus =
        failureCode === ErrorCode.LOAN_AI_INPUT_INCOMPLETE
          ? 'RETRY_REQUIRED'
          : retryable
            ? 'RETRY_REQUIRED'
            : 'FAILED';
      this.logger.warn(
        '[AI Scoring] Failed for loan [redacted]: [redacted] ([redacted])',
      );
      const failedAssessment = await this.loans.findOneAndUpdate(
        {
          _id: loanStorageId,
          ...LOAN_REVIEW_FILTER,
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: {
            aiScoringFailureCode: failureCode,
            aiScoringFailureCategory: failureCategory,
            aiScoringMissingInputs: missingInputs,
            aiScoringStatus: persistedStatus,
            aiScoringAttemptCount: attemptCount,
            aiScoringNextRetryAt: nextRetryAt,
            decisionMode: retryable ? null : 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: [failureCode],
            requiresHumanDecision: !retryable,
          },
        },
        { returnDocument: 'after' },
      );
      await this.auditLogs.create({
        action: 'AI_SCORING_FAILED',
        actorUserId: 'system',
        result: 'FAILURE',
        targetId: loanStorageId,
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: {
          failureCode,
          failureCategory,
          retryable,
          attemptCount,
          nextRetryAt,
          ...(missingInputs.length > 0 ? { missingInputs } : {}),
        },
      });
      if (failedAssessment) {
        if (retryable) {
          await this.auditLogs.create({
            action: 'AI_SCORING_RETRY_SCHEDULED',
            actorUserId: 'system',
            result: 'SUCCESS',
            targetId: loanPublicId,
            targetType: 'LOAN',
            metadata: {
              failureCode,
              failureCategory,
              attemptCount,
              nextRetryAt,
            },
          });
        } else {
          await this.auditLogs.create({
            action: 'LOAN_DECISION_PENDING',
            actorUserId: 'system',
            result: 'SUCCESS',
            targetId: loanPublicId,
            targetType: 'LOAN',
            metadata: {
              decisionMode: 'MANUAL',
              decisionOutcome: 'PENDING',
              decisionReasons: [failureCode],
              source: 'AI_SCORING_FAILURE',
            },
          });
          await this.notifyPendingReview(loan.borrowerId);
        }
      }
      return persistedStatus === 'FAILED' ? 'FAILED' : 'RETRY_REQUIRED';
    }
  }

  private async getBatchApprovalPolicy() {
    if (!this.systemSettings) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'System settings are unavailable',
      });
    }
    return this.systemSettings.getLoanRiskPolicy();
  }

  private async findBatchApprovalCandidates(
    policy: LoanDecisionPolicy,
    loanIds?: string[],
  ) {
    if (!policy.autoApprovalEnabled || policy.autoApprovalThreshold <= 0) return [];

    return this.loans.aggregate<{
      _id: Types.ObjectId;
      id: string;
      referenceCode?: string;
      amount: unknown;
      aiProbabilityOfDefault: number;
    }>([
      {
        $match: {
          ...SUBMITTED_APPLICATION_FILTER,
          applicationSignatureStatus: 'SIGNED',
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: { $gte: 0, $lt: policy.autoApprovalThreshold },
          decisionOutcome: { $in: ['PENDING', null] },
          ...(policy.maxAutoApprovalAmount !== null
            ? { amount: { $lte: policy.maxAutoApprovalAmount } }
            : {}),
          ...(loanIds ? { id: { $in: loanIds } } : {}),
        },
      },
      {
        $lookup: {
          from: this.users.collection.name,
          localField: 'borrowerId',
          foreignField: 'id',
          pipeline: [
            { $match: { status: 'ACTIVE', ekycStatus: 'APPROVED', enabled: { $ne: false } } },
            { $project: { _id: 1 } },
          ],
          as: 'eligibleBorrower',
        },
      },
      { $match: { 'eligibleBorrower.0': { $exists: true } } },
      { $sort: { submittedAt: 1, _id: 1 } },
      { $limit: LOAN_AUTO_APPROVAL_BATCH_LIMIT + 1 },
      { $project: { id: 1, referenceCode: 1, amount: 1, aiProbabilityOfDefault: 1 } },
    ]).exec();
  }

  async previewAutoApprovalBatch() {
    const policy = await this.getBatchApprovalPolicy();
    const candidates = await this.findBatchApprovalCandidates(policy);
    return {
      policy,
      hasMore: candidates.length > LOAN_AUTO_APPROVAL_BATCH_LIMIT,
      loans: candidates.slice(0, LOAN_AUTO_APPROVAL_BATCH_LIMIT).map((loan) => ({
        id: loan.id,
        referenceCode: loan.referenceCode ?? null,
        amount: this.toReviewNumber(loan.amount),
        probabilityOfDefault: loan.aiProbabilityOfDefault,
      })),
    };
  }

  async approveBatchByPolicy(loanIds: string[], policyVersion: string, staffId: string) {
    const policy = await this.getBatchApprovalPolicy();
    if (policy.policyVersion !== policyVersion) {
      throw new AppException(ErrorCode.LOAN_REVIEW_CONFLICT);
    }
    const candidates = await this.findBatchApprovalCandidates(policy, loanIds);
    const approvedIds: string[] = [];
    const failedIds: string[] = [];
    for (const loan of candidates) {
      try {
        const approved = await this.applyOperationalLoanDecision(
          String(loan._id),
          loan.id,
          loan.aiProbabilityOfDefault,
          { policy, staffId },
        );
        if (approved) approvedIds.push(loan.id);
      } catch {
        failedIds.push(loan.id);
        this.logger.warn('Unable to process a loan in the confirmed batch');
      }
    }
    return {
      approvedIds,
      failedIds,
      skippedIds: loanIds.filter((id) => !approvedIds.includes(id) && !failedIds.includes(id)),
    };
  }

  private async applyOperationalLoanDecision(
    loanStorageId: string,
    loanPublicId: string,
    probabilityOfDefault: number,
    batch?: { policy: LoanDecisionPolicy; staffId: string },
  ): Promise<boolean> {
    if (!this.systemSettings) return false;

    const policy = batch?.policy ?? (
      typeof (this.systemSettings as any).getLoanRiskPolicy === 'function'
        ? await this.systemSettings.getLoanRiskPolicy()
        : {
            autoApprovalEnabled: true,
            autoApprovalThreshold:
              await this.systemSettings.getAutoApprovalThreshold(),
            assistedReviewThreshold: null,
            maxAutoApprovalAmount: null,
            policyVersion: 'legacy-loan-risk-policy',
          });
    const loan = await this.loans
      .findById(loanStorageId)
      .select(
        'id borrowerId amount status applicationStep aiScoringStatus applicationSignatureStatus',
      )
      .lean()
      .exec();
    if (!loan) return false;
    const allowedStatus = batch
      ? loan.status === 'APPLICATION' && ['RECEIVED', 'REVIEW'].includes(loan.applicationStep ?? '')
      : isLoanReviewReady(loan);
    if (!allowedStatus) return false;

    const borrower = await this.users
      .findOne({ id: loan.borrowerId })
      .select('status ekycStatus enabled')
      .lean()
      .exec();
    const hardBlockers: string[] = [];
    if (!borrower || borrower.enabled === false || borrower.status !== 'ACTIVE') {
      hardBlockers.push('BORROWER_NOT_ACTIVE');
    }
    if (!borrower || borrower.ekycStatus !== 'APPROVED') {
      hardBlockers.push('EKYC_NOT_APPROVED');
    }
    if (loan.applicationSignatureStatus !== 'SIGNED') {
      hardBlockers.push('APPLICATION_CONSENT_REQUIRED');
    }

    const evaluation = evaluateLoanDecision(
      {
        probabilityOfDefault,
        loanAmount: Number(loan.amount?.toString?.() ?? loan.amount ?? 0),
        hardBlockers,
      },
      policy,
    );
    if (batch && evaluation.outcome !== 'APPROVED') return false;
    const evaluatedAt = new Date();
    const decisionSnapshot = {
      ...policy,
      probabilityOfDefault,
      hardBlockers,
      evaluation: evaluation.mode,
      outcome: evaluation.outcome,
      ...(batch ? { requestedBy: batch.staffId } : {}),
    };
    const decisionFilter: Record<string, unknown> = {
      _id: loanStorageId,
      status: loan.status,
      applicationStep: loan.applicationStep,
      ...(batch ? {
        aiScoringStatus: 'COMPLETED',
        aiProbabilityOfDefault: probabilityOfDefault,
        applicationSignatureStatus: 'SIGNED',
        amount: loan.amount,
      } : {}),
      $or: [
        { decisionOutcome: 'PENDING' },
        { decisionOutcome: null },
        { decisionOutcome: { $exists: false } },
      ],
    };
    const update: Record<string, unknown> = {
      decisionMode: evaluation.mode,
      decisionOutcome: evaluation.outcome,
      decisionSource: evaluation.source,
      decisionReasons: evaluation.reasons,
      decisionPolicyVersion: policy.policyVersion,
      decisionPolicySnapshot: decisionSnapshot,
      decisionEvaluatedAt: evaluatedAt,
      requiresHumanDecision: evaluation.requiresHumanDecision,
    };
    if (evaluation.outcome === 'APPROVED') {
      const fundingSnapshot = await this.fundingSnapshotFields(evaluatedAt);
      Object.assign(update, {
        status: 'FUNDING',
        applicationStep: null,
        approvedBy: AUTO_APPROVAL_ACTOR_ID,
        approvedAt: evaluatedAt,
        decisionDecidedAt: evaluatedAt,
        fundedAmount: toDecimal128(0),
        ...fundingSnapshot,
      });
    }

    const decided = await this.loans.findOneAndUpdate(
      decisionFilter,
      { $set: update },
      { returnDocument: 'after' },
    );
    if (!decided) return false;

    try {
      await this.auditLogs.create({
        action:
          evaluation.outcome === 'APPROVED'
            ? 'LOAN_AUTO_APPROVED'
            : 'LOAN_DECISION_PENDING',
        actorUserId: batch?.staffId ?? AUTO_APPROVAL_ACTOR_ID,
        result: 'SUCCESS',
        targetId: loanPublicId,
        targetType: 'LOAN',
        metadata: {
          decisionMode: evaluation.mode,
          decisionOutcome: evaluation.outcome,
          decisionReasons: evaluation.reasons,
          probabilityOfDefault,
          policyVersion: policy.policyVersion,
          autoApprovalThreshold: policy.autoApprovalThreshold,
          status: decided.status,
        },
      });
    } catch (error) {
      if (!batch) throw error;
      this.logger.warn('Loan approved in batch but its audit event could not be saved');
    }
    if (evaluation.outcome === 'APPROVED') {
      await this.notifyReviewDecision(decided.borrowerId, 'APPROVED', 'AUTO');
    } else {
      await this.notifyPendingReview(decided.borrowerId);
    }
    return evaluation.outcome === 'APPROVED';
  }

  private async autoApproveFromAi(
    loanStorageId: string,
    loanPublicId: string,
    probabilityOfDefault: number,
  ): Promise<void> {
    await this.applyOperationalLoanDecision(
      loanStorageId,
      loanPublicId,
      probabilityOfDefault,
    );
  }

  private async deferDecisionToManualReview(
    loanStorageId: string,
    loanPublicId: string,
    reason: string,
  ) {
    let pending: any = null;
    try {
      pending = await this.loans.findOneAndUpdate(
        {
          _id: loanStorageId,
          ...LOAN_REVIEW_FILTER,
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
        {
          $set: {
            decisionMode: 'MANUAL',
            decisionOutcome: 'PENDING',
            decisionSource: 'SYSTEM_POLICY',
            decisionReasons: [reason],
            requiresHumanDecision: true,
          },
        },
        { returnDocument: 'after' },
      );
    } catch {
      this.logger.error(
        '[AI Scoring] Unable to queue manual decision for [redacted]',
      );
      return;
    }

    if (!pending) return;
    try {
      await this.auditLogs.create({
        action: 'LOAN_DECISION_PENDING',
        actorUserId: AUTO_APPROVAL_ACTOR_ID,
        result: 'SUCCESS',
        targetId: loanPublicId,
        targetType: 'LOAN',
        metadata: {
          decisionMode: 'MANUAL',
          decisionOutcome: 'PENDING',
          decisionReasons: [reason],
          source: 'DECISION_POLICY_FAILURE',
        },
      });
    } catch {
      this.logger.warn(
        '[AI Scoring] Manual decision audit failed for [redacted]',
      );
    }
    if (pending.borrowerId) {
      await this.notifyPendingReview(String(pending.borrowerId));
    }
  }

  private async applyAutoApprovalPolicy(): Promise<number> {
    return 0;
  }

  private async buildLoanRiskPredictionInput(
    loan: Loan,
    profile: any,
    borrower: any,
  ): Promise<{
    input: LoanRiskPredictionInput;
    snapshot: LoanAiInputSnapshot;
  }> {
    const monthlyIncome = this.toReviewNumber(profile?.monthlyIncome);
    const loanAmount = this.toReviewNumber(loan.amount);
    const annualRate = this.toReviewNumber(loan.annualInterestRate);
    const age = this.ageFromDateOfBirth(borrower?.dateOfBirth);
    const missingInputs: AiInputDiagnostic[] = [];
    const isBlank = (value: unknown) =>
      value === null || value === undefined || value === '';

    if (age === null) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_age',
          'EKYC_VERIFIED_DOB',
          isBlank(borrower?.dateOfBirth) ? 'missing' : 'invalid',
        ),
      );
    }
    if (monthlyIncome === null || monthlyIncome <= 0) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_income',
          'BORROWER_PROFILE',
          isBlank(profile?.monthlyIncome) ? 'missing' : 'invalid',
        ),
      );
    }
    if (!AI_HOME_OWNERSHIP_VALUES.includes(profile?.homeOwnership)) {
      missingInputs.push(
        aiInputDiagnostic(
          'person_home_ownership',
          'BORROWER_PROFILE',
          isBlank(profile?.homeOwnership) ? 'missing' : 'invalid',
        ),
      );
    }
    const employmentLength = profile?.employmentLengthYears;
    if (isBlank(employmentLength)) {
      missingInputs.push(
        aiInputDiagnostic('person_emp_length', 'BORROWER_PROFILE', 'missing'),
      );
    } else if (
      typeof employmentLength !== 'number' ||
      !Number.isFinite(employmentLength) ||
      employmentLength < 0 ||
      employmentLength > 60
    ) {
      missingInputs.push(
        aiInputDiagnostic('person_emp_length', 'BORROWER_PROFILE', 'invalid'),
      );
    }
    if (!AI_LOAN_INTENTS.includes(loan.loanIntent as any)) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_intent',
          'LOAN_APPLICATION',
          isBlank(loan.loanIntent) ? 'missing' : 'invalid',
        ),
      );
    }
    if (loanAmount === null || loanAmount <= 0) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_amnt',
          'LOAN_APPLICATION',
          isBlank(loan.amount) ? 'missing' : 'invalid',
        ),
      );
    }
    if (annualRate === null || annualRate < 0 || annualRate > 100) {
      missingInputs.push(
        aiInputDiagnostic(
          'loan_int_rate',
          'LOAN_APPLICATION',
          isBlank(loan.annualInterestRate) ? 'missing' : 'invalid',
        ),
      );
    }
    const loanPercentIncome =
      monthlyIncome && loanAmount ? loanAmount / (monthlyIncome * 12) : null;
    if (
      loanPercentIncome !== null &&
      (!Number.isFinite(loanPercentIncome) ||
        loanPercentIncome <= 0 ||
        loanPercentIncome > 1)
    ) {
      missingInputs.push(
        aiInputDiagnostic('loan_percent_income', 'DERIVED', 'invalid'),
      );
    }
    if (missingInputs.length > 0) {
      throw new AppException(ErrorCode.LOAN_AI_INPUT_INCOMPLETE, {
        details: {
          // Keep the original field-only shape for older consumers while the
          // structured list gives staff the exact reason and source.
          missingFeatures: missingInputs.map((item) => item.field),
          missingInputs,
        },
      });
    }

    const creditHistory = await this.creditHistory.derive(loan.borrowerId);
    const input: LoanRiskPredictionInput = {
      personAge: age!,
      personIncomeMonthlyVnd: monthlyIncome!,
      personHomeOwnership: profile.homeOwnership,
      personEmploymentLengthYears: profile.employmentLengthYears,
      loanIntent: loan.loanIntent!,
      loanAmountVnd: loanAmount!,
      loanAnnualInterestRate: annualRate,
      loanPercentIncome: loanPercentIncome!,
      priorDefaultOnFile: 'N',
      creditHistoryLengthYears: creditHistory.years,
    };

    return {
      input,
      snapshot: {
        policyVersion: AI_INPUT_POLICY_VERSION,
        capturedAt: new Date(),
        features: {
          person_age: { value: input.personAge, source: 'EKYC_VERIFIED_DOB' },
          person_income: {
            value: input.personIncomeMonthlyVnd,
            source: 'USER_DECLARED',
          },
          person_home_ownership: {
            value: input.personHomeOwnership,
            source: 'USER_DECLARED',
          },
          person_emp_length: {
            value: input.personEmploymentLengthYears,
            source: 'USER_DECLARED',
          },
          loan_intent: { value: input.loanIntent, source: 'LOAN_APPLICATION' },
          loan_amnt: { value: input.loanAmountVnd, source: 'LOAN_FINAL_TERMS' },
          loan_int_rate: {
            value: input.loanAnnualInterestRate,
            source: 'LOAN_FINAL_TERMS',
          },
          cb_person_default_on_file: {
            value: 'N',
            source: 'SYSTEM_ASSUMPTION',
          },
          cb_person_cred_hist_length: {
            value: input.creditHistoryLengthYears,
            source: creditHistory.source,
          },
          loan_percent_income: {
            value: input.loanPercentIncome,
            source: 'RUNTIME_DERIVED',
          },
        },
      },
    };
  }

  private ageFromDateOfBirth(value: unknown): number | null {
    if (!value) return null;
    const dateOfBirth = new Date(String(value));
    if (Number.isNaN(dateOfBirth.getTime())) return null;
    const today = new Date();
    let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
    const hasBirthdayPassed =
      today.getUTCMonth() > dateOfBirth.getUTCMonth() ||
      (today.getUTCMonth() === dateOfBirth.getUTCMonth() &&
        today.getUTCDate() >= dateOfBirth.getUTCDate());
    if (!hasBirthdayPassed) age -= 1;
    return age >= 18 && age <= 100 ? age : null;
  }

  private aiScoringFailureCode(error: unknown): ErrorCode {
    if (
      error instanceof AppException &&
      error.code === ErrorCode.LOAN_AI_INPUT_INCOMPLETE
    ) {
      return error.code;
    }
    return ErrorCode.AI_SCORING_UNAVAILABLE;
  }

  private aiScoringFailureCategory(
    error: unknown,
    failureCode: ErrorCode,
  ): string {
    if (failureCode === ErrorCode.LOAN_AI_INPUT_INCOMPLETE) {
      return AI_SCORING_FAILURE_CATEGORIES.PERMANENT;
    }
    if (error instanceof AppException) {
      const response = error.getResponse();
      if (response && typeof response === 'object') {
        const category = (response as Record<string, unknown>)
          .failureCategory;
        if (
          typeof category === 'string' &&
          Object.values(AI_SCORING_FAILURE_CATEGORIES).includes(category as any)
        ) {
          return category;
        }
      }
    }
    return failureCode === ErrorCode.AI_SCORING_UNAVAILABLE
      ? AI_SCORING_FAILURE_CATEGORIES.UNAVAILABLE
      : AI_SCORING_FAILURE_CATEGORIES.PERMANENT;
  }

  private aiScoringMissingInputs(error: unknown): AiInputDiagnostic[] {
    if (!(error instanceof AppException)) return [];
    const response = error.getResponse();
    if (!response || typeof response !== 'object') return [];
    return sanitizeAiInputDiagnostics(
      (response as Record<string, unknown>).missingInputs,
    );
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

    const products = await this.fineract.listLoanProducts();
    const product = products.find(
      (p) => String(p.id) === String(loan.loanProductId),
    );
    if (!product)
      throw new AppException(ErrorCode.PRODUCT_UNAVAILABLE, {
        message: 'Loan product not found in Fineract',
      });
    return this.calculateRepaymentPreview(loan, product, client, draftId);
  }

  private async calculateRepaymentPreview(
    loan: Loan,
    product: FineractLoanProduct,
    client: FineractClient,
    draftId: string | null,
    feeOverride?: PlatformFeeSnapshot,
    earlyPolicyOverride?: EarlySettlementPolicy | null,
  ): Promise<RepaymentPreviewResponse> {
    const principal = Number(loan.amount.toString());
    const earlySettlementPolicy = earlyPolicyOverride !== undefined ? earlyPolicyOverride ?? undefined : loan.earlySettlementPolicySnapshot ??
      (loan.acceptedRepaymentPreview?.earlySettlementPolicy as EarlySettlementPolicy | undefined) ??
      (this.systemSettings?.getSection
        ? (await this.systemSettings.getSection('early-settlement-policy')).value as unknown as EarlySettlementPolicy
        : DEFAULT_EARLY_SETTLEMENT_POLICY);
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

    const defaultedLoanCount = await this.countActiveDefaultedLoans(borrowerId);
    if (defaultedLoanCount > 0) reasons.push('DEFAULTED_LOAN');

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
      else if (creditProfile.maxLoanAmount <= 0)
        reasons.push('CREDIT_SCORE_INSUFFICIENT');
    }
    const capacity = await this.borrowingCapacity?.getBorrowingCapacity(
      borrowerId,
    );
    return {
      eligible: reasons.length === 0,
      reasons,
      ...(capacity ?? {}),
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
    const capacity = await this.borrowingCapacity?.getBorrowingCapacity(
      borrowerId,
    );

    const fineractProducts = await this.fineract.listLoanProducts();
    return fineractProducts
      .filter(
        (p) =>
          p.status === 'loanProduct.active' &&
          p.minPrincipal != null &&
          p.maxPrincipal != null,
      )
      .map((p) => {
        const purposeCategory = purposeCategoryForLoanProduct(p.shortName);
        const effectiveMinPrincipal = p.minPrincipal!;
        const effectiveMaxPrincipal = Math.min(
          p.maxPrincipal!,
          creditProfile.maxLoanAmount,
          capacity?.availableBorrowingLimit ?? creditProfile.maxLoanAmount,
        );
        const productMaxPrincipal = capacity?.canBorrow === false
          ? 0
          : effectiveMaxPrincipal;
        const configuredPrincipalStep = Number(
          p.inMultiplesOf ?? p.currency?.inMultiplesOf ?? 1,
        );
        const principalStep =
          Number.isInteger(configuredPrincipalStep) && configuredPrincipalStep > 0
            ? configuredPrincipalStep
            : 1;
        return {
          id: p.id,
          name: p.name,
          shortName: p.shortName,
          purposeCategory,
          // `loanIntent` is the canonical field consumed by newer clients;
          // retain `purposeCategory` above for clients from the first UX hotfix.
          loanIntent: purposeCategory,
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
          effectiveMaxPrincipal: productMaxPrincipal,
          eligibleForProduct: effectiveMinPrincipal <= productMaxPrincipal,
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
          applicationConstraints: {
            principal: {
              min: effectiveMinPrincipal,
              max: effectiveMaxPrincipal,
              step: principalStep,
              integer: true,
              currency: p.currency.code,
            },
            term: {
              minMonths: (p.minNumberOfRepayments ?? 1) * p.repaymentEvery,
              maxMonths: (p.maxNumberOfRepayments ?? p.numberOfRepayments) * p.repaymentEvery,
              stepMonths: p.repaymentEvery,
            },
            requestedInterestRate: {
              min: p.minInterestRatePerPeriod,
              max: p.maxInterestRatePerPeriod,
              decimalPlaces: 2,
              unit: p.interestRateFrequencyType.code,
              step: 0.01,
            },
          },
          interestFrequencyType: p.interestRateFrequencyType.value,
          amortizationType: p.amortizationType.value,
          interestType: p.interestType.value,
        };
      });
  }

  async listInvestmentProducts() {
    const fineractProducts = await this.fineract.listLoanProducts();

    return fineractProducts
      .filter((product) => product.status === 'loanProduct.active')
      .map((product) => ({
        id: product.id,
        loanIntent: purposeCategoryForLoanProduct(product.shortName),
        name: product.name,
        shortName: product.shortName,
      }));
  }

  private async findLoanForCoreOperation(loanId: string) {
    const publicLoan = await this.loans.findOne({ id: loanId }).exec();
    if (publicLoan || !Types.ObjectId.isValid(loanId)) return publicLoan;
    return this.loans.findOne({ _id: loanId }).exec();
  }

  async provisionFineractLoan(loanId: string) {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED, {
        message: 'Loan must be in FUNDED state to provision',
      });
    }

    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({
        loanId: String(loan.id),
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      })
      .exec();
    if (!contract || contract.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID, {
        message: 'An ACTIVE contract is required before provisioning',
      });
    }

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
          id: loan.id,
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
        { returnDocument: 'after' },
      )
      .exec();

    if (!lockedLoan) {
      // Either it was provisioned concurrently, or deleted, or actively PROVISIONING
      const currentLoan = await this.loans.findOne({ id: loan.id }).exec();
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

    const activeLoan = lockedLoan;

    try {
      const fineractClient = await this.fineract.findClient(
        activeLoan.borrowerId,
      );
      if (!fineractClient) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND, {
          message: 'Borrower does not have a linked Fineract Client',
        });
      }

      const externalId = `p2p-loan-${String(activeLoan.id)}`;

      let coreLoanId: string;
      let coreLoanAccountNo: string;

    // Lookup in Fineract for crash recovery idempotency
      const existingFineractLoan =
        await this.fineract.findLoanByExternalId(externalId);

      if (existingFineractLoan) {
      coreLoanId = String(existingFineractLoan.id);
      coreLoanAccountNo = existingFineractLoan.accountNo;
    } else {
      const products = await this.fineract.listLoanProducts();
      const product = products.find((p) => p.id === activeLoan.loanProductId);
      if (!product) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
          message: 'Accepted loan product no longer exists in Fineract core',
        });
      }

      if (product.currency?.code !== activeLoan.currency) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message:
            'Core product currency does not match accepted loan currency',
        });
      }

      const repaymentEveryChanged =
        product.repaymentEvery != null &&
        activeLoan.productRepaymentEvery != null &&
        Number(product.repaymentEvery) !== Number(activeLoan.productRepaymentEvery);
      const acceptedRepaymentCount = activeLoan.expectedNumberOfRepayments;
      const maxRepaymentCount = product.maxNumberOfRepayments ?? product.numberOfRepayments;
      const repaymentCountOutsideCurrentProduct =
        acceptedRepaymentCount != null &&
        ((product.minNumberOfRepayments != null &&
          acceptedRepaymentCount < product.minNumberOfRepayments) ||
          (maxRepaymentCount != null && acceptedRepaymentCount > maxRepaymentCount));
      const acceptedRate = Number(activeLoan.acceptedInterestRatePerPeriod?.toString() ?? NaN);
      const rateOutsideCurrentProduct =
        Number.isFinite(acceptedRate) &&
        ((product.minInterestRatePerPeriod != null && acceptedRate < Number(product.minInterestRatePerPeriod)) ||
          (product.maxInterestRatePerPeriod != null && acceptedRate > Number(product.maxInterestRatePerPeriod)));
      const termsChanged =
        !coreTermsEquivalent(
          product.repaymentFrequencyType.code,
          activeLoan.productRepaymentFrequencyType,
        ) ||
        !coreTermsEquivalent(
          product.interestRateFrequencyType.code,
          activeLoan.productInterestRateFrequencyType,
        ) ||
        !coreTermsEquivalent(product.amortizationType.code, activeLoan.productAmortizationType) ||
        !coreTermsEquivalent(product.interestType.code, activeLoan.productInterestType) ||
        repaymentEveryChanged ||
        repaymentCountOutsideCurrentProduct ||
        rateOutsideCurrentProduct;

      if (termsChanged) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message:
            'Core product terms have changed incompatibly. Cannot provision accepted terms.',
        });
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
        interestCalculationPeriodType:
          product.interestCalculationPeriodType?.id ?? 1,
        transactionProcessingStrategyCode:
          product.transactionProcessingStrategyCode ?? 'mifos-standard-strategy',
        expectedDisbursementDate,
        submittedOnDate,
        externalId,
        charges: (() => {
          const exactFeeCharge = this.platformFeeChargeInput(activeLoan, product);
          return [
            ...productChargesForSchedule(product),
            ...(exactFeeCharge ? [exactFeeCharge] : []),
          ];
        })(),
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
        this.logger.error('Fineract Loan Provisioning Failed: [redacted]');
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

      activeLoan.fineractLoanId = coreLoanId;
      activeLoan.fineractLoanAccountNo = coreLoanAccountNo;
      activeLoan.fineractProvisioningStatus = 'PROVISIONED';
      activeLoan.fineractProvisionedAt = new Date();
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
    } catch (error: unknown) {
      if (activeLoan.fineractProvisioningStatus === 'PROVISIONING') {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save().catch(() => undefined);
        await this.auditLogs
          .create([
            {
              action: 'FINERACT_LOAN_PROVISIONING_FAILED',
              actorUserId: 'SYSTEM',
              result: 'FAILURE',
              targetId: activeLoan.id,
              targetType: 'LOAN',
              metadata: {
                errorCode:
                  error instanceof AppException
                    ? error.code
                    : ErrorCode.FINERACT_UNAVAILABLE,
              },
            },
          ])
          .catch(() => undefined);
      }
      throw error;
    }
  }

  private async findFinalFundedAgreement(loanId: string) {
    return this.contracts
      .findOne({
        loanId,
        type: 'LOAN',
        scope: 'FUNDED',
        status: 'ACTIVE',
        finalizedAt: { $ne: null },
      })
      .exec();
  }

  private async disbursementGuards(loan: Loan, agreement?: any) {
    const finalAgreement = agreement ?? (await this.findFinalFundedAgreement(String(loan.id)));
    const amount = loan.amount == null ? 0 : decimalToSafeNumber(loan.amount);
    const fullyFunded = Boolean(
      loan.amount != null &&
        loan.fundedAmount != null &&
        decimalToScaledInteger(loan.fundedAmount) ===
          decimalToScaledInteger(loan.amount),
    );
    const finalAgreementFinalized = Boolean(
      finalAgreement?.scope === 'FUNDED' &&
        finalAgreement.status === 'ACTIVE' &&
        finalAgreement.finalizedAt,
    );
    const borrowerSignatureExists = Boolean(
      loan.applicationSignatureStatus === 'SIGNED' &&
        loan.signedApplicationContractHash &&
        finalAgreement?.borrowerAcceptance?.signatureId,
    );
    const acceptanceIds = Array.isArray(finalAgreement?.investorAcceptanceIds)
      ? finalAgreement.investorAcceptanceIds
      : [];
    const acceptanceSnapshot = Array.isArray(
      finalAgreement?.investorAcceptancesSnapshot,
    )
      ? finalAgreement.investorAcceptancesSnapshot
      : [];
    const acceptedAmount = acceptanceSnapshot.reduce(
      (total: number, item: any) => total + Number(item?.amount ?? 0),
      0,
    );
    const investorAcceptancesComplete = Boolean(
      acceptanceIds.length > 0 &&
        acceptanceSnapshot.length === acceptanceIds.length &&
        acceptanceSnapshot.every((item: any) =>
          acceptanceIds.includes(item?.acceptanceId),
        ) &&
        Number.isFinite(acceptedAmount) &&
        Math.abs(acceptedAmount - amount) < 0.005,
    );

    const committedInvestments = this.investmentModel
      ? await this.investmentModel
          .find({
            loanId: String(loan.id),
            status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
          })
          .select('id amount fundingPath sourceSavingsAccountId')
          .lean()
          .exec()
      : [];
    const committedInvestmentAmount = this.investmentModel
      ? committedInvestments.reduce(
          (total, investment: any) => total + decimalToSafeNumber(investment.amount),
          0,
        )
      : acceptedAmount;
    const directInvestments = committedInvestments.filter(
      (investment: any) => investment.fundingPath === 'DIRECT_SINGLE_INVESTOR',
    );
    const directSingleInvestorPath =
      directInvestments.length === 1 &&
      Math.abs(committedInvestmentAmount - amount) < 0.005;
    const settlementSavingsAccountId = this.fineract.getSettlementSavingsAccountId();
    const custodyMovements = this.financialMovementModel
      ? await this.financialMovementModel
          .find({
            loanId: String(loan.id),
            type: 'INVESTMENT_FUNDING',
            status: 'COMPLETED',
            toSavingsAccountId: settlementSavingsAccountId,
          })
          .select('amount')
          .lean()
          .exec()
      : [];
    const custodyAmount = this.financialMovementModel
      ? custodyMovements.reduce(
          (total, movement: any) => total + decimalToSafeNumber(movement.amount),
          0,
        )
      : amount;
    const directMovement =
      directSingleInvestorPath && this.financialMovementModel
        ? await this.financialMovementModel
            .findOne({
              loanId: String(loan.id),
              investmentId: directInvestments[0]?.id,
              type: 'BORROWER_DISBURSEMENT',
              idempotencyKey: `loan-direct-payout:${String(loan.id)}`,
              status: { $in: ['PENDING', 'PROCESSING', 'COMPLETED'] },
            })
            .select('amount fromSavingsAccountId toSavingsAccountId status fromUserId')
            .lean()
            .exec()
        : null;
    // The real LoanModule always registers both models. The fallback keeps
    // lightweight legacy/unit containers compatible; live production paths
    // therefore remain fail-closed on the persisted custody ledger.
    const custodyBackingValid =
      !this.investmentModel || !this.financialMovementModel
        ? true
        : directSingleInvestorPath
          ? Boolean(directMovement) && Math.abs(committedInvestmentAmount - amount) < 0.005
          : Math.abs(committedInvestmentAmount - amount) < 0.005 &&
            Math.abs(custodyAmount - amount) < 0.005;

    let settlement: any = null;
    let borrowerSavings: any = null;
    if (!directSingleInvestorPath) try {
      settlement = await this.fineract.getSavingsAccount(
        this.fineract.getSettlementSavingsAccountId(),
      );
    } catch {
      settlement = null;
    }
    try {
      if (loan.receivingAccountId) {
        borrowerSavings = await this.fineract.getSavingsAccount(
          loan.receivingAccountId,
        );
        const client = await this.fineract.findClient(loan.borrowerId);
        if (
          client &&
          !(await this.fineract.verifySavingsAccountOwnership(
            String(client.id),
            loan.receivingAccountId,
          ))
        ) {
          borrowerSavings = null;
        }
      } else if (this.banking) {
        borrowerSavings = await this.banking.getDefaultBankAccount(
          loan.borrowerId,
        );
      }
    } catch {
      borrowerSavings = null;
    }

    const active = (account: any) =>
      Boolean(
        account &&
          (account.active === true ||
            account.status?.toUpperCase?.() === 'ACTIVE'),
      );
    const settlementCurrency = settlement?.currencyCode ?? settlement?.currency;
    const borrowerCurrency =
      borrowerSavings?.currencyCode ?? borrowerSavings?.currency;
    const currencyMatches =
      !settlementCurrency || !borrowerCurrency || settlementCurrency === borrowerCurrency;
    let directSource: any = null;
    if (directSingleInvestorPath && directMovement) {
      try {
        directSource = await this.fineract.getSavingsAccount(
          directMovement.fromSavingsAccountId,
        );
        if (directMovement.fromUserId) {
          const client = await this.fineract.findClient(directMovement.fromUserId);
          if (
            client &&
            !(await this.fineract.verifySavingsAccountOwnership(
              String(client.id),
              directMovement.fromSavingsAccountId,
            ))
          ) {
            directSource = null;
          }
        }
      } catch {
        directSource = null;
      }
    }
    const directCurrencyMatches =
      !directSource?.currencyCode ||
      !borrowerCurrency ||
      directSource.currencyCode === borrowerCurrency;
    const directBackingValid = Boolean(
      directMovement &&
        borrowerSavings &&
        String(directMovement.toSavingsAccountId) === String(borrowerSavings.id) &&
        (directMovement.status === 'COMPLETED' ||
          (active(directSource) &&
            directCurrencyMatches &&
            (directSource.availableBalance ?? 0) >= amount)),
    );
    const settlementBackingValid = directSingleInvestorPath
      ? directBackingValid
      : Boolean(
          active(settlement) &&
            currencyMatches &&
            custodyBackingValid &&
            (settlement.availableBalance ?? 0) >= amount,
        );
    const borrowerSavingsAccountExists = Boolean(
      active(borrowerSavings) && currencyMatches,
    );
    const ready = Boolean(
      loan.status === 'FUNDED' &&
        fullyFunded &&
        finalAgreementFinalized &&
        borrowerSignatureExists &&
        investorAcceptancesComplete &&
        settlementBackingValid &&
        borrowerSavingsAccountExists,
    );

    return {
      fullyFunded,
      finalAgreementFinalized,
      borrowerSignatureExists,
      investorAcceptancesComplete,
      committedInvestmentAmount,
      custodyAmount,
      custodyBackingValid,
      settlementBackingValid,
      borrowerSavingsAccountExists,
      ready,
    };
  }

  private disbursementSummary(
    loan: any,
    guards?: Awaited<ReturnType<LoanService['disbursementGuards']>> | null,
  ): StaffLoanDisbursementSummary {
    const displayGuards = guards ?? {
      fullyFunded: Boolean(
        loan.amount != null &&
          loan.fundedAmount != null &&
          decimalToScaledInteger(loan.fundedAmount) ===
            decimalToScaledInteger(loan.amount),
      ),
      finalAgreementFinalized: false,
      borrowerSignatureExists: false,
      investorAcceptancesComplete: false,
      committedInvestmentAmount: 0,
      custodyAmount: 0,
      custodyBackingValid: false,
      settlementBackingValid: false,
      borrowerSavingsAccountExists: false,
      ready: false,
    };
    const approvalStatus = loan.disbursementApprovalStatus ?? null;
    const status = loan.disbursementStatus ?? (loan.status === 'FUNDED' ? 'PENDING' : null);
    const operationalStatus = this.operationalDisbursementStatus(loan, status);
    return {
      decisionMode: loan.disbursementDecisionMode ?? null,
      approvalStatus,
      status,
      operationalStatus,
      amount: this.toReviewNumber(loan.amount) ?? 0,
      thresholdSnapshot: this.toReviewNumber(loan.disbursementThresholdSnapshot),
      policyVersion: loan.disbursementPolicyVersion ?? null,
      approvedBy: loan.disbursementApprovedBy ?? null,
      approvedAt: loan.disbursementApprovedAt ?? null,
      autoApprovedAt: loan.disbursementAutoApprovedAt ?? null,
      decisionEvaluatedAt: loan.disbursementDecisionEvaluatedAt ?? null,
      startedAt: loan.disbursementStartedAt ?? null,
      disbursedAt: loan.disbursedAt ?? null,
      failureCode: loan.disbursementFailureCode ?? null,
      lastAttemptAt: loan.disbursementLastAttemptAt ?? null,
      failureStage: status === 'FAILED' || status === 'RECONCILIATION_REQUIRED'
        ? ['PROCESSING', 'FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.fineractPayoutStatus)
          ? 'PAYOUT'
          : ['DISBURSING', 'FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.fineractDisbursementStatus)
            ? 'CORE_DISBURSEMENT'
            : !loan.fineractLoanId && ['PROVISIONING', 'FAILED'].includes(loan.fineractProvisioningStatus)
              ? 'CORE_PROVISIONING'
              : null
        : null,
      orchestrationStatus: loan.fundedOrchestrationStatus ?? null,
      orchestrationStep: loan.fundedOrchestrationStep ?? null,
      orchestrationAttemptAt: loan.fundedOrchestrationAttemptAt ?? null,
      orchestrationRetryCount: loan.fundedOrchestrationRetryCount ?? 0,
      orchestrationFailureCode: loan.fundedOrchestrationFailureCode ?? null,
      // Retained for old clients, never exposed as an active action.
      canApprove: false,
      canRetry: Boolean(
        loan.status === 'FUNDED' &&
          ['FAILED', 'RECONCILIATION_REQUIRED'].includes(status),
      ),
      guards: displayGuards,
    };
  }

  private operationalDisbursementStatus(
    loan: any,
    disbursementStatus: string | null,
  ) {
    if (loan.status === 'ACTIVE') return 'ACTIVE';
    if (loan.status === 'FUNDING') return 'FUNDING';
    if (disbursementStatus === 'FAILED') return 'DISBURSEMENT_FAILED';
    if (disbursementStatus === 'RECONCILIATION_REQUIRED') {
      return 'RECONCILIATION_REQUIRED';
    }
    if (
      disbursementStatus === 'PROCESSING' ||
      loan.fineractProvisioningStatus === 'PROVISIONING' ||
      loan.fineractDisbursementStatus === 'DISBURSING' ||
      ['DISBURSING', 'AUTOMATIC_DISBURSEMENT'].includes(loan.fundedOrchestrationStep)
    ) {
      return 'DISBURSING';
    }
    if (
      loan.status === 'FUNDED' &&
      ['FINAL_AGREEMENT', 'FINALIZING_AGREEMENT'].includes(loan.fundedOrchestrationStep)
    ) {
      return 'FINALIZING_AGREEMENT';
    }
    return loan.status === 'FUNDED' ? 'FUNDED' : loan.status;
  }

  private async restoreDevelopmentCustodyFunding(loan: Loan): Promise<boolean> {
    if (
      !this.fineract.isDevelopmentProvider?.() ||
      !this.financialMovementModel ||
      !this.banking ||
      loan.fineractLoanId ||
      loan.fineractDisbursementStatus ||
      loan.fineractPayoutStatus
    ) return false;

    const settlementId = this.fineract.getSettlementSavingsAccountId();
    if (settlementId !== 'dev-settlement-savings') return false;

    const entries = await this.financialMovementModel
      .find({ loanId: String(loan.id) })
      .limit(2)
      .lean()
      .exec();
    const [funding] = entries;
    if (
      entries.length !== 1 ||
      funding.type !== 'INVESTMENT_FUNDING' ||
      funding.status !== 'COMPLETED' ||
      funding.toSavingsAccountId !== settlementId ||
      !funding.fromSavingsAccountId.startsWith('dev-savings-') ||
      !funding.fromUserId ||
      funding.fromUserId === loan.borrowerId ||
      funding.currency !== loan.currency ||
      !funding.providerReference?.startsWith('dev-transfer-') ||
      !funding.providerExternalReference ||
      funding.fineractTransactionId !== funding.providerExternalReference ||
      decimalToScaledInteger(funding.amount) !== decimalToScaledInteger(loan.amount)
    ) return false;

    const amount = decimalToSafeNumber(funding.amount);
    const externalReference = funding.providerExternalReference;
    const existing = await this.fineract.findSavingsTransfer({
      amount,
      externalReference,
      fromSavingsAccountId: funding.fromSavingsAccountId,
      toSavingsAccountId: settlementId,
    });
    if (existing) return false;

    // Replay the completed DEV transfer on the recreated wallets using the same key.
    const [wallet, settlement] = await Promise.all([
      this.banking.getDefaultBankAccount(funding.fromUserId),
      this.fineract.getSavingsAccount(settlementId),
    ]);
    if (!wallet || !settlement?.clientId) return false;
    const source = await this.fineract.getSavingsAccount(wallet.id);
    if (!source?.clientId || !source.id.startsWith('dev-savings-')) return false;

    await this.fineract.transferSavingsFunds({
      amount,
      externalReference,
      fromClientId: source.clientId,
      fromSavingsAccountId: source.id,
      toClientId: settlement.clientId,
      toSavingsAccountId: settlementId,
      transactionDate: new Date().toISOString().slice(0, 10),
    });
    return true;
  }

  private async assertDisbursementReady(loan: Loan, isRetry = false) {
    await this.assertNoDefaultedLoan(loan.borrowerId);
    let guards = await this.disbursementGuards(loan);
    if (
      isRetry &&
      guards.fullyFunded &&
      guards.finalAgreementFinalized &&
      guards.borrowerSignatureExists &&
      guards.investorAcceptancesComplete &&
      guards.custodyBackingValid &&
      guards.borrowerSavingsAccountExists &&
      await this.restoreDevelopmentCustodyFunding(loan)
    ) {
      guards = await this.disbursementGuards(loan);
    }
    if (!guards.ready) {
      throw new AppException(ErrorCode.LOAN_NOT_READY_FOR_DISBURSEMENT, {
        message: 'Funding, final agreement, signatures, savings accounts, and settlement backing must all be valid',
      });
    }
    return guards;
  }

  private async assertNoDefaultedLoan(borrowerId: string) {
    const count = await this.countActiveDefaultedLoans(borrowerId);
    if (count > 0) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        message: 'Bạn đang có khoản vay chuyển sang trạng thái thu hồi nợ và chưa thể vay mới.',
        details: { reasons: ['DEFAULTED_LOAN'] },
      });
    }
  }

  private async countActiveDefaultedLoans(borrowerId: string): Promise<number> {
    const model = this.loans as any;
    if (typeof model.countDocuments !== 'function') return 0;
    const query = model.countDocuments({
      borrowerId,
      repaymentStatus: 'DEFAULTED',
      status: { $in: ['ACTIVE', 'OVERDUE'] },
    });
    const result = typeof query?.exec === 'function' ? await query.exec() : await query;
    return Number.isFinite(Number(result)) ? Number(result) : 0;
  }

  /** Starts automatic disbursement once every funded-loan guard passes. */
  async evaluateDisbursementPolicy(loanId: string, actorUserId = 'SYSTEM') {
    let loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.disbursementStatus === 'COMPLETED') return loan;
    if (loan.status !== 'FUNDED') throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    const agreement = await this.findFinalFundedAgreement(String(loan.id));
    const guards = await this.disbursementGuards(loan, agreement);
    if (!guards.ready) return loan;
    // A failed/reconcilable attempt is retryable by the automatic recovery
    // pass. Only an in-flight attempt must be left alone to avoid concurrent
    // provisioning/disbursement against the core banking system.
    if (loan.disbursementStatus === 'PROCESSING') {
      return loan;
    }
    const now = new Date();
    const update = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          status: 'FUNDED',
          $or: [
            { disbursementDecisionMode: null },
            { disbursementDecisionMode: { $exists: false } },
            { disbursementApprovalStatus: { $in: ['PENDING', 'MANUALLY_APPROVED'] } },
            { disbursementStatus: null },
          ],
        },
        {
          $set: {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementStatus: 'PENDING',
            disbursementThresholdSnapshot: null,
            disbursementPolicyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
            disbursementDecisionEvaluatedAt: now,
            disbursementAutoApprovedAt: now,
            disbursementApprovedBy: 'SYSTEM',
            disbursementApprovedAt: now,
            disbursementFailureCode: null,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!update) {
      return (await this.findLoanForCoreOperation(loanId)) ?? loan;
    }
    loan = update;
    await this.auditLogs.create({
      action: 'DISBURSEMENT_AUTOMATIC_STARTED',
      actorUserId,
      result: 'SUCCESS',
      targetId: String(loan.id),
      targetType: 'LOAN',
      metadata: {
        amount: decimalToSafeNumber(loan.amount),
        policyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
      },
    });
    return this.executeDisbursement(String(loan.id), 'SYSTEM');
  }

  async approveDisbursement(loanId: string, staffUserId: string) {
    void loanId;
    void staffUserId;
    throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
      message: 'Manual disbursement approval has been retired; use automatic orchestration or retry.',
    });
  }

  async retryDisbursement(loanId: string, staffUserId: string) {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.disbursementStatus === 'COMPLETED') return loan;
    if (!['FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.disbursementStatus ?? '')) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Only a failed or reconcilable disbursement can be retried',
      });
    }
    await this.auditLogs.create({
      action: 'DISBURSEMENT_RETRY_REQUESTED',
      actorUserId: staffUserId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
    });
    return this.executeDisbursement(loanId, staffUserId, true);
  }

  private async executeDisbursement(loanId: string, actorUserId: string, isRetry = false) {
    const current = await this.findLoanForCoreOperation(loanId);
    if (!current) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (current.status === 'ACTIVE' && current.disbursementStatus === 'COMPLETED') return current;
    const staleThreshold = new Date(Date.now() - 60_000);
    const claimed = await this.loans
      .findOneAndUpdate(
        {
          id: loanId,
          status: 'FUNDED',
          $or: [
            { disbursementStatus: null },
            { disbursementStatus: 'PENDING' },
            { disbursementStatus: 'FAILED' },
            { disbursementStatus: 'RECONCILIATION_REQUIRED' },
            {
              disbursementStatus: 'PROCESSING',
              disbursementLastAttemptAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementThresholdSnapshot: null,
            disbursementPolicyVersion: AUTOMATIC_DISBURSEMENT_POLICY_VERSION,
            disbursementApprovedBy: 'SYSTEM',
            disbursementApprovedAt: new Date(),
            disbursementAutoApprovedAt: new Date(),
            disbursementStatus: 'PROCESSING',
            disbursementStartedAt: current.disbursementStartedAt ?? new Date(),
            disbursementLastAttemptAt: new Date(),
            disbursementFailureCode: null,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) {
      const raced = await this.findLoanForCoreOperation(loanId);
      if (raced?.status === 'ACTIVE' && raced.disbursementStatus === 'COMPLETED') return raced;
      if (raced?.disbursementStatus === 'PROCESSING') {
        throw new AppException(ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION);
      }
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Disbursement is already being processed or is not retryable',
      });
    }

    try {
      await this.assertDisbursementReady(claimed, isRetry);
      const provisioned = await this.provisionFineractLoan(loanId);
      const result = await this.disburseFineractLoan(
        String(provisioned.id),
        actorUserId,
      );
      const completed = await this.loans
        .findOneAndUpdate(
          { id: loanId },
          {
            $set: {
              disbursementStatus: 'COMPLETED',
              disbursedAt: result.disbursedAt ?? result.actualDisbursementDate ?? new Date(),
              disbursementFailureCode: null,
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      await this.auditLogs.create({
        action: 'DISBURSEMENT_COMPLETED',
        actorUserId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: { fineractLoanId: result.fineractLoanId },
      });
      return completed ?? result;
    } catch (error: unknown) {
      const failureCode =
        error instanceof AppException
          ? error.code
          : ErrorCode.INTERNAL_SERVER_ERROR;
      const latestState = await this.loans
        .findOne({ id: loanId })
        .select('fineractDisbursementStatus fineractPayoutStatus')
        .lean()
        .exec();
      const reconciliationRequired = [
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        ErrorCode.FINERACT_UNAVAILABLE,
      ].includes(failureCode as any) ||
        latestState?.fineractDisbursementStatus === 'DISBURSED';
      await this.loans
        .findOneAndUpdate(
          { id: loanId },
          {
            $set: {
              disbursementStatus: reconciliationRequired
                ? 'RECONCILIATION_REQUIRED'
                : 'FAILED',
              disbursementFailureCode: failureCode,
              disbursementLastAttemptAt: new Date(),
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      await this.auditLogs.create({
        action: 'DISBURSEMENT_FAILED',
        actorUserId,
        result: 'FAILURE',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: { failureCode },
      });
      throw error;
    }
  }

  async disburseFineractLoan(loanId: string, staffUserId: string) {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    await this.assertNoDefaultedLoan(loan.borrowerId);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }
    if (this.overdueServicing && !loan.overduePolicySnapshot) {
      const config = await this.overdueServicing.configurationForLoan(loan);
      await this.loans.updateOne(
        {
          id: loan.id,
          $or: [
            { overduePolicySnapshot: null },
            { overduePolicySnapshot: { $exists: false } },
          ],
        },
        { $set: {
          overduePolicySnapshot: config,
          penaltyRuleVersion: config.tierRuleVersion,
          legalPolicyVersion: config.legalPolicyVersion,
          creditPenaltyRuleVersion: config.tierRuleVersion,
          overdueAccrualEffectiveAt: new Date(),
        } },
      ).exec();
    }
    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({
        loanId: String(loan.id),
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      })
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

    const coreAlreadyDisbursed =
      loan.fineractDisbursementStatus === 'DISBURSED';
    let activeLoan = loan;
    if (!coreAlreadyDisbursed) {
      const staleThreshold = new Date(Date.now() - 60000);
      const lockedLoan = await this.loans
        .findOneAndUpdate(
          {
            id: loan.id,
            $or: [
              { fineractDisbursementStatus: null },
              { fineractDisbursementStatus: 'FAILED' },
              { fineractDisbursementStatus: 'RECONCILIATION_REQUIRED' },
              { fineractDisbursementStatus: 'DISBURSED' },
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
          { returnDocument: 'after' },
        )
        .exec();

      if (!lockedLoan) {
        const currentLoan = await this.loans.findOne({ id: loan.id }).exec();
        if (
          currentLoan &&
          currentLoan.fineractDisbursementStatus === 'DISBURSED'
        ) {
          activeLoan = currentLoan;
        } else if (
          currentLoan &&
          currentLoan.fineractDisbursementStatus === 'DISBURSING'
        ) {
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message: 'Loan is currently being disbursed by another process',
          });
        } else {
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message: 'Loan cannot be disbursed due to invalid state',
          });
        }
      } else {
        activeLoan = lockedLoan;
      }
    }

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
    } catch {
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

    // Confirm the core disbursement before paying the borrower. A retry reuses
    // the deterministic movement instead of repeating the provider command.
    if (
      statusCode === 'loanStatusType.active' &&
      coreLoan.summary?.principalOutstanding == null
    ) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Fineract servicing outstanding is unavailable',
      });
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
      if (
        !coreAlreadyDisbursed &&
        statusCode === 'loanStatusType.submitted.and.pending.approval'
      ) {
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

      if (
        !coreAlreadyDisbursed &&
        (statusCode === 'loanStatusType.submitted.and.pending.approval' ||
          statusCode === 'loanStatusType.approved')
      ) {
        const disbursementExternalId = `loan-disbursement:${activeLoan.id}`;
        const transactions = await this.fineract.listLoanTransactions(
          activeLoan.fineractLoanId!,
        );
        const alreadyRecorded = transactions.some(
          (transaction) => transaction.externalId === disbursementExternalId,
        );
        if (!alreadyRecorded) {
          await this.assertNoDefaultedLoan(activeLoan.borrowerId);
          await this.fineract.disburseLoan(activeLoan.fineractLoanId!, {
            transactionAmount: Number(activeLoan.amount.toString()),
            actualDisbursementDate: nowStr,
            externalId: disbursementExternalId,
          });
        }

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
      // A provider timeout can happen after Fineract committed the command.
      // Re-read the core resource before marking the operation as a failure;
      // this prevents a duplicate command and lets the deterministic payout
      // movement be safely reconciled on the next retry.
      const reconciledCore = await this.fineract
        .getLoan(activeLoan.fineractLoanId!)
        .catch(() => null);
      if (
        reconciledCore?.status?.code === 'loanStatusType.active' &&
        reconciledCore.summary?.principalOutstanding != null
      ) {
        coreLoan = reconciledCore;
      } else {
        activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
        await activeLoan.save();
        await this.auditLogs.create([
          {
            action: 'LOAN_DISBURSEMENT_FAILED',
            actorUserId: staffUserId || 'SYSTEM',
            result: 'FAILURE',
            targetId: activeLoan.id,
            targetType: 'LOAN',
            metadata: {
              errorCode:
                err instanceof AppException
                  ? err.code
                  : ErrorCode.FINANCIAL_TRANSFER_FAILED,
            },
          },
        ]);
        throw new AppException(
          err instanceof AppException &&
            err.code === ErrorCode.FINERACT_UNAVAILABLE
            ? ErrorCode.FINERACT_UNAVAILABLE
            : ErrorCode.INTERNAL_SERVER_ERROR,
          { message: 'Disbursement failed in Fineract core' },
        );
      }
    }

    let finalCoreLoan: any = null;
    try {
      finalCoreLoan = await this.fineract.getLoan(activeLoan.fineractLoanId!);
    } catch {
      activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message:
          'Cannot verify final loan status in core banking after disbursement',
      });
    }

    if (
      !finalCoreLoan ||
      finalCoreLoan.status?.code !== 'loanStatusType.active' ||
      finalCoreLoan.summary?.principalOutstanding == null
    ) {
      activeLoan.fineractDisbursementStatus = 'RECONCILIATION_REQUIRED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message:
          'Fineract servicing outstanding is unavailable: core loan is not active or servicing data is unavailable',
      });
    }

    activeLoan.fineractDisbursementStatus = 'DISBURSED';
    const actualDisbursementParts =
      finalCoreLoan.timeline?.actualDisbursementDate;
    if (
      Array.isArray(actualDisbursementParts) &&
      actualDisbursementParts.length >= 3
    ) {
      activeLoan.actualDisbursementDate = new Date(
        Date.UTC(
          actualDisbursementParts[0],
          actualDisbursementParts[1] - 1,
          actualDisbursementParts[2],
        ),
      );
    }
    activeLoan.originalTermSnapshot = captureOriginalTermSnapshot(
      activeLoan.originalTermSnapshot,
      activeLoan.actualDisbursementDate,
      finalCoreLoan,
    );
    activeLoan.outstandingPrincipal = toDecimal128(
      finalCoreLoan.summary.principalOutstanding,
    );
    await activeLoan.save();

    activeLoan.fineractPayoutStatus = 'PROCESSING';
    activeLoan.fineractPayoutAttemptAt = new Date();
    await activeLoan.save();
    try {
      await this.payoutBorrowerSavings(activeLoan);
    } catch (error: unknown) {
      activeLoan.fineractPayoutStatus =
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
          ? 'RECONCILIATION_REQUIRED'
          : 'FAILED';
      await activeLoan.save();
      await this.auditLogs.create([
        {
          action: 'LOAN_BORROWER_PAYOUT_FAILED',
          actorUserId: staffUserId || 'SYSTEM',
          result: 'FAILURE',
          targetId: activeLoan.id,
          targetType: 'LOAN',
          metadata: {
            errorCode:
              error instanceof AppException
                ? error.code
                : ErrorCode.FINANCIAL_TRANSFER_FAILED,
          },
        },
      ]);
      throw error;
    }

    activeLoan.fineractPayoutStatus = 'COMPLETED';
    activeLoan.status = 'ACTIVE';
    activeLoan.activatedAt =
      activeLoan.actualDisbursementDate ?? new Date();
    await activeLoan.save();
    await this.borrowingCapacity?.releaseApplication(String(activeLoan.id));
    await this.activateLoanInvestments(activeLoan.id);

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

    const disbursedAt = activeLoan.actualDisbursementDate ?? activeLoan.activatedAt ?? new Date();
    const actorRole = staffUserId ? 'ADMIN' : 'SYSTEM';
    const actorId = staffUserId || 'SYSTEM';
    await this.recordWorkflowEvent({
      aggregateType: 'LOAN', aggregateId: String(activeLoan.id),
      eventType: 'LOAN_STATUS_CHANGED', actorRole, actorId,
      subjectId: String(activeLoan.borrowerId),
      idempotencyKey: `status:ACTIVE:${disbursedAt.toISOString()}`,
      occurredAt: disbursedAt,
      details: { fromStatus: 'FUNDED', toStatus: 'ACTIVE' },
    });
    await this.recordWorkflowEvent({
      aggregateType: 'LOAN', aggregateId: String(activeLoan.id),
      eventType: 'LOAN_DISBURSED', actorRole, actorId,
      subjectId: String(activeLoan.borrowerId),
      idempotencyKey: `loan-disbursed:${activeLoan.id}`,
      occurredAt: disbursedAt,
      details: {
        amount: String(Math.round(Number(activeLoan.amount.toString()))),
        currency: String(activeLoan.currency ?? 'VND'),
        disbursementHash: sha256Canonical({
          actualDisbursementDate: disbursedAt.toISOString(),
          loanId: String(activeLoan.id),
          amount: String(activeLoan.amount.toString()),
        }),
      },
    });

    await this.notifications.create(
      activeLoan.borrowerId,
      'Giải ngân thành công',
      'Khoản vay đã được giải ngân.',
    );

    return activeLoan;
  }

  async orchestrateFundedLoan(loanId: string, actorUserId = 'SYSTEM') {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.fineractPayoutStatus === 'COMPLETED') {
      return loan;
    }
    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }

    const contract = await this.findFinalFundedAgreement(String(loan.id));
    if (!contract || contract.status !== 'ACTIVE') {
      return loan;
    }

    // Persist the funding-complete milestone once the final agreement exists;
    // retries keep the original timestamp instead of resetting the journey.
    if (!loan.fundedAt) {
      loan.fundedAt = new Date();
      await loan.save();
    }

    // Final funding is the only business trigger. Once the agreement and
    // guards are ready, the orchestration starts automatically for every
    // amount; staff commands are limited to technical retry/reconciliation.
    return this.evaluateDisbursementPolicy(String(loan.id), actorUserId);
  }

  /**
   * One-shot compatibility pass for FUNDED records created before the
   * disbursement decision fields existed. It never fabricates a final
   * agreement; records that fail a guard remain untouched for staff review.
   */
  async reconcileLegacyDisbursementDecisions() {
    const candidates = await this.loans
      .find({
        status: 'FUNDED',
        $or: [
          { disbursementDecisionMode: null },
          { disbursementDecisionMode: { $exists: false } },
          {
            disbursementDecisionMode: 'AUTO',
            disbursementApprovalStatus: 'AUTO_APPROVED',
            disbursementStatus: {
              $in: ['FAILED', 'RECONCILIATION_REQUIRED'],
            },
          },
        ],
      })
      .select('id')
      .lean()
      .exec();
    let evaluated = 0;
    let skipped = 0;
    let failed = 0;
    for (const candidate of candidates) {
      try {
        const result = await this.evaluateDisbursementPolicy(
          String(candidate.id),
          'SYSTEM:MIGRATION',
        );
        if (result.disbursementDecisionMode) evaluated += 1;
        else skipped += 1;
      } catch {
        failed += 1;
        this.logger.warn(
          'Legacy disbursement reconciliation failed for [redacted]',
        );
      }
    }
    return { candidates: candidates.length, evaluated, skipped, failed };
  }

  private async payoutBorrowerSavings(loan: Loan) {
    if (!this.banking || !this.financialMovements) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    const target = loan.receivingAccountId
      ? await this.fineract.getSavingsAccount(loan.receivingAccountId)
      : await this.banking.getDefaultBankAccount(loan.borrowerId);
    if (!target) throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    const targetIsActive =
      ('active' in target && target.active === true) ||
      target.status?.toUpperCase() === 'ACTIVE';
    if (!targetIsActive) {
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    }

    const directMovementKey = `loan-direct-payout:${loan.id}`;
    const directMovement = this.financialMovementModel
      ? await this.financialMovementModel
          .findOne({
            loanId: String(loan.id),
            type: 'BORROWER_DISBURSEMENT',
            idempotencyKey: directMovementKey,
          })
          .lean()
          .exec()
      : null;
    if (directMovement) {
      if (loan.platformFeePolicyVersion != null) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
          { message: 'A V2 fee loan was funded through the legacy direct path' },
        );
      }
      const transfer = await this.financialMovements.execute(directMovementKey);
      if (!transfer.completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      return;
    }

    if (!this.platformFeeSettlement) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
        message: 'Platform fee settlement service is unavailable',
      });
    }
    await this.platformFeeSettlement.settle(loan, target.id);
  }

  async listMine(
    borrowerId: string,
    query: BorrowerLoanListQueryDto = new BorrowerLoanListQueryDto(),
  ): Promise<BorrowerLoanListResponse> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter: Record<string, unknown> = { borrowerId };
    if (query.status) filter.status = query.status;

    const skip = (page - 1) * limit;
    const baseItemsQuery: any = this.loans.find(filter);
    const itemsQuery: any = (
      typeof baseItemsQuery?.select === 'function'
        ? baseItemsQuery.select('-aiModelVersion -aiScoredAt -aiScoringStatus -aiScoringFailureCode -aiScoringMissingInputs')
        : baseItemsQuery
    )
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit);
    const countQuery: any = this.loans.countDocuments(filter);
    const [items, totalItems] = await Promise.all([
      itemsQuery.exec(),
      countQuery.exec(),
    ]);
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
    };
  }

  async recoverApplication(
    borrowerId: string,
    previewFingerprint: string,
  ) {
    const loan = await this.loans
      .findOne({
        borrowerId,
        draftCreationFingerprint: previewFingerprint,
        status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
      })
      .sort({ createdAt: -1, _id: -1 })
      .select('id status applicationStep applicationSignatureStatus currentApplicationContractId')
      .lean()
      .exec();

    if (!loan) return null;

    return {
      applicationSignatureStatus: loan.applicationSignatureStatus ?? 'PENDING',
      applicationStep: loan.applicationStep ?? null,
      currentApplicationContractId: loan.currentApplicationContractId ?? null,
      id: loan.id,
      status: loan.status,
    };
  }

  private blockchainFailureCode(error: unknown): string {
    if (error instanceof BlockchainEvidenceIntegrityError) {
      return 'BLOCKCHAIN_EVIDENCE_INTEGRITY_CONFLICT';
    }
    if (error instanceof Error && error.name === 'AbortError') {
      return 'BLOCKCHAIN_GATEWAY_TIMEOUT';
    }
    const message = error instanceof Error ? error.message : '';
    const gatewayStatus = message.match(/^BLOCKCHAIN_GATEWAY_(\d{3})(?::|$)/);
    if (gatewayStatus) return `BLOCKCHAIN_GATEWAY_${gatewayStatus[1]}`;
    if (message === 'BLOCKCHAIN_EVIDENCE_NOT_FOUND_AFTER_COMMIT') {
      return message;
    }
    return 'BLOCKCHAIN_WRITE_FAILED';
  }

  /**
   * Commits the application lifecycle transition only after the contract
   * signature projection has been written in the same Mongo session.
   *
   * The PENDING_SIGNATURE -> SUBMITTED update is intentionally conditional so
   * duplicate sign requests are safe and only the winner owns the submission
   * side effects that run after commit.
   */
  async commitApplicationSubmissionAfterSignature(
    borrowerId: string,
    loanId: string,
    contract: Pick<Contract, 'id' | 'version' | 'documentHash'>,
    session?: TransactionClient,
  ): Promise<{ loan: Loan; transitioned: boolean }> {
    const candidateQuery: any = this.loans.findOne({ id: loanId, borrowerId });
    if (session && typeof candidateQuery.session === 'function') {
      candidateQuery.session(session);
    }
    const candidate =
      typeof candidateQuery?.exec === 'function'
        ? await candidateQuery.exec()
        : candidateQuery;
    if (!candidate) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      this.borrowingCapacity &&
      candidate.status === 'APPLICATION' &&
      ['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(candidate.applicationStep ?? '')
    ) {
      await this.borrowingCapacity.reserveApplication(
        borrowerId,
        loanId,
        Number(candidate.amount?.toString?.() ?? candidate.amount),
        { session },
      );
    }

    const submittedAt = new Date();
    const options = {
      returnDocument: 'after' as const,
      ...(session ? { session } : {}),
    };
    const transitionedQuery: any = this.loans.findOneAndUpdate(
      {
        id: loanId,
        borrowerId,
        status: 'APPLICATION',
        applicationStep: { $in: ['DRAFT', 'SIGNATURE'] },
        applicationSignatureStatus: 'SIGNED',
        currentApplicationContractId: contract.id,
        currentApplicationContractVersion: contract.version,
        signedApplicationContractHash: contract.documentHash,
      },
      {
        $set: {
          status: 'APPLICATION',
          applicationStep: 'RECEIVED',
          submittedAt,
          termsSnapshottedAt: submittedAt,
        },
      },
      options,
    );
    const transitioned =
      typeof transitionedQuery?.exec === 'function'
        ? await transitionedQuery.exec()
        : transitionedQuery;
    if (transitioned) return { loan: transitioned, transitioned: true };

    const existingQuery: any = this.loans.findOne({
      id: loanId,
      borrowerId,
    });
    if (session && typeof existingQuery?.session === 'function') {
      existingQuery.session(session);
    }
    const existing =
      typeof existingQuery?.exec === 'function'
        ? await existingQuery.exec()
        : existingQuery;
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      existing.status === 'APPLICATION' && existing.applicationStep === 'RECEIVED' &&
      existing.applicationSignatureStatus === 'SIGNED' &&
      existing.currentApplicationContractId === contract.id &&
      existing.currentApplicationContractVersion === contract.version &&
      existing.signedApplicationContractHash === contract.documentHash
    ) {
      return { loan: existing, transitioned: false };
    }
    throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
  }

  /**
   * Runs submission side effects only after the signature transaction has
   * committed. Blockchain/audit/scoring failures must not roll back a valid
   * signature or turn the API into a second submission command.
   */
  async finalizeApplicationSubmissionAfterSignature(
    loanId: string,
    borrowerId: string,
    transitioned: boolean,
  ) {
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (transitioned) {
      await this.auditLogs.create({
        action: 'LOAN_SUBMITTED',
        actorUserId: borrowerId,
        result: 'SUCCESS',
        targetId: loan.id,
        targetType: 'LOAN',
        metadata: {
          amount: Number(loan.amount.toString()),
          currency: loan.currency,
          termMonths: loan.termMonths,
          loanProductId: loan.loanProductId,
          submittedAt: loan.submittedAt,
          source: 'APPLICATION_CONTRACT_SIGNED',
        },
      });
      await this.recordLoanApplicationEvidence(loan);
    }

    if (
      loan.status === 'APPLICATION' && loan.applicationStep === 'RECEIVED' &&
      loan.applicationSignatureStatus === 'SIGNED' &&
      loan.aiScoringStatus !== 'RUNNING' &&
      loan.aiScoringStatus !== 'COMPLETED'
    ) {
      void this.executeAiScoring(String(loan._id ?? loan.id)).catch(() => {
        this.logger.error(
          'Background AI scoring failed after application signature for loan [redacted]',
        );
      });
    }
    return loan;
  }

  private async recordLoanApplicationEvidence(loan: any) {
    if (!this.blockchain || loan?.blockchainStatus === 'CONFIRMED') return loan;
    const input = buildLoanApplicationEvidenceInput(loan);
    if (!input) return loan;
    const eventId = `LOAN_SUBMITTED:${input.loanId}`;
    const executeUpdate = async (update: Record<string, unknown>) => {
      try {
        const query: any = this.loans.findOneAndUpdate(
          { id: input.loanId, borrowerId: loan.borrowerId },
          { $set: update },
          { returnDocument: 'after' },
        );
        return typeof query?.exec === 'function' ? await query.exec() : query;
      } catch {
        this.logger.error(
          'Unable to persist blockchain mapping for loan [redacted]',
        );
        return null;
      }
    };

    await executeUpdate({
      blockchainStatus: 'PENDING',
      blockchainEventId: eventId,
      blockchainLastError: null,
    });
    try {
      const result =
        await this.blockchain.recordLoanApplicationSubmitted(input);
      const update: Record<string, unknown> = {
        blockchainStatus: result.status,
        blockchainEventId: result.eventId,
        blockchainLastError: null,
      };
      if (result.transactionId) update.blockchainTxId = result.transactionId;
      if (result.blockNumber) update.blockchainBlockNumber = result.blockNumber;
      if (result.recordedAt)
        update.blockchainRecordedAt = new Date(result.recordedAt);
      await this.recordWorkflowEvent({
        aggregateType: 'LOAN',
        aggregateId: input.loanId,
        eventType: 'LOAN_APPLICATION_SUBMITTED',
        actorRole: 'BORROWER',
        actorId: String(loan.borrowerId),
        subjectId: String(loan.borrowerId),
        idempotencyKey: 'application-submitted',
        occurredAt: input.submittedAt,
        details: {
          amount: input.principalAmount,
          currency: input.currency,
          termMonths: String(input.termMonths),
          annualInterestRate: String(loan.annualInterestRate ?? '0'),
          applicationHash: input.applicationHash,
        },
      });
      if (loan.applicationSignatureStatus === 'SIGNED' && loan.currentApplicationContractId) {
        const contract = await this.contracts
          .findOne({ id: loan.currentApplicationContractId, loanId: input.loanId })
          .select('id documentHash signedContractHash signatureHash signatureMethod version signedAt')
          .lean()
          .exec();
        const contractHash = contract?.signedContractHash ?? contract?.documentHash;
        if (contractHash && contract?.signedAt) {
          const details: Record<string, string | number> = {
            contractHash,
            signatureMethod: contract.signatureMethod === 'SMART_CA' ? 'SMART_CA' : 'HANDWRITTEN',
            version: String(contract.version),
          };
          if (contract.signatureHash) details.signatureHash = contract.signatureHash;
          await this.recordWorkflowEvent({
            aggregateType: 'LOAN', aggregateId: input.loanId,
            eventType: 'CONTRACT_SIGNED', actorRole: 'BORROWER',
            actorId: String(loan.borrowerId),
            subjectId: String(loan.borrowerId),
            idempotencyKey: `contract-signed:${contract.id}:${contract.version}`,
            occurredAt: contract.signedAt,
            details,
          });
        }
      }
      return (await executeUpdate(update)) ?? loan;
    } catch (error: unknown) {
      // Never persist a gateway error body: it may include implementation
      // details, endpoints, credentials or an upstream stack trace.
      const failureCode = this.blockchainFailureCode(error);
      this.logger.error(`Blockchain evidence recording failed: ${failureCode}`);
      return (
        (await executeUpdate({
          blockchainStatus: 'FAILED',
          blockchainEventId: eventId,
          blockchainLastError: failureCode,
        })) ?? loan
      );
    }
  }

  private async recordWorkflowEvent(input: {
    aggregateType: 'LOAN' | 'INVESTMENT';
    aggregateId: string;
    eventType: string;
    actorRole: 'BORROWER' | 'INVESTOR' | 'ADMIN' | 'SYSTEM';
    actorId: string;
    subjectId?: string;
    idempotencyKey: string;
    details: Record<string, string | number>;
    occurredAt?: Date | string;
  }) {
    if (!this.blockchain) return;
    try {
      await this.blockchain.recordWorkflowEvent(input);
    } catch (error: unknown) {
      this.logger.warn(
        `Blockchain workflow event failed: ${this.blockchainFailureCode(error)}`,
      );
    }
  }

  /**
   * Returns the complete borrower-facing snapshot for one loan.
   *
   * The list endpoint is intentionally small, while the detail screen needs
   * the accepted terms, lifecycle dates, immutable preview snapshot and the
   * sanitized AI decision fields used by the borrower-facing assessment card.
   * Always scope this query by borrowerId so a borrower cannot inspect another
   * user's loan by changing the route parameter. Internal scoring provenance,
   * staff identity and core-banking mapping fields are not part of the mobile
   * contract.
   */
  async getBorrowerLoanDetail(borrowerId: string, loanId: string) {
    const query: any = this.loans.findOne({ id: loanId, borrowerId });
    const selectedQuery =
      typeof query?.select === 'function'
        ? query.select(
            '-borrowerId -approvedBy -rejectedBy -fineractLoanId -fineractLoanAccountNo -fineractProvisioningStatus -fineractProvisioningAttemptAt -fineractProvisionedAt -fineractDisbursementStatus -fineractDisbursementAttemptAt -draftCreationFingerprint -blockchainTxId -receivingAccountId',
          )
        : query;
    const loan =
      typeof selectedQuery?.exec === 'function'
        ? await selectedQuery.exec()
        : selectedQuery;

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

    const investments = this.investmentModel
      ? await this.investmentModel
          .find({ loanId: loan.id, status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] } })
          .select('investorId amount')
          .lean()
          .exec()
      : [];
    const contributionTotals = new Map<string, number>();
    for (const investment of investments) {
      const amount = decimalToSafeNumber(investment.amount);
      const investorId = investment.investorId;
      contributionTotals.set(investorId, (contributionTotals.get(investorId) ?? 0) + amount);
    }
    const contributors = contributionTotals.size > 0
      ? await this.users.find({ id: { $in: [...contributionTotals.keys()] } })
          .select('id fullName')
          .lean()
          .exec()
      : [];
    const namesById = new Map(contributors.map(({ id, fullName }) => [id, fullName]));
    const fundingContributors = [...contributionTotals].map(([id, amount]) => ({
      displayName: namesById.get(id) ?? null,
      amount,
    }));

    const fundedContractQuery: any = this.contracts
      .findOne({
        loanId: loan.id,
        type: 'LOAN',
        $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }],
      });
    const fundedContract =
      typeof fundedContractQuery?.select === 'function'
        ? await fundedContractQuery.select('id status signedAt').lean().exec()
        : typeof fundedContractQuery?.exec === 'function'
          ? await fundedContractQuery.exec()
          : fundedContractQuery;

    let loanProductName: string | null = null;
    try {
      const products = await this.fineract.listLoanProducts();
      loanProductName =
        products.find(
          (product: FineractLoanProduct) =>
            String(product.id) === String(loan.loanProductId),
        )?.name ?? null;
    } catch {
      // The stored loan terms remain the source of truth for this screen. A
      // temporary Fineract product-list outage must not hide loan details.
    }

    let repaymentEvidence = deriveLoanCompletionType(null);
    // Re-read the private provider ID; never expose it in the borrower response.
    const evidenceLoan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (evidenceLoan?.fineractLoanId) {
      try {
        const [core, payments, transactions] = await Promise.all([
          this.fineract.getLoan(evidenceLoan.fineractLoanId),
          this.payments.find({ loanId, type: 'REPAYMENT', status: 'COMPLETED' }).lean().exec(),
          this.fineract.listLoanTransactions(evidenceLoan.fineractLoanId),
        ]);
        const projection = this.overdueServicing && core
          ? await this.overdueServicing.project(evidenceLoan, core).catch(() => null) : null;
        repaymentEvidence = deriveLoanCompletionType(core ? { ...core, transactions } : null, payments, projection?.installments);
      } catch {
        this.logger.warn('Repayment history unavailable for [redacted]');
      }
    }
    const publicLoan = typeof loan.toJSON === 'function' ? loan.toJSON() : loan;
    const borrowerLoan = { ...publicLoan };
    const storedDefaultSnapshot = publicLoan.defaultDebtSnapshot as
      | (DefaultDebtSnapshot & Record<string, unknown>)
      | null
      | undefined;
    const defaultSnapshot = storedDefaultSnapshot
      ? {
        obligation: overdueObligationSemantics({
          normalInterest: safeMoney(storedDefaultSnapshot.interestOutstanding ?? storedDefaultSnapshot.normalInterestOutstanding),
          // Historical default snapshots do not identify the overdue principal subset.
          overduePrincipal: null,
          unpaidDueInterest: safeMoney(storedDefaultSnapshot.interestOutstanding ?? storedDefaultSnapshot.normalInterestOutstanding),
          overdueChargeTotal: safeMoney(storedDefaultSnapshot.accumulatedPenaltyUntilDefault ??
            safeMoney(storedDefaultSnapshot.overdueInterestOutstanding) + safeMoney(storedDefaultSnapshot.penaltyOutstanding)),
        }),
        defaultedAt: storedDefaultSnapshot.defaultedAt ?? publicLoan.defaultedAt ?? null,
        dpdAtDefault: Number(storedDefaultSnapshot.dpdAtDefault ?? 0) || null,
        principalOutstanding: safeMoney(storedDefaultSnapshot.principalOutstanding),
        interestOutstanding: safeMoney(
          storedDefaultSnapshot.interestOutstanding ?? storedDefaultSnapshot.normalInterestOutstanding,
        ),
        penaltyOutstanding: safeMoney(
          storedDefaultSnapshot.accumulatedPenaltyUntilDefault ??
          safeMoney(storedDefaultSnapshot.overdueInterestOutstanding) + safeMoney(storedDefaultSnapshot.penaltyOutstanding),
        ),
        feeOutstanding: safeMoney(
          storedDefaultSnapshot.feeOutstanding ?? storedDefaultSnapshot.unpaidFees,
        ),
        totalOutstanding: safeMoney(
          storedDefaultSnapshot.totalOutstanding ?? storedDefaultSnapshot.totalDebtAtDefault,
        ),
      }
      : null;
    // Keep internal policy/debug fields out of the borrower contract. The
    // normalized objects below contain only borrower-safe explanations.
    delete borrowerLoan.decisionReasons;
    delete borrowerLoan.decisionPolicyVersion;
    delete borrowerLoan.decisionPolicySnapshot;
    delete borrowerLoan.decisionSource;
    delete borrowerLoan.decisionEvaluatedAt;
    delete borrowerLoan.decisionDecidedAt;
    delete borrowerLoan.decisionMode;
    delete borrowerLoan.decisionOutcome;
    delete borrowerLoan.requiresHumanDecision;
    delete borrowerLoan.overduePolicySnapshot;
    delete borrowerLoan.overdueAccrualEffectiveAt;
    delete borrowerLoan.penaltyRuleVersion;
    delete borrowerLoan.legalPolicyVersion;
    delete borrowerLoan.creditPenaltyRuleVersion;
    delete borrowerLoan.aiRiskScore;
    delete borrowerLoan.aiProbabilityOfDefault;
    delete borrowerLoan.aiRiskLevel;
    delete borrowerLoan.aiRecommendation;
    delete borrowerLoan.aiModelVersion;
    delete borrowerLoan.aiScoredAt;
    delete borrowerLoan.aiScoringStatus;
    delete borrowerLoan.aiScoringFailureCode;
    delete borrowerLoan.aiScoringFailureCategory;
    delete borrowerLoan.aiScoringAttemptCount;
    delete borrowerLoan.aiScoringLastAttemptAt;
    delete borrowerLoan.aiScoringNextRetryAt;
    delete borrowerLoan.aiScoringMissingInputs;
    delete borrowerLoan.aiPredictedStatus;
    delete borrowerLoan.rejectionReason;
    const scoringStatus = publicLoan.aiScoringStatus ?? 'NOT_STARTED';
    const riskLevel =
      typeof publicLoan.aiRiskLevel === 'string'
        ? publicLoan.aiRiskLevel.toUpperCase()
        : null;
    const borrowerDescription =
      riskLevel === 'LOW'
        ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức thấp.'
        : riskLevel === 'MEDIUM'
          ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức trung bình.'
          : riskLevel === 'HIGH'
            ? 'Mức rủi ro tín dụng của khoản vay được đánh giá ở mức cao.'
            : scoringStatus === 'RUNNING' || scoringStatus === 'PROCESSING'
              ? 'Khoản vay đang được đánh giá tín dụng.'
              : scoringStatus === 'RETRY_REQUIRED' || scoringStatus === 'FAILED'
                ? 'Không thể đánh giá tự động cho khoản vay này.'
                : null;
    const firstRepaymentDate =
      (publicLoan.acceptedRepaymentPreview as any)?.installments?.[0]?.dueDate ??
      null;
    const fundingStartedAt = publicLoan.fundingStartedAt ?? publicLoan.approvedAt ?? null;
    let disbursedAt = publicLoan.disbursedAt ?? publicLoan.actualDisbursementDate ?? null;
    const fundingDay = fundingStartedAt ? new Date(fundingStartedAt).toISOString().slice(0, 10) : null;
    if (fundingDay && disbursedAt && new Date(disbursedAt).toISOString().slice(0, 10) < fundingDay) {
      const payout = await this.financialMovementModel?.findOne({
        loanId: String(publicLoan.id),
        type: 'BORROWER_DISBURSEMENT',
        status: 'COMPLETED',
        completedAt: { $gte: fundingStartedAt },
      }).select('completedAt -_id').lean().exec();
      disbursedAt = payout?.completedAt ?? null;
    }
    const journey = {
      submittedAt: publicLoan.submittedAt ?? publicLoan.createdAt ?? null,
      assessedAt: publicLoan.aiScoredAt ?? publicLoan.decisionEvaluatedAt ?? null,
      fundingStartedAt,
      fundedAt: publicLoan.fundedAt ?? fundedContract?.signedAt ?? null,
      disbursedAt,
      activatedAt:
        publicLoan.activatedAt ??
        publicLoan.actualDisbursementDate ??
        publicLoan.disbursedAt ??
        null,
      repaymentDate: firstRepaymentDate,
      settledAt: publicLoan.settledAt ?? null,
    };
    return {
      ...borrowerLoan,
      ...repaymentEvidence,
      defaultSnapshot,
      fundedContractId: fundedContract?.id ?? null,
      fundedContractStatus: fundedContract?.status ?? null,
      fundedContractSignedAt: fundedContract?.signedAt ?? null,
      loanProductName,
      journey,
      fundingContributors,
      aiAssessment: {
        status: scoringStatus,
        probabilityOfDefault: this.toReviewNumber(
          publicLoan.aiProbabilityOfDefault,
        ),
        riskLevel,
        score: this.toReviewNumber(publicLoan.aiRiskScore),
        borrowerDescription,
        assessedAt: publicLoan.aiScoredAt ?? null,
      },
    };
  }

  async getOfficialRepaymentSchedule(loanId: string, borrowerId: string) {
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (
      loan.status !== 'ACTIVE' &&
      loan.status !== 'OVERDUE' &&
      loan.status !== 'COMPLETED'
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
      if (!coreLoan?.repaymentSchedule?.periods?.length) {
        throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
      }
      const schedule = this.normalizeOfficialRepaymentSchedule(loan, coreLoan);
      if (!this.overdueServicing) return schedule;
      const overdue = await this.overdueServicing.project(loan, coreLoan);
      const byInstallment = new Map(
        overdue.installments.map((item) => [item.installmentNumber, item]),
      );
      const installments = schedule.installments.map((installment) => {
        const item = byInstallment.get(installment.installmentNumber);
        const providerManaged = item?.overdueChargeCollectionStatus === 'PROVIDER_MANAGED';
        // The overdue ledger is keyed by installmentNumber and is the
        // canonical identity for locally accrued charges. A provider can
        // expose a boundary charge on the following period; never copy that
        // provider component into a future installment unless the provider
        // explicitly manages the charge for that period.
        const canonicalPenalty = providerManaged
          ? installment.penaltyDue
          : Math.max(0, Number(item?.remainingOverdueCharges ?? 0));
        const baseTotal = installment.principalDue + installment.interestDue + installment.feesDue;
        const canonicalTotal = baseTotal + canonicalPenalty;
        const totalPaid = installment.principalPaid + installment.interestPaid + installment.feesPaid;
        const remainingTotal = Math.max(0, canonicalTotal - totalPaid);
        return {
          ...installment,
          obligation: overdueObligationSemantics({
            normalInterest: installment.interestRemaining,
            overduePrincipal: item?.overdueDays ? installment.principalRemaining : 0,
            unpaidDueInterest: item?.overdueDays ? installment.interestRemaining : 0,
            overdueChargeTotal: providerManaged ? Math.max(0, canonicalPenalty - installment.penaltyPaid) : canonicalPenalty,
            evidence: item,
          }),
          penaltyDue: canonicalPenalty,
          penaltyPaid: providerManaged ? installment.penaltyPaid : 0,
          penaltyRemaining: providerManaged
            ? Math.max(0, canonicalPenalty - installment.penaltyPaid)
            : canonicalPenalty,
          total: canonicalTotal,
          totalPaid,
          remainingTotal,
          status: remainingTotal === 0
            ? 'PAID'
            : installment.dueDate && new Date(installment.dueDate) < new Date()
              ? 'OVERDUE'
              : 'PENDING',
          overdueDays: item?.overdueDays ?? 0,
          overduePrincipalInterest: item?.overduePrincipalInterest ?? 0,
          lateInterestOnUnpaidInterest: item?.lateInterestOnUnpaidInterest ?? 0,
          remainingOverdueCharges: item?.remainingOverdueCharges ?? 0,
          unpostedOverdueCharges: item?.unpostedOverdueCharges ?? 0,
          overdueTier: item?.tier?.resultingStatus ?? null,
          overdueChargeCollectionStatus: item?.overdueChargeCollectionStatus ?? 'NONE',
        };
      });
      const totalPrincipal = installments.reduce((sum, item) => sum + item.principalDue, 0);
      const totalInterest = installments.reduce((sum, item) => sum + item.interestDue, 0);
      const totalFees = installments.reduce((sum, item) => sum + item.feesDue, 0);
      const totalPenalties = installments.reduce((sum, item) => sum + item.penaltyDue, 0);
      const totalRepayment = installments.reduce((sum, item) => sum + item.total, 0);
      const totalPaid = installments.reduce((sum, item) => sum + item.totalPaid, 0);
      const remainingPrincipal = installments.reduce((sum, item) => sum + item.principalRemaining, 0);
      const remainingInterest = installments.reduce((sum, item) => sum + item.interestRemaining, 0);
      const remainingFees = installments.reduce((sum, item) => sum + item.feesRemaining, 0);
      const remainingPenalties = installments.reduce((sum, item) => sum + item.penaltyRemaining, 0);
      const remainingTotal = installments.reduce((sum, item) => sum + item.remainingTotal, 0);
      const obligation = overdueObligationSemantics({
        normalInterest: remainingInterest,
        overduePrincipal: installments.reduce((sum, item) => sum + (item.obligation.overduePrincipal ?? 0), 0),
        unpaidDueInterest: installments.reduce((sum, item) => sum + item.obligation.unpaidDueInterest, 0),
        overdueChargeTotal: remainingPenalties,
        evidence: installments.every(item => item.obligation.overdueComponentStatus === 'CLASSIFIED') ? {
          overduePrincipalInterest: installments.reduce((sum, item) => sum + (item.obligation.overduePrincipalInterest ?? 0), 0),
          lateInterestOnUnpaidInterest: installments.reduce((sum, item) => sum + (item.obligation.lateInterestOnUnpaidInterest ?? 0), 0),
        } : undefined,
      });
      return {
        ...schedule,
        obligation,
        totalPrincipal,
        totalInterest,
        totalFees,
        totalPenalties,
        totalRepayment,
        totalPaid,
        paymentProgressPercent: totalRepayment > 0
          ? Math.min(100, Math.max(0, Math.round((totalPaid / totalRepayment) * 100)))
          : 0,
        remainingPrincipal,
        remainingInterest,
        remainingFees,
        remainingPenalties,
        remainingTotal,
        installments,
        nextInstallment: schedule.nextInstallment
          ? installments.find((item) => item.installmentNumber === schedule.nextInstallment?.installmentNumber) ?? null
          : null,
        repaymentStatus: overdue.repaymentStatus,
        overdueType: overdue.overdueType,
        overdueDays: overdue.overdueDays,
        actualOutstandingPrincipal: overdue.actualPrincipalOutstanding,
        overdueBreakdown: {
          obligation,
          overduePrincipalOutstanding: overdue.installments
            .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
            .reduce((total, item) => total + item.principalRemaining, 0),
          overdueInstallmentInterestOutstanding: overdue.installments
            .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
            .reduce((total, item) => total + item.interestRemaining, 0),
          overduePrincipalInterest: overdue.installments
            .reduce((total, item) => total + item.overduePrincipalInterest, 0),
          lateInterestOnUnpaidInterest: overdue.installments
            .reduce((total, item) => total + item.lateInterestOnUnpaidInterest, 0),
          penaltyBaseAmount: overdue.installments
            .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
            .reduce((total, item) => total + item.penaltyBaseAmount, 0),
          annualOverduePrincipalRate: overdue.installments
            .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
            .reduce((rate, item) => Math.max(rate, item.annualOverduePrincipalRate), 0),
          annualLateInterestRate: overdue.installments
            .filter((item) => item.overdueDays > 0 && item.remainingBase > 0)
            .reduce((rate, item) => Math.max(rate, item.annualLateInterestRate), 0),
          providerPenaltyOutstanding: overdue.installments
            .reduce((total, item) => total + item.providerPenaltyOutstanding, 0),
          projectedChargeAmount: overdue.remainingOverdueCharges,
          unpostedChargeAmount: overdue.unpostedOverdueCharges,
        },
        overduePolicy: {
          gracePeriodDays: overdue.config.gracePeriodDays,
          penaltyStartAfterDays: overdue.config.penaltyStartAfterDays,
          defaultAfterDays: overdue.config.defaultAfterDays,
          overduePrincipalRateMultiplier: overdue.config.overduePrincipalRateMultiplier,
          lateInterestAnnualRate: overdue.config.lateInterestAnnualRate,
          penaltyBase: overdue.config.penaltyBase,
          maxOverdueChargePercent: overdue.config.maxOverdueChargePercent,
          maxOverdueChargeAmount: overdue.config.maxOverdueChargeAmount,
          stopNormalInterestAtDefault: overdue.config.stopNormalInterestAtDefault,
          stopPenaltyAtDefault: overdue.config.stopPenaltyAtDefault,
        },
        overdueTier: overdue.overdueTier?.resultingStatus ?? null,
        remainingOverdueCharges: overdue.remainingOverdueCharges,
        unpostedOverdueCharges: overdue.unpostedOverdueCharges,
      };
    } catch (e) {
      if (e instanceof AppException) throw e;
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Cannot fetch official schedule from core banking',
      });
    }
  }

  /**
   * Fineract is the source of truth after disbursement. Normalize its raw
   * schedule once so every client sees the same due/paid/remaining values.
   */
  private normalizeOfficialRepaymentSchedule(loan: any, coreLoan: any) {
    const rawPeriods = (coreLoan.repaymentSchedule?.periods ?? [])
      .filter((period: any) => Number(period.period ?? period.installmentNumber) > 0)
      .sort((a: any, b: any) => Number(a.period ?? a.installmentNumber) - Number(b.period ?? b.installmentNumber));
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const money = (value: unknown): number => {
      const parsed = Number(value ?? 0);
      if (!Number.isFinite(parsed) || parsed < 0 || !Number.isSafeInteger(Math.round(parsed))) {
        throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
      }
      return Math.round(parsed);
    };
    const date = (value: unknown): string | null => {
      if (typeof value === 'string') {
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
      }
      if (!Array.isArray(value) || value.length < 3) return null;
      const [year, month, day] = value.map(Number);
      if (![year, month, day].every(Number.isInteger)) return null;
      const result = new Date(Date.UTC(year, month - 1, day));
      return Number.isNaN(result.getTime()) ? null : result.toISOString();
    };

    let totalPrincipal = 0;
    let totalInterest = 0;
    let totalFees = 0;
    let totalPenalties = 0;
    let totalRepayment = 0;
    let paidTotal = 0;
    let remainingPrincipal = 0;
    let remainingInterest = 0;
    let remainingFees = 0;
    let remainingPenalties = 0;
    let remainingTotal = 0;
    const installments = rawPeriods.map((period: any) => {
      const principalDue = money(period.principalDue ?? period.principal);
      const interestDue = money(period.interestDue ?? period.interest);
      const feesDue = money(period.feeChargesDue ?? period.fees);
      const penaltyDue = money(period.penaltyChargesDue ?? period.penalties);
      const principalPaid = Math.min(principalDue, money(period.principalPaid));
      const interestPaid = Math.min(interestDue, money(period.interestPaid));
      const feesPaid = Math.min(feesDue, money(period.feeChargesPaid));
      const penaltyPaid = Math.min(penaltyDue, money(period.penaltyChargesPaid));
      const componentTotal = principalDue + interestDue + feesDue + penaltyDue;
      const reportedTotal = money(period.totalDueForPeriod ?? period.total);
      // Prefer the provider's period total when it contains a charge that is
      // not represented by a component field, while never undercharging the
      // sum of the known obligations.
      const totalDue = Math.max(componentTotal, reportedTotal);
      const totalPaid = principalPaid + interestPaid + feesPaid + penaltyPaid;
      const periodRemaining = totalDue - totalPaid;
      const dueDate = date(period.dueDate);

      totalPrincipal += principalDue;
      totalInterest += interestDue;
      totalFees += feesDue;
      totalPenalties += penaltyDue;
      totalRepayment += totalDue;
      paidTotal += totalPaid;
      remainingPrincipal += principalDue - principalPaid;
      remainingInterest += interestDue - interestPaid;
      remainingFees += feesDue - feesPaid;
      remainingPenalties += penaltyDue - penaltyPaid;
      remainingTotal += periodRemaining;

      return {
        installmentNumber: Number(period.period ?? period.installmentNumber),
        dueDate,
        principal: principalDue,
        interest: interestDue,
        total: totalDue,
        principalDue,
        interestDue,
        feesDue,
        penaltyDue,
        principalPaid,
        interestPaid,
        feesPaid,
        penaltyPaid,
        principalRemaining: principalDue - principalPaid,
        interestRemaining: interestDue - interestPaid,
        feesRemaining: feesDue - feesPaid,
        penaltyRemaining: penaltyDue - penaltyPaid,
        totalPaid,
        remainingTotal: periodRemaining,
        status: periodRemaining === 0
          ? 'PAID'
          : dueDate && new Date(dueDate) < today
            ? 'OVERDUE'
            : 'PENDING',
      };
    });
    const isClosed =
      loan.status === 'COMPLETED' ||
      ['loanStatusType.closed.obligations.met', 'loanStatusType.closed'].includes(
        coreLoan.status?.code,
      );
    if (isClosed) {
      // Fineract may retain its original future schedule after foreclosure.
      // A closed account has no borrower-payable schedule balance.
      for (const installment of installments) {
        installment.totalPaid = installment.total;
        installment.principalRemaining = 0;
        installment.interestRemaining = 0;
        installment.feesRemaining = 0;
        installment.penaltyRemaining = 0;
        installment.remainingTotal = 0;
        installment.status = 'PAID';
      }
      remainingPrincipal = 0;
      remainingInterest = 0;
      remainingFees = 0;
      remainingPenalties = 0;
      remainingTotal = 0;
      paidTotal = totalRepayment;
    }
    const nextIndex = isClosed
      ? -1
      : installments.findIndex((item: any) => item.remainingTotal > 0);
    if (nextIndex >= 0) installments[nextIndex].status =
      installments[nextIndex].status === 'OVERDUE' ? 'OVERDUE' : 'DUE';

    const semanticInstallments = installments.map(item => ({ ...item, obligation: overdueObligationSemantics({
      normalInterest: item.interestRemaining,
      overduePrincipal: item.dueDate && new Date(item.dueDate) < today ? item.principalRemaining : 0,
      unpaidDueInterest: item.dueDate && new Date(item.dueDate) < today ? item.interestRemaining : 0,
      overdueChargeTotal: item.penaltyRemaining,
    }) }));
    const repaymentType = loan.repaymentType ??
      (installments.length === 1 ? 'BULLET' : 'INSTALLMENT');
    return {
      loanId: loan.id,
      repaymentType,
      currency: loan.currency ?? 'VND',
      principal: totalPrincipal,
      totalPrincipal,
      totalInterest,
      totalFees,
      totalPenalties,
      totalRepayment,
      totalPaid: paidTotal,
      paymentProgressPercent: totalRepayment > 0
        ? Math.min(100, Math.max(0, Math.round((paidTotal / totalRepayment) * 100)))
        : 0,
      remainingPrincipal,
      remainingInterest,
      remainingFees,
      remainingPenalties,
      remainingTotal,
      // The schedule's remainingPrincipal is a scheduled component sum. The
      // provider summary is the actual principal authority after repayments.
      scheduledRemainingPrincipal: remainingPrincipal,
      actualOutstandingPrincipal: safeMoney(
        coreLoan.summary?.principalOutstanding ?? remainingPrincipal,
      ),
      fineractOutstanding: {
        principal: safeMoney(coreLoan.summary?.principalOutstanding ?? remainingPrincipal),
        interest: coreLoan.summary?.interestOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.interestOutstanding),
        fees: coreLoan.summary?.feeChargesOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.feeChargesOutstanding),
        penalties: coreLoan.summary?.penaltyChargesOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.penaltyChargesOutstanding),
        total: coreLoan.summary?.totalOutstanding == null
          ? null
          : safeMoney(coreLoan.summary.totalOutstanding),
      },
      obligation: overdueObligationSemantics({ normalInterest: remainingInterest,
        overduePrincipal: semanticInstallments.reduce((sum, item) => sum + (item.obligation.overduePrincipal ?? 0), 0),
        unpaidDueInterest: semanticInstallments.reduce((sum, item) => sum + item.obligation.unpaidDueInterest, 0),
        overdueChargeTotal: remainingPenalties }),
      numberOfRepayments: installments.length,
      nextInstallment: nextIndex >= 0 ? semanticInstallments[nextIndex] : null,
      installments: semanticInstallments,
    };
  }

  async getRepaymentAmountForInstallment(
    loanId: string,
    borrowerId: string,
    installmentNumber: number,
  ) {
    await this.syncLoanServicing(loanId, { recalculateDebt: false });
    const schedule = await this.getOfficialRepaymentSchedule(loanId, borrowerId);
    const next = schedule.nextInstallment as any;
    if (!next) throw new AppException(ErrorCode.REPAYMENT_NOT_DUE);
    if (next.installmentNumber !== installmentNumber) {
      throw new AppException(ErrorCode.REPAYMENT_INSTALLMENT_INVALID);
    }
    if (!Number.isSafeInteger(next.remainingTotal) || next.remainingTotal <= 0) {
      throw new AppException(ErrorCode.REPAYMENT_NOT_DUE);
    }
    return { amount: next.remainingTotal, schedule, installment: next };
  }

  async getPayoffQuote(
    loanId: string,
    borrowerId: string,
    transactionDate?: string,
  ) {
    await this.syncLoanServicing(loanId, { recalculateDebt: false });
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.repaymentStatus === 'DEFAULTED' || loan.defaultedAt) {
      throw new AppException(ErrorCode.EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN);
    }
    if (!['ACTIVE', 'OVERDUE'].includes(loan.status)) {
      throw new AppException(ErrorCode.PAYOFF_NOT_AVAILABLE);
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }

    const now = new Date();
    const effectiveDate = transactionDate ?? this.formatFineractDate(now);
    let coreLoan: any;
    let template: any;
    let overdueEvidence: { overduePrincipalInterest: number; lateInterestOnUnpaidInterest: number } | undefined;
    try {
      coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
      if (!coreLoan) throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
      if (this.overdueServicing) {
        const overdue = await this.overdueServicing.project(loan, coreLoan, now);
        overdueEvidence = overdue.installments ? {
          overduePrincipalInterest: overdue.installments.reduce((sum, item) => sum + item.overduePrincipalInterest, 0),
          lateInterestOnUnpaidInterest: overdue.installments.reduce((sum, item) => sum + item.lateInterestOnUnpaidInterest, 0),
        } : undefined;
        if (overdue.unpostedOverdueCharges > 0) {
          throw new AppException(ErrorCode.PAYOFF_NOT_AVAILABLE, {
            message: 'Payoff is NOT READY: overdue obligation reconciliation is still pending in Fineract.',
          });
        }
      }
      template = await this.fineract.getLoanForeclosureTemplate(
        loan.fineractLoanId,
        { transactionDate: effectiveDate },
      );
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Không thể tính báo giá tất toán từ Core Banking',
      });
    }

    const money = (value: unknown): number => {
      const raw = value && typeof value === 'object' && 'amount' in value
        ? (value as { amount: unknown }).amount
        : value;
      const parsed = Number(raw ?? 0);
      if (!Number.isSafeInteger(parsed) || parsed < 0) {
        throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
      }
      return parsed;
    };
    const outstandingPrincipal = money(template?.principalPortion);
    const interestPortion = money(template?.interestPortion);
    const otherFees = money(template?.feeChargesPortion);
    const lateFees = money(template?.penaltyChargesPortion);
    const totalPayoffAmount = money(template?.amount);
    if (
      totalPayoffAmount <= 0 ||
      totalPayoffAmount !==
        outstandingPrincipal + interestPortion + otherFees + lateFees
    ) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message: 'Báo giá tất toán từ Core Banking không hợp lệ',
      });
    }

    const schedule = this.normalizeOfficialRepaymentSchedule(loan, coreLoan);
    const cutoff = this.parsePayoffDate(effectiveDate);
    if (!cutoff) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message: 'Payoff transaction date is invalid',
      });
    }
    cutoff.setUTCHours(23, 59, 59, 999);
    const overdueInterestFromSchedule = (schedule.installments as any[])
      .filter((period) => period.dueDate && new Date(period.dueDate) <= cutoff)
      .reduce(
        (total, period) =>
          total + Math.max(0, period.interestDue - period.interestPaid),
        0,
      );
    if (overdueInterestFromSchedule > interestPortion) {
      throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE, {
        message: 'Fineract foreclosure interest is less than unpaid interest due at the payoff cutoff',
      });
    }
    const overdueInterest = overdueInterestFromSchedule;
    const providerDate = (value: unknown): Date | null => {
      if (Array.isArray(value) && value.length >= 3) return new Date(Date.UTC(Number(value[0]), Number(value[1]) - 1, Number(value[2])));
      if (value instanceof Date) return value;
      if (typeof value === 'string') return this.parsePayoffDate(value.slice(0, 10)) ?? this.parsePayoffDate(value);
      return null;
    };
    const periods = coreLoan.repaymentSchedule?.periods ?? [];
    const fee = quoteEarlySettlementFee(outstandingPrincipal,
      providerDate(coreLoan.timeline?.actualDisbursementDate) ?? loan.actualDisbursementDate,
      providerDate(coreLoan.timeline?.expectedMaturityDate ?? coreLoan.timeline?.maturityDate) ??
        providerDate(periods[periods.length - 1]?.dueDate), cutoff, loan.earlySettlementPolicySnapshot);
    if (!Number.isSafeInteger(totalPayoffAmount + fee.earlySettlementFee)) throw new AppException(ErrorCode.REPAYMENT_SCHEDULE_UNAVAILABLE);
    return {
      ...fee,
      ...overdueChargeSemantics(lateFees, overdueEvidence),
      normalInterest: interestPortion,
      unpaidDueInterest: overdueInterest,
      borrowerId,
      cutoffAt: cutoff.toISOString(),
      dueUnpaidInterest: overdueInterest,
      accruedNotDueInterest: interestPortion - overdueInterest,
      totalInterest: interestPortion,
      penaltyFee: lateFees,
      credits: 0,
      providerPayoffAmount: totalPayoffAmount,
      totalPayoff: totalPayoffAmount + fee.earlySettlementFee,
      status: 'READY' as const,
      source: { interest: 'FINERACT_FORECLOSURE', dueInterest: 'FINERACT_REPAYMENT_SCHEDULE', scheduleDueInterest: overdueInterestFromSchedule },
      accruedInterest: interestPortion - overdueInterest,
      currency: loan.currency ?? 'VND',
      lateFees,
      loanId: loan.id,
      otherFees,
      outstandingPrincipal,
      overdueInterest,
      totalPayoffAmount: totalPayoffAmount + fee.earlySettlementFee,
      transactionDate: effectiveDate,
    };
  }

  private formatFineractDate(date: Date) {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
  }

  private parsePayoffDate(value: string): Date | null {
    const isoMatch = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(value);
    if (isoMatch) {
      const parsed = new Date(
        Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])),
      );
      return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    const match = /^\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*$/.exec(value);
    if (!match) return null;
    const month = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ].findIndex((item) => item.toLowerCase() === match[2].toLowerCase());
    if (month < 0) return null;
    const parsed = new Date(Date.UTC(Number(match[3]), month, Number(match[1])));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private buildDefaultDebtSnapshot(
    coreLoan: any,
    overdue: any,
    defaultedAt: Date,
    cutoffAt = defaultedAt,
  ): DefaultDebtSnapshot {
    const periods = (coreLoan.repaymentSchedule?.periods ?? []) as any[];
    const cutoffDay = Date.UTC(
      cutoffAt.getUTCFullYear(),
      cutoffAt.getUTCMonth(),
      cutoffAt.getUTCDate(),
    );
    const dueOnOrBeforeCutoff = (period: any) => {
      if (!Array.isArray(period.dueDate) || period.dueDate.length < 3) return true;
      const [year, month, day] = period.dueDate.map(Number);
      if (![year, month, day].every(Number.isInteger)) return false;
      return Date.UTC(year, month - 1, day) <= cutoffDay;
    };
    const principalOutstanding = safeMoney(coreLoan.summary?.principalOutstanding);
    const normalInterestOutstanding = periods.reduce(
      (total, period) => dueOnOrBeforeCutoff(period)
        ? total + Math.max(
          0,
          safeMoney(period.interestDue) - safeMoney(period.interestPaid),
        )
        : total,
      0,
    );
    const unpaidFees = periods.reduce(
      (total, period) => dueOnOrBeforeCutoff(period)
        ? total + Math.max(
          0,
          safeMoney(period.feeChargesDue) - safeMoney(period.feeChargesPaid),
        )
        : total,
      0,
    );
    const localOverdueInterest = (overdue.installments ?? []).reduce(
      (total: number, installment: any) => total + safeMoney(installment.lateInterestOnUnpaidInterest),
      0,
    );
    const providerPenalty = periods.reduce(
      (total, period) => dueOnOrBeforeCutoff(period)
        ? total + Math.max(
          0,
          safeMoney(period.penaltyChargesDue) - safeMoney(period.penaltyChargesPaid),
        )
        : total,
      0,
    );
    const projectedPenalty = safeMoney(overdue.remainingOverdueCharges);
    // Fineract's penalty charge is authoritative whenever it is present. The
    // local component is retained only as the reconciliation fallback.
    const overdueInterestOutstanding = providerPenalty > 0
      ? Math.min(localOverdueInterest, providerPenalty)
      : localOverdueInterest;
    const penaltyOutstanding = providerPenalty > 0
      ? Math.max(0, providerPenalty - overdueInterestOutstanding)
      : Math.max(0, projectedPenalty - overdueInterestOutstanding);
    const accumulatedPenaltyUntilDefault = overdueInterestOutstanding + penaltyOutstanding;
    const totalOutstanding =
      principalOutstanding +
      normalInterestOutstanding +
      accumulatedPenaltyUntilDefault +
      unpaidFees;
    return {
      defaultedAt,
      principalOutstanding,
      normalInterestOutstanding,
      overdueInterestOutstanding,
      penaltyOutstanding,
      unpaidFees,
      // Canonical names for the borrower/API contract. The legacy component
      // fields above remain persisted for compatibility with existing records.
      dpdAtDefault: Number(overdue.config?.defaultAfterDays ?? DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays),
      interestOutstanding: normalInterestOutstanding,
      accumulatedPenaltyUntilDefault,
      feeOutstanding: unpaidFees,
      totalOutstanding,
      totalDebtAtDefault: totalOutstanding,
      policyRevision: Number.isSafeInteger(overdue.config?.revision)
        ? overdue.config.revision
        : undefined,
    };
  }

  private async captureDefaultDebtSnapshot(
    loan: any,
    coreLoan: any,
    overdue: any,
    asOf: Date,
    cutoffAt = asOf,
  ) {
    if (loan.defaultedAt && loan.defaultDebtSnapshot) return;
    const snapshot = this.buildDefaultDebtSnapshot(coreLoan, overdue, asOf, cutoffAt);
    const model = this.loans as any;
    let captured: any = null;
    if (typeof model.findOneAndUpdate === 'function') {
      const query = model.findOneAndUpdate(
        {
          id: loan.id,
          $or: [
            { defaultedAt: null },
            { defaultedAt: { $exists: false } },
          ],
        },
        { $set: { defaultedAt: asOf, defaultDebtSnapshot: snapshot } },
        { returnDocument: 'after' },
      );
      captured = typeof query?.exec === 'function' ? await query.exec() : await query;
    }
    if (!captured && typeof model.findOne === 'function') {
      const query = model.findOne({ id: loan.id });
      const current = typeof query?.exec === 'function' ? await query.exec() : await query;
      if (current?.defaultedAt && current?.defaultDebtSnapshot) captured = current;
    }
    // Unit containers and old records may not return the updated document;
    // assigning the immutable fields locally keeps the current sync response
    // correct while the database predicate above remains the concurrency guard.
    if (captured) {
      loan.defaultedAt = captured.defaultedAt ?? asOf;
      loan.defaultDebtSnapshot = captured.defaultDebtSnapshot ?? snapshot;
    } else {
      loan.defaultedAt = loan.defaultedAt ?? asOf;
      loan.defaultDebtSnapshot = loan.defaultDebtSnapshot ?? snapshot;
    }
  }

  async syncLoanServicing(
    loanId: string,
    options: { recalculateDebt?: boolean } = {},
  ) {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan || !loan.fineractLoanId) return null;

    let coreLoan: any;
    try {
      coreLoan = await this.fineract.getLoan(loan.fineractLoanId);
    } catch {
      this.logger.error('Failed to sync loan servicing for [redacted]');
      return null;
    }

    if (!coreLoan || !coreLoan.summary) return loan;

    if (coreLoan.summary.principalOutstanding != null) {
      loan.outstandingPrincipal = toDecimal128(
        coreLoan.summary.principalOutstanding,
      );
    }

    if (['loanStatusType.closed.obligations.met', 'loanStatusType.closed'].includes(coreLoan.status?.code)) {
      loan.status = 'COMPLETED';
    } else if (coreLoan.status?.code === 'loanStatusType.overdue') {
      loan.status = 'OVERDUE';
    } else if (coreLoan.status?.code === 'loanStatusType.active') {
      loan.status = 'ACTIVE';
    }

    loan.servicingScheduleSyncedAt = new Date();
    loan.nextInstallmentDueAt = null;
    loan.servicingScheduleAvailable = false;
    const schedulePeriods = (
      coreLoan as { repaymentSchedule?: { periods?: unknown[] } }
    ).repaymentSchedule?.periods;
    if (Array.isArray(schedulePeriods) && schedulePeriods.length > 0) {
      try {
        const schedule = this.normalizeOfficialRepaymentSchedule(
          loan,
          coreLoan,
        ) as {
          nextInstallment: { dueDate: string | null } | null;
        };
        const nextDueDate = schedule.nextInstallment?.dueDate;
        if (!schedule.nextInstallment) {
          loan.servicingScheduleAvailable = true;
        } else if (nextDueDate) {
          const parsedDueDate = new Date(nextDueDate);
          if (Number.isFinite(parsedDueDate.getTime())) {
            loan.nextInstallmentDueAt = parsedDueDate;
            loan.servicingScheduleAvailable = true;
          }
        }
      } catch {
        // Schedule data is a monitoring projection; it must not block overdue reconciliation.
      }
    }

    if (this.overdueServicing && !loan.overduePolicySnapshot) {
      const config = await this.overdueServicing.configurationForLoan(loan);
      const snapshotAt = new Date();
      const snapshot = await this.loans.findOneAndUpdate(
        {
          id: loan.id,
          $or: [
            { overduePolicySnapshot: null },
            { overduePolicySnapshot: { $exists: false } },
          ],
        },
        {
          $set: {
            overduePolicySnapshot: config,
            penaltyRuleVersion: config.tierRuleVersion,
            legalPolicyVersion: config.legalPolicyVersion,
            creditPenaltyRuleVersion: config.tierRuleVersion,
            // Legacy loans begin new accrual at this one-time activation;
            // their DPD still reflects the original due date.
            overdueAccrualEffectiveAt: snapshotAt,
          },
        },
        { returnDocument: 'after' },
      ).exec();
      const persisted = snapshot ?? await this.loans.findOne({ id: loan.id }).exec();
      if (persisted?.overduePolicySnapshot) {
        loan.overduePolicySnapshot = persisted.overduePolicySnapshot;
        loan.penaltyRuleVersion = persisted.penaltyRuleVersion;
        loan.legalPolicyVersion = persisted.legalPolicyVersion;
        loan.creditPenaltyRuleVersion = persisted.creditPenaltyRuleVersion;
        loan.overdueAccrualEffectiveAt = persisted.overdueAccrualEffectiveAt;
      }
    } else if (this.overdueServicing && !loan.overdueAccrualEffectiveAt) {
      const effectiveAt = new Date();
      const persisted = await this.loans.findOneAndUpdate(
        { id: loan.id, overdueAccrualEffectiveAt: null },
        { $set: { overdueAccrualEffectiveAt: effectiveAt } },
        { returnDocument: 'after' },
      ).exec();
      const effectiveSnapshot =
        persisted ?? await this.loans.findOne({ id: loan.id }).exec();
      loan.overdueAccrualEffectiveAt =
        effectiveSnapshot?.overdueAccrualEffectiveAt ?? effectiveAt;
    }
    await loan.save();
    if (this.overdueServicing && coreLoan.repaymentSchedule?.periods?.length) {
      let defaultTransitionDate: Date | null = null;
      let defaultCutoffProjection: any = null;
      if (
        !loan.defaultDebtSnapshot &&
        typeof (this.overdueServicing as any).defaultTransitionDate === 'function'
      ) {
        defaultTransitionDate = await this.overdueServicing.defaultTransitionDate(
          loan,
          coreLoan,
        );
        if (defaultTransitionDate) {
          // Freeze all accruals through the last day before DEFAULTED. This
          // reconciliation deliberately happens before the live DPD 91+
          // projection can apply the post-default stop flags.
          const cutoffAt = new Date(defaultTransitionDate.getTime() - 86_400_000);
          defaultCutoffProjection = await this.overdueServicing.reconcile(
            loan,
            coreLoan,
            cutoffAt,
          );
        }
      }
      const overdue = await this.overdueServicing.reconcile(loan, coreLoan);
      loan.repaymentStatus = overdue.repaymentStatus;
      loan.overdueType = overdue.overdueType ?? null;
      loan.overdueDays = overdue.overdueDays;
      loan.overdueTierId = overdue.overdueTier?.id ?? null;
      if (
        overdue.repaymentStatus &&
        loan.status === 'ACTIVE'
      ) {
        loan.status = 'OVERDUE';
      }
      if (overdue.repaymentStatus === 'DEFAULTED') {
        const capturedAt = defaultTransitionDate ?? loan.defaultedAt ?? new Date();
        const cutoffAt = new Date(capturedAt.getTime() - 86_400_000);
        await this.captureDefaultDebtSnapshot(
          loan,
          coreLoan,
          defaultCutoffProjection ?? overdue,
          capturedAt,
          defaultCutoffProjection ? cutoffAt : capturedAt,
        );
      }
      await loan.save();
    }
    if (loan.status === 'ACTIVE') {
      await this.activateLoanInvestments(loan.id);
    }
    if (['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status)) {
      await this.borrowingCapacity?.releaseApplication(String(loan.id));
    }

    if (options.recalculateDebt !== false) {
      await this.recalculateBorrowerDebtGroup(loan.borrowerId);
    }

    return loan;
  }

  async syncOpenLoanServicing() {
    const cursor = this.loans
      .find({
        fineractLoanId: { $type: 'string' },
        status: { $in: ['ACTIVE', 'OVERDUE', 'COMPLETED'] },
      })
      .select('id borrowerId')
      .sort({ _id: 1 })
      .cursor();
    const borrowerIds = new Set<string>();
    let scanned = 0;
    let synced = 0;
    let failed = 0;
    for await (const candidate of cursor) {
      scanned += 1;
      try {
        const syncedLoan = await this.syncLoanServicing(String(candidate.id), {
          recalculateDebt: false,
        });
        if (syncedLoan) {
          synced += 1;
          borrowerIds.add(syncedLoan.borrowerId);
        }
      } catch {
        failed += 1;
        this.logger.warn('Servicing sync failed for [redacted]');
      }
    }
    for (const borrowerId of borrowerIds) {
      try {
        await this.recalculateBorrowerDebtGroup(borrowerId);
      } catch {
        failed += 1;
        this.logger.warn('Debt group sync failed for [redacted]');
      }
    }
    return { scanned, synced, failed, borrowers: borrowerIds.size };
  }

  private async activateLoanInvestments(loanId: string) {
    if (!this.investmentModel) return;
    await this.investmentModel
      .updateMany(
        { loanId, status: 'CONFIRMED' },
        { $set: { status: 'ACTIVE' } },
      )
      .exec();
  }

  async recalculateBorrowerDebtGroup(borrowerId: string) {
    const activeLoans = await this.loans
      .find({
        borrowerId,
        status: { $in: [...LOAN_SERVICING_STATUSES] },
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
        } catch {
          this.logger.error(
            'Failed to fetch core loan for debt group calc: [redacted]',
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
    clientIdempotencyKey: string,
    installmentNumber?: number,
    options: {
      mode?: 'INSTALLMENT' | 'FULL_PAYOFF';
      transactionDate?: string;
      quoteId?: string;
      settlement?: Record<string, any> | null;
      settlementInitiator?: 'BORROWER' | 'INVESTOR_REQUEST';
      beforeProviderSubmission?: () => Promise<void>;
    } = {},
  ) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new AppException(ErrorCode.INVALID_DECIMAL_VALUE, {
        message: 'VND repayment amount must be a positive integer',
      });
    }
    const loan = await this.loans.findOne({ id: loanId, borrowerId }).exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    const repaymentMode = options.mode ?? 'INSTALLMENT';
    const transactionDate = options.transactionDate ?? this.formatFineractDate(new Date());
    const idempotencyKey = this.scopedRepaymentIdempotencyKey(
      borrowerId,
      loan.id,
      amount,
      clientIdempotencyKey,
      repaymentMode,
    );
    let payment = (await this.payments
      .findOne({
        $or: [
          { clientIdempotencyKey },
          { externalReference: idempotencyKey },
          // Supports in-flight records created before scoped client keys.
          { externalReference: clientIdempotencyKey },
        ],
      })
      .exec()) as HydratedDocument<Payment> | null;
    if (payment) {
      this.assertRepaymentIdempotency(
        payment,
        borrowerId,
        loan.id,
        amount,
        installmentNumber,
        repaymentMode,
      );
    }
    if (!payment && !['ACTIVE', 'OVERDUE'].includes(loan.status)) {
      throw new AppException(ErrorCode.LOAN_NOT_ACTIVE);
    }
    if (!loan.fineractLoanId) {
      throw new AppException(ErrorCode.LOAN_NOT_PROVISIONED);
    }
    if (!payment && installmentNumber != null) {
      const scheduled = await this.getRepaymentAmountForInstallment(
        loan.id,
        borrowerId,
        installmentNumber,
      );
      if (scheduled.amount !== amount) {
        throw new AppException(ErrorCode.REPAYMENT_INSTALLMENT_INVALID);
      }
    }
    if (!payment && repaymentMode === 'FULL_PAYOFF') {
      const quote = await this.getPayoffQuote(
        loan.id,
        borrowerId,
        transactionDate,
      );
      const expectedAmount = options.settlementInitiator === 'INVESTOR_REQUEST'
        ? quote.providerPayoffAmount
        : quote.totalPayoffAmount;
      if (expectedAmount !== amount) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
      if (options.settlementInitiator === 'INVESTOR_REQUEST' &&
        (options.settlement?.settlementInitiator !== 'INVESTOR_REQUEST' ||
          options.settlement?.earlySettlementFee !== 0 ||
          options.settlement?.totalPayoffAmount !== quote.providerPayoffAmount)) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
      if (options.settlementInitiator !== 'INVESTOR_REQUEST' && quote.earlySettlementFee > 0 &&
        (!options.quoteId || options.settlement?.earlySettlementFee !== quote.earlySettlementFee)) {
        throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      }
    }
    if (payment) {
      if (repaymentMode === 'FULL_PAYOFF' && payment.repaymentRefunded) throw new AppException(ErrorCode.PAYOFF_QUOTE_STALE);
      if (payment.status === 'COMPLETED') {
        await this.recoverRepaymentBreakdown(payment, loan.fineractLoanId);
        return payment;
      }
    } else {
      try {
        payment = (await this.payments.create({
          allocationStatus: null,
          payoffQuoteId: options.quoteId ?? null,
          payoffSnapshot: options.settlement ?? null,
          earlySettlementFeeAmount: toDecimal128(options.settlement?.earlySettlementFee ?? 0, 0),
          amount: toDecimal128(amount),
          clientIdempotencyKey,
          externalReference: idempotencyKey,
          idempotencyKey,
          userId: borrowerId,
          loanId: loan.id,
          installmentNumber: installmentNumber ?? null,
          repaymentMode,
          payoffTransactionDate:
            repaymentMode === 'FULL_PAYOFF' ? transactionDate : null,
          type: 'REPAYMENT',
          status: 'PROCESSING',
        })) as HydratedDocument<Payment>;
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 11000) throw error;
        payment = (await this.payments
          .findOne({
            $or: [
              { clientIdempotencyKey },
              { externalReference: idempotencyKey },
            ],
          })
          .exec()) as HydratedDocument<Payment> | null;
        if (!payment) throw error;
        this.assertRepaymentIdempotency(
          payment,
          borrowerId,
          loan.id,
          amount,
          installmentNumber,
          repaymentMode,
        );
      }
    }

    const providerAmount = amount - Number(payment.earlySettlementFeeAmount?.toString() ?? 0);

    if (payment.status !== 'PROCESSING') {
      payment.status = 'PROCESSING';
      await payment.save();
    }

    if (!this.banking || !this.financialMovements) {
      throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR);
    }

    const source = repaymentMode === 'FULL_PAYOFF' && payment.sourceSavingsAccountId
      ? await this.fineract.getSavingsAccount(payment.sourceSavingsAccountId)
          .then((account) => account ? { ...account, currency: account.currencyCode } : null)
      : await this.banking.getDefaultBankAccount(borrowerId);
    if (!source) {
      payment.status = 'FAILED';
      payment.allocationStatus = 'FAILED';
      await payment.save();
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_FOUND);
    }
    const settlementAccountId = this.fineract.getSettlementSavingsAccountId();
    const repaymentMovementKey = `borrower-repayment:${loan.id}:${idempotencyKey}`;
    const repaymentMovement = await this.financialMovements.createPending({
      amount,
      currency: loan.currency ?? source.currency ?? 'VND',
      fromSavingsAccountId: source.id,
      fromUserId: borrowerId,
      idempotencyKey: repaymentMovementKey,
      loanId: loan.id,
      toSavingsAccountId: settlementAccountId,
      toUserId: null,
      type: 'BORROWER_REPAYMENT',
    });
    payment.financialMovementId = repaymentMovement.id;
    payment.sourceSavingsAccountId = source.id;
    payment.sourceSettlementAccountId = settlementAccountId;
    payment.idempotencyKey = idempotencyKey;
    await payment.save();

    try {
      const transfer = await this.financialMovements.execute(
        repaymentMovementKey,
      );
      if (!transfer.completed) {
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
    } catch (error: unknown) {
      if (
        error instanceof AppException &&
        error.code === ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION
      ) {
        throw error;
      }
      payment.status = 'FAILED';
      payment.allocationStatus = 'FAILED';
      await payment.save();
      throw error;
    }

    // Investor-requested settlement fee movements must be durable before the
    // provider foreclosure starts. If one of those movements is ambiguous,
    // leave the borrower repayment in reconciliation; never foreclose first.
    if (options.beforeProviderSubmission) {
      try {
        await options.beforeProviderSubmission();
      } catch {
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
    }

    let repaymentResult: any = null;
    try {
      const dateStr =
        payment.payoffTransactionDate ?? transactionDate;

      const existingCoreTransaction = await this.findRepaymentTransaction(
        loan.fineractLoanId,
        idempotencyKey,
      );
      repaymentResult = existingCoreTransaction.transaction ?? payment.providerSettlementEvidence;
      if (!repaymentResult) {
        if (repaymentMode === 'FULL_PAYOFF' && payment.providerSubmissionStartedAt) {
          throw new AppException(ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION);
        }
        if (repaymentMode === 'FULL_PAYOFF') {
          payment.providerSubmissionStartedAt = new Date();
          await payment.save();
        }
        repaymentResult =
          repaymentMode === 'FULL_PAYOFF'
            ? await this.fineract.forecloseLoan(loan.fineractLoanId, {
                transactionDate: dateStr,
                externalId: idempotencyKey,
              })
            : await this.fineract.repayLoan(loan.fineractLoanId, {
                transactionDate: dateStr,
                transactionAmount: amount,
                externalId: idempotencyKey,
              });
      }

      if (repaymentMode === 'FULL_PAYOFF') {
        payment.providerSettlementEvidence = repaymentResult;
        await payment.save();
      }
      const resolved = await this.resolveRepaymentTransaction(
        loan.fineractLoanId,
        idempotencyKey,
        repaymentResult,
      );
      const breakdown = this.extractRepaymentBreakdown(resolved.transaction);
      if (
        !breakdown ||
        (repaymentMode === 'FULL_PAYOFF' && breakdown.amount !== providerAmount)
      ) {
        payment.status = 'COMPLETED';
        payment.completedAt = payment.completedAt ?? new Date();
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        payment.fineractRepaymentTransactionId = this.transactionId(
          resolved.transaction,
        );
        await payment.save();
        await this.syncLoanServicing(loan.id);
        return payment;
      }

      payment.status = 'COMPLETED';
      payment.completedAt = payment.completedAt ?? new Date();
      payment.allocationStatus = 'PENDING';
      payment.fineractRepaymentTransactionId = breakdown.transactionId;
      payment.principalAmount = toDecimal128(breakdown.principal, 0);
      payment.interestAmount = toDecimal128(breakdown.interest, 0);
      payment.feeAmount = toDecimal128(breakdown.fee, 0);
      payment.penaltyAmount = toDecimal128(breakdown.penalty, 0);
      await payment.save();

      if (repaymentMode === 'FULL_PAYOFF') {
        // The successful Fineract foreclosure response is the durable evidence
        // that every remaining obligation was closed. Keep Mongo aligned even
        // if the subsequent read-after-write sync is temporarily unavailable.
        await this.loans
          .updateOne(
            { id: loan.id, status: { $in: ['ACTIVE', 'OVERDUE'] } },
            { $set: { status: 'COMPLETED', outstandingPrincipal: toDecimal128(0) } },
          )
          .exec();
      }

      await this.syncLoanServicing(loan.id);

      return payment;
    } catch {
      this.logger.error('Repayment failed for [redacted]');
      const reconciled = await this.findRepaymentTransaction(
        loan.fineractLoanId,
        idempotencyKey,
      );
      if (reconciled.transaction) {
        const breakdown = this.extractRepaymentBreakdown(reconciled.transaction);
        if (
          breakdown &&
          (repaymentMode !== 'FULL_PAYOFF' || breakdown.amount === providerAmount)
        ) {
          payment.status = 'COMPLETED';
          payment.completedAt = payment.completedAt ?? new Date();
          payment.allocationStatus = 'PENDING';
          payment.fineractRepaymentTransactionId = breakdown.transactionId;
          payment.principalAmount = toDecimal128(breakdown.principal);
          payment.interestAmount = toDecimal128(breakdown.interest);
          payment.feeAmount = toDecimal128(breakdown.fee);
          payment.penaltyAmount = toDecimal128(breakdown.penalty);
          await payment.save();
          if (repaymentMode === 'FULL_PAYOFF') {
            await this.loans
              .updateOne(
                { id: loan.id, status: { $in: ['ACTIVE', 'OVERDUE'] } },
                { $set: { status: 'COMPLETED', outstandingPrincipal: toDecimal128(0) } },
              )
              .exec();
          }
          await this.syncLoanServicing(loan.id);
          return payment;
        }
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      if (!reconciled.available) {
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }

      if (repaymentMode === 'FULL_PAYOFF' && payment.providerSubmissionStartedAt) {
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION);
      }
      const compensated = await this.compensateBorrowerRepayment(
        loan.id,
        borrowerId,
        source.id,
        settlementAccountId,
        amount,
        idempotencyKey,
        loan.currency ?? source.currency ?? 'VND',
      );
      if (!compensated) {
        payment.status = 'PROCESSING';
        payment.allocationStatus = 'RECONCILIATION_REQUIRED';
        await payment.save();
        throw new AppException(
          ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
        );
      }
      payment.status = 'FAILED';
      if (repaymentMode === 'FULL_PAYOFF') payment.repaymentRefunded = true;
      payment.allocationStatus = 'FAILED';
      await payment.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Repayment transaction failed in core banking',
      });
    }
  }

  private scopedRepaymentIdempotencyKey(
    borrowerId: string,
    loanId: string,
    amount: number,
    clientIdempotencyKey: string,
    repaymentMode: 'INSTALLMENT' | 'FULL_PAYOFF' = 'INSTALLMENT',
  ): string {
    return `repay:${crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          amount,
          borrowerId,
          clientIdempotencyKey,
          loanId,
          type: repaymentMode === 'FULL_PAYOFF' ? 'FORECLOSURE' : 'REPAYMENT',
        }),
      )
      .digest('hex')}`;
  }

  private assertRepaymentIdempotency(
    payment: Payment,
    borrowerId: string,
    loanId: string,
    amount: number,
    installmentNumber?: number,
    repaymentMode: 'INSTALLMENT' | 'FULL_PAYOFF' = 'INSTALLMENT',
  ) {
    const paymentAmount = decimalToSafeNumber(payment.amount);
    if (
      payment.userId !== borrowerId ||
      payment.loanId !== loanId ||
      payment.type !== 'REPAYMENT' ||
      paymentAmount !== amount ||
      (payment.repaymentMode ?? 'INSTALLMENT') !== repaymentMode ||
      (installmentNumber != null &&
        payment.installmentNumber != null &&
        payment.installmentNumber !== installmentNumber)
    ) {
      throw new AppException(ErrorCode.IDEMPOTENCY_CONFLICT);
    }
  }

  private transactionId(transaction: any): string | null {
    const value =
      transaction?.id ??
      transaction?.transactionId ??
      transaction?.resourceId ??
      transaction?.changes?.transactionId ??
      transaction?.changes?.resourceId;
    return value === null || value === undefined ? null : String(value);
  }

  private async findRepaymentTransaction(
    loanId: string,
    externalId: string,
  ): Promise<{ available: boolean; transaction: FineractLoanTransaction | null }> {
    try {
      const transactions = await this.fineract.listLoanTransactions(loanId);
      const transaction = transactions
        .slice()
        .reverse()
        .find(
          (item) =>
            item.externalId === externalId ||
            this.transactionId(item) === externalId,
        );
      return { available: true, transaction: transaction ?? null };
    } catch {
      return { available: false, transaction: null };
    }
  }

  private async resolveRepaymentTransaction(
    loanId: string,
    externalId: string,
    repaymentResult: any,
  ): Promise<{ available: boolean; transaction: any }> {
    const listed = await this.findRepaymentTransaction(loanId, externalId);
    if (listed.transaction) return listed;
    return { available: listed.available, transaction: repaymentResult };
  }

  private integerTransactionField(
    transaction: any,
    fields: string[],
  ): number | null {
    const sources = [transaction, transaction?.changes].filter(Boolean);
    for (const source of sources) {
      for (const field of fields) {
        const value = Number(source[field]);
        if (Number.isSafeInteger(value) && value >= 0) return value;
      }
    }
    return null;
  }

  private extractRepaymentBreakdown(transaction: any) {
    if (!transaction) return null;
    const principal = this.integerTransactionField(transaction, [
      'principalPortion',
      'principalPaid',
      'principalAmount',
    ]);
    let interest = this.integerTransactionField(transaction, [
      'interestPortion',
      'interestPaid',
      'interestAmount',
    ]);
    if (principal === null) return null;
    const fee =
      this.integerTransactionField(transaction, [
        'feeChargesPortion',
        'feeChargesPaid',
        'feeAmount',
      ]) ?? 0;
    const penalty =
      this.integerTransactionField(transaction, [
        'penaltyChargesPortion',
        'penaltyChargesPaid',
        'penaltyAmount',
      ]) ?? 0;
    const amount =
      this.integerTransactionField(transaction, [
        'amount',
        'transactionAmount',
      ]) ??
      Number(transaction?.changes?.transactionAmount);
    // Fineract omits a zero interestPortion on principal-only repayments.
    // Infer zero only when the explicit amount reconciles with every other portion.
    if (interest === null && amount === principal + fee + penalty) interest = 0;
    if (
      !Number.isSafeInteger(amount) ||
      interest === null ||
      amount !== principal + interest + fee + penalty
    ) {
      return null;
    }
    return {
      amount,
      fee,
      interest,
      penalty,
      principal,
      transactionId: this.transactionId(transaction),
    };
  }

  private async recoverRepaymentBreakdown(
    payment: Payment,
    fineractLoanId: string,
  ) {
    if (
      payment.principalAmount !== null &&
      payment.interestAmount !== null &&
      payment.fineractRepaymentTransactionId
    ) {
      return payment;
    }
    const externalId = payment.idempotencyKey ?? payment.externalReference;
    if (!externalId) return payment;
    const resolved = await this.resolveRepaymentTransaction(
      fineractLoanId,
      externalId,
      null,
    );
    const breakdown = this.extractRepaymentBreakdown(resolved.transaction);
    if (!breakdown || (payment.repaymentMode === 'FULL_PAYOFF' && breakdown.amount !==
      decimalToSafeNumber(payment.amount) - decimalToSafeNumber(payment.earlySettlementFeeAmount ?? 0))) {
      payment.allocationStatus = 'RECONCILIATION_REQUIRED';
      await this.payments
        .updateOne(
          { id: payment.id },
          { $set: { allocationStatus: payment.allocationStatus } },
        )
        .exec();
      return payment;
    }
    payment.fineractRepaymentTransactionId = breakdown.transactionId;
    payment.principalAmount = toDecimal128(breakdown.principal, 0);
    payment.interestAmount = toDecimal128(breakdown.interest, 0);
    payment.feeAmount = toDecimal128(breakdown.fee, 0);
    payment.penaltyAmount = toDecimal128(breakdown.penalty, 0);
    payment.allocationStatus = 'PENDING';
    await this.payments
      .updateOne(
        { id: payment.id },
        {
          $set: {
            allocationStatus: payment.allocationStatus,
            fineractRepaymentTransactionId:
              payment.fineractRepaymentTransactionId,
            principalAmount: payment.principalAmount,
            interestAmount: payment.interestAmount,
            feeAmount: payment.feeAmount,
            penaltyAmount: payment.penaltyAmount,
          },
        },
      )
      .exec();
    return payment;
  }

  private async compensateBorrowerRepayment(
    loanId: string,
    borrowerId: string,
    borrowerSavingsAccountId: string,
    settlementAccountId: string,
    amount: number,
    idempotencyKey: string,
    currency: string,
  ): Promise<boolean> {
    if (!this.financialMovements) return false;
    const movementKey = `borrower-repayment-refund:${loanId}:${idempotencyKey}`;
    await this.financialMovements.createPending({
      amount,
      currency,
      fromSavingsAccountId: settlementAccountId,
      fromUserId: null,
      idempotencyKey: movementKey,
      loanId,
      toSavingsAccountId: borrowerSavingsAccountId,
      toUserId: borrowerId,
      type: 'BORROWER_REPAYMENT',
    });
    const transfer = await this.financialMovements.execute(movementKey);
    return transfer.completed;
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

  private readonly reviewListStatuses = STAFF_LOAN_REVIEW_STATUSES;

  private needsHumanReviewFilter(): Record<string, unknown> {
    return {
      $and: [
        SUBMITTED_APPLICATION_FILTER,
        { applicationSignatureStatus: 'SIGNED' },
        {
          $or: [
            { requiresHumanDecision: true },
            { requiresHumanDecision: { $exists: false } },
          ],
        },
        {
          $or: [
            { decisionOutcome: 'PENDING' },
            { decisionOutcome: null },
            { decisionOutcome: { $exists: false } },
          ],
        },
      ],
    };
  }

  private toReviewNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private reviewRating(score: number | null, bands: readonly P2pCreditBand[]): string | null {
    if (score === null) return null;
    return (
      bands.find(
        (band) => score >= band.minimumScore && score <= band.maximumScore,
      )?.rating ?? null
    );
  }

  private async mapReviewItems(
    loans: any[],
    productNames = new Map<string, string | null>(),
    activeBands?: readonly P2pCreditBand[],
  ): Promise<StaffLoanReviewListItem[]> {
    const bands = activeBands ?? await this.creditScore.getActiveBands();
    const borrowerIds = [
      ...new Set(loans.map((loan) => loan.borrowerId).filter(Boolean)),
    ];
    const [users, profiles] = await Promise.all([
      borrowerIds.length
        ? this.users
            .find({ id: { $in: borrowerIds } })
            .select('id fullName status ekycStatus')
            .lean()
            .exec()
        : Promise.resolve([]),
      borrowerIds.length
        ? this.borrowerProfiles
            .find({ userId: { $in: borrowerIds } })
            .select('userId creditScore debtGroup')
            .lean()
            .exec()
        : Promise.resolve([]),
    ]);
    const userById = new Map(users.map((user: any) => [user.id, user]));
    const profileByUserId = new Map(
      profiles.map((profile: any) => [profile.userId, profile]),
    );

    return loans.map((loan) => {
      const user = userById.get(loan.borrowerId);
      const profile = profileByUserId.get(loan.borrowerId);
      const creditScore = this.toReviewNumber(profile?.creditScore);
      const hasAiResult = loan.aiScoringStatus === 'COMPLETED';
      return {
        id: String(loan.id),
        referenceCode: loan.referenceCode ?? null,
        cancellationReason: loan.cancellationReason ?? null,
        borrower: {
          id: String(loan.borrowerId),
          fullName: user?.fullName ?? '—',
          status: user?.status ?? null,
          ekycStatus: user?.ekycStatus ?? null,
          creditScore,
          creditRating: this.reviewRating(creditScore, bands),
          debtGroup: profile?.debtGroup ?? null,
        },
        amount: this.toReviewNumber(loan.amount) ?? 0,
        currency: loan.currency ?? null,
        termMonths: Number(loan.termMonths ?? 0),
        purpose: loan.purpose ?? '',
        loanProductId: Number(loan.loanProductId),
        repaymentType:
          loan.repaymentType ??
          (Number(loan.expectedNumberOfRepayments) === 1
            ? 'BULLET'
            : 'INSTALLMENT'),
        product: {
          id: Number(loan.loanProductId),
          name: productNames.get(String(loan.loanProductId)) ?? null,
        },
        status: loan.status,
        applicationStep: loan.applicationStep ?? null,
        fundingStartedAt: loan.fundingStartedAt ?? null,
        rescheduleCount: loan.rescheduleCount ?? 0,
        applicationSignatureStatus: loan.applicationSignatureStatus ?? 'PENDING',
        aiScoringStatus: loan.aiScoringStatus ?? null,
        aiRiskScore: hasAiResult ? this.toReviewNumber(loan.aiRiskScore) : null,
        aiProbabilityOfDefault: hasAiResult
          ? this.toReviewNumber(loan.aiProbabilityOfDefault)
          : null,
        aiRiskLevel: hasAiResult ? loan.aiRiskLevel ?? null : null,
        aiRecommendation: hasAiResult ? loan.aiRecommendation ?? null : null,
        createdAt: loan.createdAt ?? null,
        submittedAt: loan.submittedAt ?? loan.createdAt ?? null,
        reviewReady:
          loan.applicationSignatureStatus === 'SIGNED' &&
          isLoanReviewReady(loan) &&
          loan.requiresHumanDecision !== false,
        reviewedAt: loan.approvedAt ?? loan.rejectedAt ?? null,
        decisionMode: loan.decisionMode ?? null,
        decisionOutcome: loan.decisionOutcome ?? null,
        decisionSource: loan.decisionSource ?? null,
        decisionReasons: Array.isArray(loan.decisionReasons)
          ? loan.decisionReasons
          : [],
        // Legacy review records do not have this field. Treat them as
        // human-review candidates until a policy decision explicitly sets it
        // to false; otherwise the detail screen would disable the only valid
        // staff action for those records.
        requiresHumanDecision: loan.requiresHumanDecision !== false,
        disbursement: this.disbursementSummary(loan),
      };
    });
  }

  async getReviewableLoans(query?: StaffLoanReviewQueryDto) {
    // Keep the service's old direct-call shape for internal callers while the
    // staff controller always supplies the paginated query DTO.
    if (!query) {
      return this.loans
        .find({
          ...LOAN_REVIEW_FILTER,
          $or: [
            { requiresHumanDecision: true },
            { requiresHumanDecision: { $exists: false } },
          ],
        })
        .select(
          'borrowerId amount termMonths purpose loanProductId status applicationStep fundingStartedAt rescheduleCount aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation createdAt disbursementDecisionMode disbursementApprovalStatus disbursementStatus disbursementThresholdSnapshot disbursementPolicyVersion disbursementApprovedBy disbursementApprovedAt disbursementAutoApprovedAt disbursementDecisionEvaluatedAt disbursementStartedAt disbursedAt disbursementFailureCode disbursementLastAttemptAt fineractLoanId fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus fundedOrchestrationFailureCode',
        )
        .lean()
        .exec();
    }
    const bands = await this.creditScore.getActiveBands();
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const reviewScope = query.reviewScope ?? 'NEEDS_REVIEW';
    const needsHumanReviewFilter = this.needsHumanReviewFilter();
    const needsHumanReviewConditions = Array.isArray(
      needsHumanReviewFilter.$and,
    )
      ? (needsHumanReviewFilter.$and as unknown[])
      : [];
    const filter: Record<string, any> = query.status ? { status: query.status } : {};
    if (reviewScope === 'NEEDS_REVIEW') {
      filter.$and = [...needsHumanReviewConditions];
    } else if (reviewScope !== 'ALL') {
      filter.decisionMode = reviewScope;
    }
    if (query.aiRiskLevel) {
      filter.aiRiskLevel = query.aiRiskLevel;
      filter.aiScoringStatus = 'COMPLETED';
    }
    if (query.repaymentStatus) filter.repaymentStatus = query.repaymentStatus;
    const analyticsConditions: Record<string, unknown>[] = [];
    if (query.statusGroup) {
      analyticsConditions.push({
        status: { $in: [...LOAN_STATUS_GROUPS[query.statusGroup]] },
      });
    }
    if (query.lifecycle === 'APPLICATION') {
      analyticsConditions.push({
        $or: [
          { status: 'APPLICATION' },
          { status: { $in: ['FUNDING', 'STOPPED'] }, fundingStartedAt: null },
        ],
      });
    } else if (query.lifecycle === 'PORTFOLIO') {
      analyticsConditions.push({
        $or: [
          { status: { $in: ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'] } },
          { status: { $in: ['FUNDING', 'STOPPED'] }, fundingStartedAt: { $ne: null } },
        ],
      });
    }
    if (query.reviewReadyOnly === 'true')
      analyticsConditions.push({
        ...SUBMITTED_APPLICATION_FILTER,
        applicationSignatureStatus: 'SIGNED',
      });
    if (query.overdueOnly === 'true')
      analyticsConditions.push({
        status: { $in: ['ACTIVE', 'OVERDUE'] },
        overdueDays: { $gt: 0 },
      });
    if (query.servicingOverdueOnly === 'true')
      analyticsConditions.push({
        status: { $in: [...LOAN_SERVICING_STATUSES] },
        servicingScheduleAvailable: true,
        servicingScheduleSyncedAt: {
          $gte: servicingSnapshotFreshnessCutoff(),
        },
        $or: [{ overdueDays: { $gt: 0 } }, { status: 'OVERDUE' }],
      });
    if (query.upcomingDueOnly === 'true') {
      const dueWindow = upcomingDueWindow();
      analyticsConditions.push({
        status: { $in: [...LOAN_DUE_SERVICING_STATUSES] },
        servicingScheduleAvailable: true,
        servicingScheduleSyncedAt: {
          $gte: servicingSnapshotFreshnessCutoff(),
        },
        nextInstallmentDueAt: {
          $gte: dueWindow.start,
          $lt: dueWindow.endExclusive,
        },
        $or: [{ overdueDays: { $lte: 0 } }, { overdueDays: null }],
      });
    }
    if (query.fundingDeadlineDays === '3')
      analyticsConditions.push({
        status: 'FUNDING',
        fundingExpiresAt: {
          $ne: null,
          $lte: new Date(Date.now() + 3 * 86400000),
        },
      });
    if (analyticsConditions.length)
      filter.$and = [
        ...((filter.$and as unknown[] | undefined) ?? []),
        ...analyticsConditions,
      ];
    if (query.loanProductId) filter.loanProductId = query.loanProductId;
    if (query.fromDate || query.toDate) {
      const submittedAt: Record<string, Date> = {};
      if (query.fromDate) submittedAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const exclusiveEnd = new Date(query.toDate);
        exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
        submittedAt.$lt = exclusiveEnd;
      }
      filter.submittedAt = submittedAt;
    }
    if (query.search?.trim()) {
      const escaped = query.search
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchingUsers = await this.users
        .find({ fullName: { $regex: escaped, $options: 'i' } })
        .select('id')
        .lean()
        .exec();
      filter.$and = [
        ...(Array.isArray(filter.$and) ? filter.$and : []),
        {
          $or: [
            { id: { $regex: escaped, $options: 'i' } },
            { referenceCode: { $regex: escaped, $options: 'i' } },
            { borrowerId: { $in: matchingUsers.map((user: any) => user.id) } },
          ],
        },
      ];
    }
    if (query.creditRating) {
      const band = bands.find(
        (item) => item.rating === query.creditRating,
      );
      if (!band) filter.borrowerId = { $in: [] };
      if (band) {
        const matchingProfiles = await this.borrowerProfiles
          .find({
            creditScore: { $gte: band.minimumScore, $lte: band.maximumScore },
          })
          .select('userId')
          .lean()
          .exec();
        filter.borrowerId = {
          $in: matchingProfiles.map((profile: any) => profile.userId),
        };
      }
    }
    const sortField = query.sortBy ?? 'submittedAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const reviewQuery: any = this.loans
      .find(filter)
        .select(
          'id referenceCode cancellationReason borrowerId amount currency fundedAmount receivingAccountId applicationSignatureStatus signedApplicationContractHash termMonths purpose loanProductId status applicationStep fundingStartedAt rescheduleCount aiScoringStatus aiScoringFailureCode aiScoringFailureCategory aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation submittedAt createdAt approvedAt rejectedAt decisionMode decisionOutcome decisionSource decisionReasons decisionPolicyVersion decisionPolicySnapshot decisionEvaluatedAt decisionDecidedAt requiresHumanDecision disbursementDecisionMode disbursementApprovalStatus disbursementStatus disbursementThresholdSnapshot disbursementPolicyVersion disbursementApprovedBy disbursementApprovedAt disbursementAutoApprovedAt disbursementDecisionEvaluatedAt disbursementStartedAt disbursedAt disbursementFailureCode disbursementLastAttemptAt fineractLoanId fineractProvisioningStatus fineractDisbursementStatus fineractPayoutStatus fundedOrchestrationFailureCode',
        );
    if (typeof reviewQuery.sort === 'function')
      reviewQuery.sort({ [sortField]: sortDirection, _id: -1 });
    if (typeof reviewQuery.skip === 'function')
      reviewQuery.skip((page - 1) * limit);
    if (typeof reviewQuery.limit === 'function') reviewQuery.limit(limit);
    if (typeof reviewQuery.lean === 'function') reviewQuery.lean();
    const reviewExecution =
      typeof reviewQuery.exec === 'function' ? reviewQuery.exec() : reviewQuery;
    const countQuery: any = this.loans.countDocuments(filter);
    const countExecution =
      typeof countQuery?.exec === 'function' ? countQuery.exec() : countQuery;
    const [total, loans, products] = await Promise.all([
      countExecution,
      reviewExecution,
      Promise.resolve()
        .then(() => this.fineract.listLoanProducts()),
    ]);
    const productNames = new Map(
      products.map((product) => [String(product.id), product.name ?? null]),
    );
    let items = await this.mapReviewItems(loans, productNames, bands);
    items = await Promise.all(
      items.map(async (item, index) => {
        const loan = loans[index];
        const needsGuardEvaluation = Boolean(
          loan?.status === 'FUNDED' &&
            (loan.disbursementDecisionMode === 'MANUAL' ||
              loan.disbursementDecisionMode == null) &&
            (loan.disbursementApprovalStatus === 'PENDING' ||
              loan.disbursementApprovalStatus == null),
        );
        if (!needsGuardEvaluation) return item;

        const guards = await this.disbursementGuards(loan).catch(() => null);
        return {
          ...item,
          disbursement: this.disbursementSummary(loan, guards),
        };
      }),
    );
    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      productOptions: products
        .filter((product) => product.id != null)
        .map((product) => ({
          id: Number(product.id),
          name: product.name ?? `#${product.id}`,
        })),
    };
  }

  async getLoanReviewSummary() {
    const statuses = this.reviewListStatuses;
    const needsReviewCountQuery: any = this.loans.countDocuments(
      this.needsHumanReviewFilter(),
    );
    const needsReviewCountExecution =
      typeof needsReviewCountQuery?.exec === 'function'
        ? needsReviewCountQuery.exec()
        : needsReviewCountQuery;
    const totalCountQuery: any = this.loans.countDocuments({});
    const totalCountExecution =
      typeof totalCountQuery?.exec === 'function'
        ? totalCountQuery.exec()
        : totalCountQuery;
    const [needsHumanReview, totalLoans, totals] = await Promise.all([
      needsReviewCountExecution,
      totalCountExecution,
      Promise.all(
        statuses.map(async (status) => {
          const countQuery: any = this.loans.countDocuments({
            status: status as Loan['status'],
          });
          const count =
            typeof countQuery?.exec === 'function'
              ? await countQuery.exec()
              : await countQuery;
          return [status, Number(count) || 0] as const;
        }),
      ),
    ]);
    return {
      total: Number(totalLoans) || 0,
      needsHumanReview: Number(needsHumanReview) || 0,
      ...Object.fromEntries(totals),
    } as Record<(typeof statuses)[number] | 'needsHumanReview' | 'total', number>;
  }

  async getLoanReviewDetail(loanId: string): Promise<StaffLoanReviewDetail> {
    const loan = await this.loans.findOne({ id: loanId }).lean().exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    const decisionUserId = loan.approvedBy ?? loan.rejectedBy;
    const [
      items,
      products,
      legacyEkyc,
      secureEkyc,
      borrower,
      borrowerProfile,
      decisionUser,
      supportingDocuments,
      fundedAgreement,
      coreLoan,
      loanPayments,
    ] = await Promise.all([
      this.mapReviewItems([loan]),
      Promise.resolve()
        .then(() => this.fineract.listLoanProducts()),
      this.ekycProfiles
        ? this.ekycProfiles
            .findOne({ userId: loan.borrowerId })
            .select('id status citizenIdMasked fullName')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.ekycService
        ? this.ekycService.adminDetailForUser(loan.borrowerId)
        : Promise.resolve(null),
      this.users
        .findOne({ id: loan.borrowerId })
        .select('phoneNumber email dateOfBirth')
        .lean()
        .exec(),
      this.borrowerProfiles
        .findOne({ userId: loan.borrowerId })
        .select('employmentStatus employerName monthlyIncome')
        .lean()
        .exec(),
      decisionUserId && this.staffUsers
        ? this.staffUsers
            .findOne({ id: decisionUserId })
            .select('fullName email id')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.supportingDocuments
        ? this.supportingDocuments.listForStaff(loanId)
        : Promise.resolve([]),
      this.findFinalFundedAgreement(loanId),
      loan.fineractLoanId
        ? this.fineract.getLoan(loan.fineractLoanId).catch(() => null)
        : Promise.resolve(null),
      this.payments
        .find({ loanId })
        .sort({ createdAt: 1, id: 1 })
        .lean()
        .exec(),
    ]);
    const creditProfile = await this.creditScore.getCreditProfile(loan.borrowerId);
    // Staff detail is read-only. The operational capacity service persists reconciliation.
    // A dedicated authoritative capacity snapshot is not yet available for this view.
    const capacity = null;
    const funding = this.fundingLifecycle ? await this.fundingLifecycle.staffSummary(loan) : null;
    const servicingProjection = this.overdueServicing && coreLoan ? await this.overdueServicing.project(loan, coreLoan) : null;
    const item = items[0];
    const disbursement = this.disbursementSummary(
      loan,
      await this.disbursementGuards(loan, fundedAgreement),
    );
    const decisionActorName =
      decisionUser?.fullName ||
      decisionUser?.email ||
      (decisionUserId === AUTO_APPROVAL_ACTOR_ID ? 'Hệ thống tự động' : null);
    const acceptedPreview = (loan.acceptedRepaymentPreview ?? null) as any;
    const product = products.find(
      (entry) => String(entry.id) === String(loan.loanProductId),
    );
    const preview = acceptedPreview
      ? {
          source: 'FINERACT' as const,
          fingerprint: acceptedPreview.fingerprint ?? null,
          totalPrincipal: this.toReviewNumber(acceptedPreview.totalPrincipal),
          totalInterest: this.toReviewNumber(acceptedPreview.totalInterest),
          platformFee:
            this.toReviewNumber(acceptedPreview.platformFee) ??
            this.toReviewNumber(loan.acceptedPlatformFee),
          totalFees: this.toReviewNumber(acceptedPreview.totalFees),
          otherScheduleFees: this.toReviewNumber(
            acceptedPreview.otherScheduleFees,
          ),
          totalCost: this.toReviewNumber(acceptedPreview.totalCost),
          totalRepayment: this.toReviewNumber(acceptedPreview.totalRepayment),
          installments: Array.isArray(acceptedPreview.installments)
            ? acceptedPreview.installments
            : [],
        }
      : null;
    const official = coreLoan?.repaymentSchedule?.periods?.length
      ? this.normalizeOfficialRepaymentSchedule(loan, coreLoan)
      : null;
    const repaymentPayments = (loanPayments ?? []).filter(
      (payment: any) => payment.type === 'REPAYMENT',
    );
    const distributionPayments = (loanPayments ?? []).filter(
      (payment: any) => payment.type === 'INVESTOR_RETURN',
    );
    const paymentAmount = (payment: any, field: string) =>
      this.toReviewNumber(payment?.[field]) ?? 0;
    const completedRepayments = repaymentPayments.filter(
      (payment: any) => payment.status === 'COMPLETED',
    );
    const totalPaid = completedRepayments.reduce(
      (sum: number, payment: any) => sum + paymentAmount(payment, 'amount'),
      0,
    );
    const principalPaid = completedRepayments.reduce(
      (sum: number, payment: any) =>
        sum + paymentAmount(payment, 'principalAmount'),
      0,
    );
    const interestPaid = completedRepayments.reduce(
      (sum: number, payment: any) =>
        sum + paymentAmount(payment, 'interestAmount'),
      0,
    );
    const fallbackType = loan.repaymentType ??
      (Number(loan.expectedNumberOfRepayments) === 1
        ? 'BULLET'
        : 'INSTALLMENT');
    const fallbackPrincipal = this.toReviewNumber(loan.amount) ?? 0;
    const repaymentSummary = {
      source: official ? ('FINERACT' as const) : ('UNAVAILABLE' as const),
      repaymentType: official?.repaymentType ?? fallbackType,
      totalPrincipal: official?.totalPrincipal ?? fallbackPrincipal,
      totalInterest:
        official?.totalInterest ?? this.toReviewNumber(preview?.totalInterest),
      totalRepayment:
        official?.totalRepayment ??
        this.toReviewNumber(preview?.totalRepayment),
      totalPaid,
      principalPaid,
      interestPaid,
      remainingPrincipal:
        official?.actualOutstandingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      scheduledRemainingPrincipal:
        official?.scheduledRemainingPrincipal ?? official?.remainingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      actualOutstandingPrincipal:
        official?.actualOutstandingPrincipal ??
        calculateActualOutstandingPrincipal(fallbackPrincipal, principalPaid),
      remainingTotal:
        official?.remainingTotal ??
        (this.toReviewNumber(preview?.totalRepayment) == null ? null : Math.max(
          0,
          (this.toReviewNumber(preview?.totalRepayment) ?? fallbackPrincipal) -
            totalPaid,
        )),
      nextInstallment: official?.nextInstallment
        ? {
            installmentNumber: official.nextInstallment.installmentNumber,
            dueDate: official.nextInstallment.dueDate,
            principalDue:
              official.nextInstallment.principalDue -
              official.nextInstallment.principalPaid,
            interestDue:
              official.nextInstallment.interestDue -
              official.nextInstallment.interestPaid,
            totalDue: official.nextInstallment.remainingTotal,
          }
        : null,
      installments: (official?.installments ?? []).map((installment: any) => ({
        installmentNumber: installment.installmentNumber,
        dueDate: installment.dueDate,
        principalDue: installment.principalDue,
        interestDue: installment.interestDue,
        totalDue: installment.total,
        totalPaid: installment.totalPaid,
        remainingTotal: installment.remainingTotal,
        status: installment.status,
        displayStatus: installmentDisplayStatus(
          installment as {
            remainingTotal: number;
            totalPaid: number;
            status: string;
            dueDate: string | null;
          },
        ),
        feesDue: this.toReviewNumber(
          (installment as { feesDue?: unknown }).feesDue,
        ),
        penaltyDue: this.toReviewNumber(
          (installment as { penaltyDue?: unknown }).penaltyDue,
        ),
      })),
      history: repaymentPayments.map((payment: any) => ({
        id: String(payment.id),
        installmentNumber: payment.installmentNumber ?? null,
        amount: paymentAmount(payment, 'amount'),
        principalAmount: paymentAmount(payment, 'principalAmount'),
        interestAmount: paymentAmount(payment, 'interestAmount'),
        status: payment.status,
        allocationStatus: payment.allocationStatus ?? null,
        completedAt: payment.completedAt ?? null,
      })),
      distributions: distributionPayments.map((payment: any) => ({
        id: String(payment.id),
        investmentId: payment.investmentId ?? null,
        amount: paymentAmount(payment, 'amount'),
        principalAmount: paymentAmount(payment, 'principalAmount'),
        interestAmount: paymentAmount(payment, 'interestAmount'),
        status: payment.status,
        completedAt: payment.completedAt ?? null,
      })),
    };
    return {
      ...item,
      disbursement,
      repaymentSummary,
      acceptedTerms: {
        principal: item.amount,
        currency: loan.currency ?? item.currency,
        termMonths: item.termMonths,
        repaymentType: repaymentSummary.repaymentType,
        annualInterestRate: this.toReviewNumber(loan.annualInterestRate),
        interestRatePerPeriod: this.toReviewNumber(
          loan.acceptedInterestRatePerPeriod,
        ),
        repaymentEvery: loan.productRepaymentEvery ?? null,
        repaymentFrequencyType: loan.productRepaymentFrequencyType ?? null,
        interestRateFrequencyType:
          loan.productInterestRateFrequencyType ?? null,
        interestType: loan.productInterestType ?? null,
        amortizationType: loan.productAmortizationType ?? null,
        expectedNumberOfRepayments: loan.expectedNumberOfRepayments ?? null,
        expectedDisbursementDate: loan.expectedDisbursementDate ?? null,
        purpose: loan.purpose ?? '',
        platformFee: this.toReviewNumber(loan.acceptedPlatformFee),
      },
      product: { id: Number(loan.loanProductId), name: product?.name ?? null },
      borrowerProfile: {
        phoneNumber: borrower?.phoneNumber ?? null,
        email: borrower?.email ?? null,
        dateOfBirth: borrower?.dateOfBirth ?? null,
        address:
          secureEkyc?.currentAddress ?? secureEkyc?.permanentAddress ?? null,
        employmentStatus: borrowerProfile?.employmentStatus ?? null,
        employerName: borrowerProfile?.employerName ?? null,
        monthlyIncome: this.toReviewNumber(borrowerProfile?.monthlyIncome),
      },
      actualDisbursementDate: loan.actualDisbursementDate ?? null,
      funding,
      servicing: {
        source: servicingProjection ? 'FINERACT' : 'STORED',
        repaymentStatus: servicingProjection ? servicingProjection.repaymentStatus : loan.repaymentStatus ?? null,
        overdueDays: servicingProjection?.overdueDays ?? loan.overdueDays ?? null,
        overdueTier: servicingProjection ? servicingProjection.overdueTier?.resultingStatus ?? null : loan.overdueTierId ?? null,
        defaultedAt: loan.defaultedAt ?? null,
        overduePrincipal: servicingProjection ? servicingProjection.installments.filter((entry) => entry.overdueDays > 0).reduce((sum, entry) => sum + entry.principalRemaining, 0) : null,
        unpaidDueInterest: servicingProjection ? servicingProjection.installments.filter((entry) => entry.overdueDays > 0).reduce((sum, entry) => sum + entry.interestRemaining, 0) : null,
        penaltyOutstanding: servicingProjection?.remainingOverdueCharges ?? null,
        stopNormalInterestAtDefault: servicingProjection?.config.stopNormalInterestAtDefault ?? loan.overduePolicySnapshot?.stopNormalInterestAtDefault ?? null,
        stopPenaltyAtDefault: servicingProjection?.config.stopPenaltyAtDefault ?? loan.overduePolicySnapshot?.stopPenaltyAtDefault ?? null,
      },
      capacity,
      creditProfile: {
        score: creditProfile.score,
        rating: creditProfile.band?.rating ?? null,
        maxLoanAmount: creditProfile.maxLoanAmount,
        debtGroup: creditProfile.debtGroup,
        riskDataAvailable: creditProfile.riskDataAvailable,
      },
      ekyc: {
        profileId: secureEkyc?.id ?? legacyEkyc?.id ?? null,
        status:
          secureEkyc?.status ?? legacyEkyc?.status ?? item.borrower.ekycStatus,
        maskedCitizenId:
          secureEkyc?.citizenId ?? legacyEkyc?.citizenIdMasked ?? null,
        fullName:
          secureEkyc?.fullName ??
          legacyEkyc?.fullName ??
          item.borrower.fullName,
        approvedAt: secureEkyc?.approvedAt ?? null,
        livenessPassed: secureEkyc?.livenessPassed ?? null,
        faceMatchScore: secureEkyc?.faceMatchScore ?? null,
        images: Array.isArray(secureEkyc?.images) ? secureEkyc.images : [],
      },
      supportingDocuments,
      aiAssessment: {
        score: item.aiRiskScore,
        probabilityOfDefault: item.aiProbabilityOfDefault,
        riskLevel: item.aiRiskLevel,
        recommendation: item.aiRecommendation,
        modelVersion: loan.aiModelVersion ?? null,
        scoredAt: loan.aiScoredAt ?? null,
        scoringStatus: loan.aiScoringStatus ?? null,
        scoringFailureCode: loan.aiScoringFailureCode ?? null,
        scoringFailureCategory: loan.aiScoringFailureCategory ?? null,
        missingInputs: Array.isArray(loan.aiScoringMissingInputs)
          ? sanitizeAiInputDiagnostics(loan.aiScoringMissingInputs)
          : [],
        predictedStatus:
          loan.aiPredictedStatus === 0 || loan.aiPredictedStatus === 1
            ? loan.aiPredictedStatus
            : null,
      },
      repaymentPreview: preview,
      decision: {
        approvedBy: loan.approvedBy ?? null,
        approvedByName: loan.approvedBy ? decisionActorName : null,
        approvedAt: loan.approvedAt ?? null,
        rejectedBy: loan.rejectedBy ?? null,
        rejectedByName: loan.rejectedBy ? decisionActorName : null,
        rejectedAt: loan.rejectedAt ?? null,
        rejectionReason: loan.rejectionReason ?? null,
        mode: loan.decisionMode ?? null,
        outcome: loan.decisionOutcome ?? null,
        source: loan.decisionSource ?? null,
        reasons: Array.isArray(loan.decisionReasons)
          ? loan.decisionReasons
          : [],
        policyVersion: loan.decisionPolicyVersion ?? null,
        policySnapshot: loan.decisionPolicySnapshot ?? null,
        evaluatedAt: loan.decisionEvaluatedAt ?? null,
        decidedAt: loan.decisionDecidedAt ?? null,
        requiresHumanDecision: loan.requiresHumanDecision !== false,
      },
      blockchain: {
        status: loan.blockchainStatus ?? null,
        eventId: loan.blockchainEventId ?? null,
        transactionId: loan.blockchainTxId ?? null,
        blockNumber: loan.blockchainBlockNumber ?? null,
        recordedAt: loan.blockchainRecordedAt ?? null,
      },
      timeline: [
        (loan.submittedAt ?? loan.createdAt)
          ? {
              event: 'SUBMITTED' as const,
              occurredAt: loan.submittedAt ?? loan.createdAt,
            }
          : null,
        loan.aiScoredAt
          ? {
              event: 'AI_SCORING_COMPLETED' as const,
              occurredAt: loan.aiScoredAt,
            }
          : null,
        loan.blockchainRecordedAt
          ? {
              event: 'BLOCKCHAIN_EVIDENCE_RECORDED' as const,
              occurredAt: loan.blockchainRecordedAt,
            }
          : null,
        loan.approvedAt
          ? { event: 'APPROVED' as const, occurredAt: loan.approvedAt }
          : null,
        loan.rejectedAt
          ? { event: 'REJECTED' as const, occurredAt: loan.rejectedAt }
          : null,
      ]
        .filter(
          (
            event,
          ): event is {
            event:
              | 'SUBMITTED'
              | 'AI_SCORING_COMPLETED'
              | 'BLOCKCHAIN_EVIDENCE_RECORDED'
              | 'APPROVED'
              | 'REJECTED';
            occurredAt: Date;
          } => Boolean(event),
        )
        .sort(
          (left, right) =>
            left.occurredAt.getTime() - right.occurredAt.getTime(),
        ),
    };
  }

  private async throwReviewDecisionError(loanId: string): Promise<never> {
    const lookup: any = this.loans.findOne({ id: loanId });
    const existing = lookup?.select
      ? await lookup
          .select('status applicationStep aiScoringStatus decisionOutcome')
          .lean()
          .exec()
      : await lookup;
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (
      [
        'FUNDING',
        'FUNDED',
        'ACTIVE',
        'OVERDUE',
        'COMPLETED',
      ].includes(existing.status) ||
      existing.decisionOutcome === 'APPROVED' ||
      existing.decisionOutcome === 'REJECTED'
    ) {
      throw new AppException(ErrorCode.LOAN_ALREADY_REVIEWED);
    }
    if (!isLoanReviewReady(existing)) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }
    throw new AppException(ErrorCode.LOAN_REVIEW_CONFLICT);
  }

  private async notifyReviewDecision(
    borrowerId: string,
    decision: 'APPROVED' | 'REJECTED',
    source: 'AUTO' | 'STAFF' = 'STAFF',
  ) {
    try {
      const isAutoApproval = source === 'AUTO' && decision === 'APPROVED';
      await this.notifications.create(
        borrowerId,
        decision === 'APPROVED'
          ? isAutoApproval
            ? 'Khoản vay tự động duyệt'
            : 'Khoản vay được phê duyệt'
          : 'Khoản vay bị từ chối',
        decision === 'APPROVED'
          ? isAutoApproval
            ? 'Hồ sơ vay của bạn đã được tự động phê duyệt và đang mở gọi vốn.'
            : 'Hồ sơ vay của bạn đã được phê duyệt và đang mở gọi vốn.'
          : 'Khoản vay của bạn đã bị từ chối. Vui lòng xem lý do trong ứng dụng.',
      );
    } catch {
      this.logger.warn(
        'Unable to notify borrower [redacted] after loan review',
      );
    }
  }

  private async notifyPendingReview(borrowerId: string) {
    try {
      await this.notifications.create(
        borrowerId,
        'Hồ sơ đang được xét duyệt',
        'Hồ sơ vay của bạn đang được xét duyệt. Bạn sẽ được thông báo khi có kết quả.',
      );
    } catch {
      this.logger.warn(
        'Unable to notify borrower [redacted] about pending loan review',
      );
    }
  }

  async approveLoan(loanId: string, reviewerId: string) {
    const currentQuery: any = this.loans.findOne({
      id: loanId,
      ...LOAN_REVIEW_FILTER,
    });
    const current =
      typeof currentQuery?.exec === 'function'
        ? await currentQuery.exec()
        : currentQuery;
    if (!current) {
      return this.throwReviewDecisionError(loanId);
    }
    if (current.applicationSignatureStatus !== 'SIGNED') {
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    }
    const decidedAt = new Date();
    const fundingSnapshot = await this.fundingSnapshotFields(decidedAt);
    const loan = await this.loans.findOneAndUpdate(
      {
        id: loanId,
        ...LOAN_REVIEW_FILTER,
        applicationSignatureStatus: 'SIGNED',
        $or: [
          { decisionOutcome: 'PENDING' },
          { decisionOutcome: null },
          { decisionOutcome: { $exists: false } },
        ],
      },
      {
        $set: {
          status: 'FUNDING',
          applicationStep: null,
          approvedBy: reviewerId,
          approvedAt: decidedAt,
          decisionMode:
            current.decisionMode === 'ASSISTED' ? 'ASSISTED' : 'MANUAL',
          decisionOutcome: 'APPROVED',
          decisionSource: 'STAFF',
          decisionReasons: [
            ...(current.decisionReasons ?? []),
            'STAFF_APPROVED',
          ],
          decisionDecidedAt: decidedAt,
          requiresHumanDecision: false,
          fundedAmount: toDecimal128(0),
          ...fundingSnapshot,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      return this.throwReviewDecisionError(loanId);
    }
    await this.borrowingCapacity?.releaseApplication(String(loan.id));

    try {
      await this.auditLogs.create({
        action: 'LOAN_APPROVED',
        actorUserId: reviewerId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          aiFailureCodeAtDecision: loan.aiScoringFailureCode ?? null,
          aiRiskLevelAtDecision: loan.aiRiskLevel ?? null,
          aiScoringStatusAtDecision: loan.aiScoringStatus ?? null,
          decision: 'APPROVE',
          status: loan.status,
        },
      });
    } catch {
      this.logger.warn('Unable to write approval audit for loan [redacted]');
    }
    await this.recordWorkflowEvent({
      aggregateType: 'LOAN', aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED', actorRole: 'ADMIN', actorId: reviewerId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:${loan.status}:${loan.decisionDecidedAt?.toISOString?.() ?? decidedAt.toISOString()}`,
      occurredAt: loan.decisionDecidedAt ?? decidedAt,
      details: { fromStatus: String(current.status), toStatus: String(loan.status) },
    });
    await this.notifyReviewDecision(loan.borrowerId, 'APPROVED', 'STAFF');

    return loan;
  }

  async rejectLoan(
    loanId: string,
    reviewerId: string,
    reason: string | RejectLoanDto,
  ) {
    const normalizedReason =
      typeof reason === 'string' ? reason.trim() : reason?.reason?.trim();
    if (!normalizedReason || normalizedReason.length < 5) {
      throw new AppException(ErrorCode.LOAN_REJECTION_REASON_REQUIRED);
    }

    const loan = await this.loans.findOneAndUpdate(
      {
        id: loanId,
        ...LOAN_REVIEW_FILTER,
        $or: [
          { decisionOutcome: 'PENDING' },
          { decisionOutcome: null },
          { decisionOutcome: { $exists: false } },
        ],
      },
      {
        $set: {
          status: 'STOPPED',
          applicationStep: null,
          rejectedBy: reviewerId,
          rejectedAt: new Date(),
          rejectionReason: normalizedReason,
          decisionMode: 'MANUAL',
          decisionOutcome: 'REJECTED',
          decisionSource: 'STAFF',
          decisionReasons: ['STAFF_REJECTED'],
          decisionDecidedAt: new Date(),
          requiresHumanDecision: false,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      return this.throwReviewDecisionError(loanId);
    }

    try {
      await this.auditLogs.create({
        action: 'LOAN_REJECTED',
        actorUserId: reviewerId,
        result: 'SUCCESS',
        targetId: loanId,
        targetType: 'LOAN',
        metadata: {
          aiFailureCodeAtDecision: loan.aiScoringFailureCode ?? null,
          aiRiskLevelAtDecision: loan.aiRiskLevel ?? null,
          aiScoringStatusAtDecision: loan.aiScoringStatus ?? null,
          decision: 'REJECT',
          reason: normalizedReason,
          status: loan.status,
        },
      });
    } catch {
      this.logger.warn('Unable to write rejection audit for loan [redacted]');
    }
    const rejectedAt = loan.rejectedAt ?? new Date();
    await this.recordWorkflowEvent({
      aggregateType: 'LOAN', aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED', actorRole: 'ADMIN', actorId: reviewerId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:REJECTED:${rejectedAt.toISOString()}`,
      occurredAt: rejectedAt,
      details: { toStatus: 'REJECTED' },
    });
    await this.notifyReviewDecision(loan.borrowerId, 'REJECTED', 'STAFF');

    return loan;
  }

  async openFunding(loanId: string, staffId: string) {
    const startedAt = new Date();
    const fundingSnapshot = await this.fundingSnapshotFields(startedAt);
    const loan = await this.loans.findOneAndUpdate(
      // Staff routes receive the public Loan.id. Mongo's _id is an internal
      // persistence identifier and must never be used as the API contract.
      { id: loanId, status: 'FUNDING', fundingStartedAt: null },
      {
        $set: {
          status: 'FUNDING',
          fundedAmount: toDecimal128(0),
          ...fundingSnapshot,
        },
      },
      { returnDocument: 'after' },
    );

    if (!loan) {
      const current = await this.loans.findOne({ id: loanId }).exec();
      if (current?.status === 'FUNDING') return current;
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan is not eligible for funding.',
      });
    }

    await this.auditLogs.create({
      action: 'LOAN_FUNDING_OPENED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: loanId,
      targetType: 'LOAN',
    });

    await this.recordWorkflowEvent({
      aggregateType: 'LOAN', aggregateId: String(loan.id),
      eventType: 'LOAN_STATUS_CHANGED', actorRole: 'ADMIN', actorId: staffId,
      subjectId: String(loan.borrowerId),
      idempotencyKey: `status:FUNDING:${startedAt.toISOString()}`,
      occurredAt: startedAt,
      details: { fromStatus: 'APPROVED', toStatus: 'FUNDING' },
    });

    return loan;
  }

  async marketplace(query?: InvestorMarketplaceQueryDto): Promise<any> {
    const hasPagination = Boolean(query && Object.keys(query).length > 0);
    const page = Math.max(1, Number(query?.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(query?.limit ?? 10)));
    const sortBy = query?.sortBy ?? 'createdAt';
    const sortOrder = query?.sortOrder === 'asc' ? 1 : -1;
    const marketplaceFilter = {
      status: 'FUNDING',
      fundingStartedAt: { $ne: null },
      $expr: { $gt: ['$amount', '$fundedAmount'] },
    } as QueryFilter<Loan>;
    let loansQuery = this.loans
      .find(marketplaceFilter)
      .select(
        'id borrowerId amount fundedAmount fundingStartedAt fundingExpiresAt fundingDurationDays cancellationReason refundBatchId termMonths purpose loanProductId status aiRiskScore aiRiskLevel aiRecommendation aiProbabilityOfDefault expectedDisbursementDate createdAt acceptedInterestRatePerPeriod productInterestRateFrequencyType annualInterestRate -_id',
      )
      .sort({ [sortBy]: sortOrder, id: 1 });
    if (hasPagination) {
      loansQuery = loansQuery.skip((page - 1) * limit).limit(limit);
    }
    const [loans, totalItems] = await Promise.all([
      loansQuery.lean().exec(),
      hasPagination
        ? this.loans.countDocuments(marketplaceFilter).exec()
        : Promise.resolve(0),
    ]);

    const borrowerIds = [
      ...new Set(loans.map((loan) => loan.borrowerId).filter(Boolean)),
    ];
    const borrowers =
      borrowerIds.length > 0
        ? await this.users
            .find({ id: { $in: borrowerIds } })
            .select('id fullName')
            .lean()
            .exec()
        : [];
    const borrowerMap = new Map(borrowers.map((b) => [b.id, b.fullName]));

    const items = loans
      .map((loan) => {
        // Marketplace consumers use the public UUID to invest. Do not leak
        // or accidentally substitute Mongo's internal _id in this API.
        const publicLoan = { ...loan } as Record<string, any>;
        delete publicLoan._id;
        delete publicLoan.borrowerId;
        const amount = Number(loan.amount.toString());
        const fundedAmount = Number(
          loan.fundedAmount ? loan.fundedAmount.toString() : 0,
        );
        return {
          ...publicLoan,
          id: loan.id,
          borrowerName: borrowerMap.get(loan.borrowerId) ?? null,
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
          aiRiskScore: loan.aiRiskScore ?? null,
          aiRiskLevel: loan.aiRiskLevel ?? null,
          aiProbabilityOfDefault: loan.aiProbabilityOfDefault ?? null,
          aiRecommendation: loan.aiRecommendation ?? null,
        };
      })
      .filter((loan) => loan.remainingAmount > 0);

    if (!hasPagination) return items;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const response: InvestorMarketplaceResponse = {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
    return response;
  }

  async getBorrowerCreditScoreForLoan(loanId: string) {
    const loan = await this.loans.findOne({ id: loanId }).select('borrowerId').lean().exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    return this.creditScore.getCreditSummary(loan.borrowerId);
  }

  private estimateMonthlyPaymentVnd(
    principal: number,
    annualRatePercent: number | null,
    termMonths: number,
  ): number | null {
    if (!Number.isFinite(principal) || principal <= 0) return null;
    if (!Number.isFinite(termMonths) || termMonths <= 0) return null;
    const rate =
      annualRatePercent !== null &&
      Number.isFinite(annualRatePercent) &&
      annualRatePercent >= 0
        ? annualRatePercent / 100 / 12
        : 0;
    if (rate === 0) {
      return Math.round(principal / termMonths);
    }
    const factor = (1 + rate) ** termMonths;
    if (!Number.isFinite(factor) || factor <= 1) {
      return Math.round(principal / termMonths);
    }
    return Math.round((principal * rate * factor) / (factor - 1));
  }

  private summarizeSupportingDocsPiiFree(docs: unknown[]): string | null {
    if (!Array.isArray(docs) || docs.length === 0) return null;
    let pdfCount = 0;
    let imageCount = 0;
    let otherCount = 0;
    for (const item of docs) {
      const mime = String((item as { mimeType?: unknown })?.mimeType ?? '').toLowerCase();
      if (mime.includes('pdf')) pdfCount += 1;
      else if (mime.startsWith('image/')) imageCount += 1;
      else otherCount += 1;
    }
    const parts: string[] = [];
    if (pdfCount > 0) parts.push(`${pdfCount} tài liệu PDF`);
    if (imageCount > 0) parts.push(`${imageCount} ảnh chứng từ`);
    if (otherCount > 0) parts.push(`${otherCount} tệp khác`);
    return parts.length > 0 ? parts.join(', ') : null;
  }

  private async buildRecommendationContextForLoan(
    loan: any,
    overrides?: {
      probabilityOfDefault?: number;
      riskLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
      modelScore?: number | null;
      loanAmountVnd?: number;
      termMonths?: number;
      annualInterestRate?: number | null;
      monthlyIncomeVnd?: number;
      loanPercentIncome?: number;
      age?: number;
      employmentLengthYears?: number;
      homeOwnership?: string;
      creditHistoryLengthYears?: number;
      profile?: any;
      borrower?: any;
    },
  ): Promise<AiRecommendationContext> {
    const loanPublicId = String(loan.id ?? loan._id);
    const safeLeanQuery = <T>(
      queryObj: any,
      fallback: T,
    ): Promise<T> => {
      if (!queryObj || typeof queryObj.exec !== 'function') {
        return Promise.resolve(fallback);
      }
      return Promise.resolve(queryObj.exec()).catch(() => fallback);
    };

    const [
      fetchedProfile,
      fetchedBorrower,
      docs,
      bands,
      otherLoans,
      completedRepaymentCount,
      ekycRecord,
    ] = await Promise.all([
      overrides?.profile
        ? Promise.resolve(overrides.profile)
        : this.borrowerProfiles &&
            typeof this.borrowerProfiles.findOne === 'function'
          ? safeLeanQuery(
              this.borrowerProfiles
                .findOne({ userId: loan.borrowerId })
                .select(
                  'monthlyIncome employmentLengthYears homeOwnership creditScore debtGroup',
                )
                .lean?.(),
              null,
            )
          : Promise.resolve(null),
      overrides?.borrower
        ? Promise.resolve(overrides.borrower)
        : this.users && typeof this.users.findOne === 'function'
          ? safeLeanQuery(
              this.users
                .findOne({ id: loan.borrowerId })
                .select('dateOfBirth ekycStatus')
                .lean?.(),
              null,
            )
          : Promise.resolve(null),
      this.supportingDocuments &&
      typeof this.supportingDocuments.listForStaff === 'function'
        ? this.supportingDocuments.listForStaff(loanPublicId).catch(() => [])
        : Promise.resolve([]),
      typeof this.creditScore?.getActiveBands === 'function'
        ? this.creditScore.getActiveBands().catch(() => [] as P2pCreditBand[])
        : Promise.resolve([] as P2pCreditBand[]),
      this.loans && typeof this.loans.find === 'function'
        ? safeLeanQuery<any[]>(
            this.loans
              .find({ borrowerId: loan.borrowerId, id: { $ne: loanPublicId } })
              .select('status stoppedReason amount outstandingPrincipal')
              .lean?.(),
            [],
          )
        : Promise.resolve([]),
      this.payments && typeof this.payments.countDocuments === 'function'
        ? safeLeanQuery<number>(
            this.payments.countDocuments({
              userId: loan.borrowerId,
              type: 'REPAYMENT',
              status: 'COMPLETED',
            }),
            0,
          )
        : Promise.resolve(0),
      this.ekycProfiles && typeof this.ekycProfiles.findOne === 'function'
        ? safeLeanQuery<any>(
            this.ekycProfiles
              .findOne({ userId: loan.borrowerId })
              .select('status')
              .lean?.(),
            null,
          )
        : Promise.resolve(null),
    ]);

    const profile = fetchedProfile;
    const borrower = fetchedBorrower;
    const internalCreditScore = this.toReviewNumber(profile?.creditScore);
    const matchedBand: P2pCreditBand | null =
      internalCreditScore !== null && Array.isArray(bands)
        ? (bands as readonly P2pCreditBand[]).find(
            (band) =>
              internalCreditScore >= band.minimumScore &&
              internalCreditScore <= band.maximumScore,
          ) ?? null
        : null;

    const features = loan.aiInputSnapshot?.features ?? {};
    const featNum = (key: string): number | null => {
      const val = Number(features?.[key]?.value);
      return Number.isFinite(val) ? val : null;
    };
    const featStr = (key: string): string | null => {
      const val = features?.[key]?.value;
      return typeof val === 'string' && val.trim() ? val.trim() : null;
    };

    const loanAmountVnd =
      overrides?.loanAmountVnd ??
      featNum('loan_amnt') ??
      this.toReviewNumber(loan.amount) ??
      0;
    const termMonths = Number(overrides?.termMonths ?? loan.termMonths ?? 12);
    const monthlyIncomeVnd =
      overrides?.monthlyIncomeVnd ??
      featNum('person_income') ??
      this.toReviewNumber(profile?.monthlyIncome) ??
      0;
    const annualRate =
      overrides?.annualInterestRate !== undefined
        ? overrides.annualInterestRate
        : (featNum('loan_int_rate') ?? this.toReviewNumber(loan.annualInterestRate));
    const derivedPercentIncome =
      monthlyIncomeVnd > 0 ? loanAmountVnd / (monthlyIncomeVnd * 12) : 0;

    const estimatedMonthlyPaymentVnd = this.estimateMonthlyPaymentVnd(
      loanAmountVnd,
      annualRate,
      termMonths,
    );
    const monthlyDtiPercent =
      estimatedMonthlyPaymentVnd !== null && monthlyIncomeVnd > 0
        ? (estimatedMonthlyPaymentVnd / monthlyIncomeVnd) * 100
        : null;

    let activeLoanCount = 0;
    let existingOutstandingPrincipalVnd = 0;
    let completedLoanCount = 0;
    let overdueOrDefaultedLoanCount = 0;
    let rejectedLoanCount = 0;

    for (const item of Array.isArray(otherLoans) ? otherLoans : []) {
      const status = String(item?.status ?? '');
      const stoppedReason = String(item?.stoppedReason ?? '');
      if (['FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE'].includes(status)) {
        activeLoanCount += 1;
        const principal =
          this.toReviewNumber(item?.outstandingPrincipal) ??
          this.toReviewNumber(item?.amount) ??
          0;
        existingOutstandingPrincipalVnd += Math.max(0, principal);
      }
      if (status === 'COMPLETED') {
        completedLoanCount += 1;
      }
      if (
        status === 'OVERDUE' ||
        (status === 'STOPPED' && stoppedReason === 'DEFAULTED')
      ) {
        overdueOrDefaultedLoanCount += 1;
      }
      if (status === 'STOPPED' && stoppedReason === 'REJECTED') {
        rejectedLoanCount += 1;
      }
    }

    const ekycVerified =
      ekycRecord?.status === 'VERIFIED' || borrower?.ekycStatus === 'VERIFIED'
        ? true
        : ekycRecord || borrower?.ekycStatus
          ? false
          : null;

    const docList = Array.isArray(docs) ? docs : [];

    return {
      probabilityOfDefault: Number(
        overrides?.probabilityOfDefault ?? loan.aiProbabilityOfDefault ?? 0,
      ),
      riskLevel: (overrides?.riskLevel ?? loan.aiRiskLevel ?? 'MEDIUM') as
        | 'LOW'
        | 'MEDIUM'
        | 'HIGH',
      modelScore:
        overrides?.modelScore !== undefined
          ? overrides.modelScore
          : (loan.aiRiskScore ?? null),
      loanAmountVnd,
      termMonths,
      annualInterestRate: annualRate,
      purpose: loan.purpose ?? null,
      monthlyIncomeVnd,
      loanPercentIncome:
        overrides?.loanPercentIncome ??
        featNum('loan_percent_income') ??
        derivedPercentIncome,
      age:
        overrides?.age ??
        featNum('person_age') ??
        this.ageFromDateOfBirth(borrower?.dateOfBirth) ??
        25,
      employmentLengthYears:
        overrides?.employmentLengthYears ??
        featNum('person_emp_length') ??
        Number(profile?.employmentLengthYears ?? 0),
      homeOwnership:
        overrides?.homeOwnership ??
        featStr('person_home_ownership') ??
        String(profile?.homeOwnership ?? 'OTHER'),
      creditHistoryLengthYears:
        overrides?.creditHistoryLengthYears ??
        featNum('cb_person_cred_hist_length') ??
        0,
      internalCreditScore,
      creditRating:
        matchedBand?.rating ?? this.reviewRating(internalCreditScore, bands),
      debtGroup: profile?.debtGroup ?? null,
      supportingDocumentCount: docList.length,
      supportingDocumentSummary: this.summarizeSupportingDocsPiiFree(docList),
      estimatedMonthlyPaymentVnd,
      monthlyDtiPercent,
      activeLoanCount,
      existingOutstandingPrincipalVnd,
      completedLoanCount,
      overdueOrDefaultedLoanCount,
      rejectedLoanCount,
      completedRepaymentCount: Number(completedRepaymentCount ?? 0),
      maxPerLoanLimitVnd: matchedBand
        ? this.toReviewNumber(matchedBand.maxLoanAmount)
        : null,
      totalBorrowingLimitVnd: matchedBand
        ? this.toReviewNumber(matchedBand.totalBorrowingLimit)
        : null,
      ekycVerified,
    };
  }

  async regenerateAiRecommendation(loanId: string, staffId: string) {
    const loan = await this.loans.findOne({ id: loanId }).lean().exec();
    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }
    if (
      loan.aiScoringStatus !== 'COMPLETED' ||
      loan.aiProbabilityOfDefault == null ||
      !loan.aiRiskLevel
    ) {
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Hồ sơ chưa hoàn tất chấm điểm AI định lượng.',
      });
    }
    if (
      !this.aiRecommendation ||
      !(await this.aiRecommendation.hasConfiguredKeys())
    ) {
      return {
        loanId: loan.id,
        aiRecommendation: loan.aiRecommendation ?? null,
        source: 'fallback' as const,
        configured: false,
        reason: 'NOT_CONFIGURED' as const,
      };
    }

    const ctx = await this.buildRecommendationContextForLoan(loan);
    const generated = await this.aiRecommendation.generateRecommendation(ctx);

    if (generated.text) {
      await this.loans.updateOne(
        { id: loan.id },
        { $set: { aiRecommendation: generated.text } },
      );
      await this.auditLogs.create({
        action: 'AI_RECOMMENDATION_GENERATED',
        actorUserId: staffId,
        result: 'SUCCESS',
        targetId: String(loan._id ?? loan.id),
        targetType: 'LOAN',
        correlationId: loan.id,
        metadata: {
          source: generated.source,
          providerCode: generated.providerCode ?? generated.source,
          providerName: generated.providerName ?? null,
          model: generated.model ?? null,
          probabilityOfDefault: loan.aiProbabilityOfDefault,
          riskLevel: loan.aiRiskLevel,
        },
      });
    }

    return {
      loanId: loan.id,
      aiRecommendation: generated.text ?? loan.aiRecommendation ?? null,
      source: generated.source,
      providerCode: generated.providerCode ?? null,
      providerName: generated.providerName ?? null,
      model: generated.model ?? null,
      configured: true,
      reason: generated.reason ?? null,
    };
  }

  async refreshPendingAiRecommendations(
    staffId: string,
    options?: { limit?: number; force?: boolean },
  ) {
    const maxCount = Math.min(20, Math.max(1, Number(options?.limit ?? 10)));
    if (
      !this.aiRecommendation ||
      !(await this.aiRecommendation.hasConfiguredKeys())
    ) {
      return {
        configured: false,
        processed: 0,
        updated: 0,
        skipped: 0,
        failed: 0,
        quotaExceeded: false,
      };
    }

    const candidates = await this.loans
      .find({
        status: 'APPLICATION',
        applicationStep: { $in: ['RECEIVED', 'REVIEW'] },
        aiScoringStatus: 'COMPLETED',
        aiProbabilityOfDefault: { $ne: null },
        aiRiskLevel: { $ne: null },
      })
      .sort({ submittedAt: -1, createdAt: -1 })
      .limit(50)
      .lean()
      .exec();

    const force = Boolean(options?.force);
    const eligible: typeof candidates = [];
    let skipped = 0;

    for (const loan of candidates) {
      if (
        !force &&
        !this.aiRecommendation.isDefaultTemplateRecommendation(
          loan.aiRecommendation,
        )
      ) {
        skipped += 1;
        continue;
      }
      if (eligible.length < maxCount) {
        eligible.push(loan);
      }
    }

    let processed = 0;
    let updated = 0;
    let failed = 0;
    let quotaExceeded = false;

    for (let i = 0; i < eligible.length; i += 1) {
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, 450));
      }
      const loan = eligible[i];
      processed += 1;
      const ctx = await this.buildRecommendationContextForLoan(loan);
      const generated = await this.aiRecommendation.generateRecommendation(ctx);

      if (generated.text) {
        await this.loans.updateOne(
          { id: loan.id },
          { $set: { aiRecommendation: generated.text } },
        );
        await this.auditLogs.create({
          action: 'AI_RECOMMENDATION_GENERATED',
          actorUserId: staffId,
          result: 'SUCCESS',
          targetId: String(loan._id ?? loan.id),
          targetType: 'LOAN',
          correlationId: loan.id,
          metadata: {
            source: generated.source,
            providerCode: generated.providerCode ?? generated.source,
            providerName: generated.providerName ?? null,
            model: generated.model ?? null,
            batch: true,
          },
        });
        updated += 1;
      } else {
        failed += 1;
        if (generated.reason === 'QUOTA_EXCEEDED') {
          quotaExceeded = true;
          break;
        }
      }
    }

    return {
      configured: true,
      processed,
      updated,
      skipped,
      failed,
      quotaExceeded,
    };
  }

}
