import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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
import type {
  CreditScoringPort,
  LoanRiskPredictionInput,
} from '@integrations/credit-scoring.port';
import type {
  FineractClient,
  FineractLoanProduct,
  FineractLoanSchedule,
} from '@integrations/integration.types';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { deriveExpectedDisbursementDate } from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  isLoanReviewReady,
  LOAN_REVIEWABLE_STATUS,
} from './loan-review.policy';
import {
  RejectLoanDto,
  StaffLoanReviewDetail,
  StaffLoanReviewListItem,
  StaffLoanReviewQueryDto,
} from './dto/staff-loan-review.dto';
import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { EkycService } from '@modules/ekyc/ekyc.service';
import {
  BlockchainService,
  BlockchainEvidenceIntegrityError,
  sha256Canonical,
  type LoanApplicationEvidenceInput,
} from '@modules/blockchain/blockchain.service';
import {
  BorrowerLoanListQueryDto,
  BorrowerLoanListResponse,
} from './dto/borrower-loan-list-query.dto';
import { AI_HOME_OWNERSHIP_VALUES } from '../borrower/borrower-risk-profile.constants';
import { AI_LOAN_INTENTS } from './loan-risk-prediction.constants';
import { purposeCategoryForLoanProduct } from './loan-purpose.policy';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { LoanSupportingDocumentService } from './loan-supporting-document.service';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { DEFAULT_AUTO_APPROVAL_THRESHOLD } from '@modules/system-settings/schemas/system-setting.schema';
import {
  AI_INPUT_POLICY_VERSION,
  aiInputDiagnostic,
  sanitizeAiInputDiagnostics,
  type AiInputDiagnostic,
  type LoanAiInputSnapshot,
} from './loan-ai-input';

const DEV_DEBT_GROUP_THRESHOLDS = [9, 90, 180, 360];
const AUTO_APPROVAL_ACTOR_ID = 'system:auto-approval';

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
    .filter((c) => c.id != null && !c.penalty)
    .map((c) => ({
      chargeId: c.id,
      amount: Number(c.amount ?? c.amountOrPercentage ?? 0),
      chargeTimeType: c.chargeTimeType?.id,
      chargeCalculationType: c.chargeCalculationType?.id,
      chargePaymentMode: c.chargePaymentMode?.id,
    }))
    .filter((c) => c.chargeTimeType != null && c.chargeCalculationType != null);
}

function platformFeeMetadata(product: FineractLoanProduct) {
  const charge = (product.charges ?? []).find(
    (item) =>
      !item.penalty &&
      item.name?.toLowerCase().includes('platform service fee'),
  );
  if (!charge) return undefined;
  const calculationCode =
    charge.chargeCalculationType?.code?.toLowerCase() ?? '';
  const timeCode = charge.chargeTimeType?.code?.toLowerCase() ?? '';
  return {
    name: charge.name ?? 'P2P Platform Service Fee',
    calculationType: calculationCode.includes('percent.of.amount')
      ? 'PERCENT_OF_AMOUNT'
      : (charge.chargeCalculationType?.code ?? 'PERCENT_OF_AMOUNT'),
    rate: Number(charge.amount ?? charge.amountOrPercentage ?? 0),
    chargeTime: timeCode.includes('disbursement')
      ? 'DISBURSEMENT'
      : (charge.chargeTimeType?.code ?? 'DISBURSEMENT'),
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
    const effectiveMaxPrincipal = Math.min(
      product.maxPrincipal,
      creditProfile.maxLoanAmount,
    );

    return {
      creditScore: creditProfile.score,
      borrowerMinPrincipal: product.minPrincipal,
      borrowerMaxPrincipal: creditProfile.maxLoanAmount,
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
    const isIdempotentlyReusable = (status: unknown) =>
      status === 'DRAFT' || status === 'SUBMITTED';
    const logCreateDecision = (
      existing: any,
      action: 'REUSE' | 'CREATE_NEW',
      newLoanId?: unknown,
    ) => {
      this.logger.log(
        `[CREATE_LOAN_DRAFT] borrowerId=${borrowerId} fingerprint=${fingerprint ?? 'none'} ` +
          `existingLoanId=${existing?.id ?? existing?._id ?? 'none'} ` +
          `existingStatus=${existing?.status ?? 'none'} action=${action} ` +
          `newLoanId=${newLoanId ?? 'pending'}`,
      );
    };

    // Check before insert so terminal records are never returned as a fresh
    // draft. DRAFT/SUBMITTED retain the existing idempotent behavior; every
    // other state is a new application attempt.
    const existing = await findExistingByFingerprint();
    if (existing && isIdempotentlyReusable(existing.status)) {
      logCreateDecision(existing, 'REUSE', existing.id ?? existing._id);
      return existing;
    }
    if (existing) logCreateDecision(existing, 'CREATE_NEW');

    try {
      const created = await this.loans.create({
        ...loanData,
        draftRepaymentPreview: draftPreview
          ? { ...draftPreview, currency: product.currency?.code ?? 'VND' }
          : null,
      });
      logCreateDecision(existing, 'CREATE_NEW', created?.id ?? created?._id);
      return created;
    } catch (error: any) {
      // A concurrent retry can win the unique active-draft index between the
      // lookup above and insert. Re-read the winner and only reuse active
      // DRAFT/SUBMITTED records. Terminal records must never be reset/reused.
      if (error?.code === 11000 && fingerprint) {
        const concurrent = await findExistingByFingerprint();
        if (concurrent && isIdempotentlyReusable(concurrent.status)) {
          logCreateDecision(
            concurrent,
            'REUSE',
            concurrent.id ?? concurrent._id,
          );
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
          logCreateDecision(
            concurrent,
            'CREATE_NEW',
            created?.id ?? created?._id,
          );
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
      // A response interruption or a previous gateway outage may have left
      // Mongo submitted while the evidence is not confirmed. Retrying the
      // same submit repairs only that evidence and never creates a new Loan.
      return (await this.recordLoanApplicationEvidence(loan)) ?? loan;
    }

    if (loan.status !== 'DRAFT') {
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
      annualRate *= 12;
    }

    const scheduleInput = this.buildFineractScheduleInput(
      loan,
      product,
      client,
    );
    // Keep the validation above as an explicit submit-time guard, while the
    // canonical builder remains the sole owner of the actual Fineract mapping.
    expectedNumberOfRepayments = scheduleInput.numberOfRepayments;
    const expectedDisbursementDate = scheduleInput.expectedDisbursementDate;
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
    // Stateless previews intentionally have no draft id. Accept that form as
    // well as the legacy draft-bound fingerprint for backwards compatibility.
    const statelessFingerprint = this.generatePreviewFingerprint({
      ...fingerprintData,
      draftId: null,
    });

    // 4. Staleness check
    if (
      currentFingerprint !== input.previewFingerprint &&
      statelessFingerprint !== input.previewFingerprint
    ) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_STALE);
    }

    const signedTerms = signedApplicationContract.termsSnapshot as Record<
      string,
      unknown
    >;
    if (
      signedApplicationContract.previewFingerprint !==
        input.previewFingerprint ||
      Number(signedTerms.amount) !== principal ||
      Number(signedTerms.termMonths) !== loan.termMonths ||
      Number(signedTerms.annualInterestRate) !== annualRate
    ) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_STALE);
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
          acceptedPlatformFee: toDecimal128(
            scheduleFeeAmount(scheduleResponse),
            4,
          ),
          acceptedRepaymentPreview: {
            source: 'FINERACT',
            fingerprint: currentFingerprint,
            totalPrincipal: Number(
              scheduleResponse.totalPrincipalExpected || principal,
            ),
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
            installments: installments.map((item) => ({
              installmentNumber: item.installmentNumber,
              dueDate: item.dueDate,
              principal: item.principal,
              interest: item.interest,
              total: item.total,
            })),
          },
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

    return (await this.recordLoanApplicationEvidence(updated)) ?? updated;
  }

  /**
   * Starts the same per-Loan risk workflow used by submission.  The Mongo
   * update acts as the concurrency claim, so a retry cannot launch a second
   * model call while one is already RUNNING.
   */
  async executeAiScoring(loanStorageId: string): Promise<void> {
    const loan = await this.claimAiScoring(loanStorageId);
    if (!loan) {
      this.logger.log(
        `Loan ${loanStorageId} is not eligible for a new AI risk assessment.`,
      );
      return;
    }
    await this.runAiScoring(loan);
  }

  /** Staff may reuse a completed assessment or request a retry after failure. */
  async requestAiRiskAssessment(
    loanPublicId: string,
    staffUserId: string,
  ): Promise<StaffLoanReviewDetail> {
    const existing = await this.loans.findOne({ id: loanPublicId }).exec();
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (
      existing.aiScoringStatus === 'RUNNING' ||
      this.isReusableAiAssessment(existing)
    ) {
      return this.getLoanReviewDetail(loanPublicId);
    }
    if (!['SUBMITTED', 'CREDIT_ASSESSMENT'].includes(existing.status)) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }

    const claimed = await this.claimAiScoring(String(existing._id), {
      allowLegacyMockRescore: this.shouldRescoreLegacyMock(existing),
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
      void this.runAiScoring(claimed).catch((error) => {
        this.logger.error(
          `Unexpected AI scoring worker failure for loan ${loanPublicId}`,
          error instanceof Error ? error.stack : String(error),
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
    } catch (error) {
      // The threshold is still saved. Existing applications remain reviewable
      // and can be picked up by a later save/retry if the bulk pass fails.
      this.logger.warn(
        'Unable to apply the updated auto-approval threshold to existing loans',
        error instanceof Error ? error.message : String(error),
      );
    }
    return { ...saved, autoApprovedCount };
  }

  private async claimAiScoring(
    loanStorageId: string,
    options: { allowLegacyMockRescore?: boolean } = {},
  ) {
    const aiScoringStatus = options.allowLegacyMockRescore
      ? {
          $or: [
            { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } },
            {
              aiScoringStatus: 'COMPLETED',
              aiModelVersion: { $in: ['dev-mock-v1', null] },
            },
          ],
        }
      : { aiScoringStatus: { $nin: ['RUNNING', 'COMPLETED'] } };
    const setFields: Record<string, unknown> = {
      status: 'CREDIT_ASSESSMENT',
      aiScoringFailureCode: null,
      aiScoringMissingInputs: [],
      aiScoringStatus: 'RUNNING',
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
    return this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        status: { $in: ['SUBMITTED', 'CREDIT_ASSESSMENT'] },
        ...aiScoringStatus,
      },
      {
        $set: setFields,
      },
      { new: true },
    );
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

  private async runAiScoring(loan: Loan & { _id: unknown }): Promise<void> {
    const loanStorageId = String(loan._id);
    const loanPublicId = String(loan.id ?? loanStorageId);
    try {
      this.logger.log(`[AI Scoring] Starting for loan ${loanPublicId}`);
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

      await this.loans.findByIdAndUpdate(loanStorageId, {
        $set: {
          aiPredictedStatus: aiResponse.predictedStatus,
          aiProbabilityOfDefault: aiResponse.probabilityOfDefault,
          aiRecommendation: aiResponse.recommendation,
          aiRiskLevel: aiResponse.riskLevel,
          aiRiskScore: aiResponse.score,
          aiModelVersion: aiResponse.modelVersion,
          aiScoredAt: new Date(),
          aiScoringFailureCode: null,
          aiScoringMissingInputs: [],
          aiScoringStatus: 'COMPLETED',
          aiInputHash: sha256Canonical(snapshot),
          aiInputSnapshot: snapshot,
        },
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
      } catch (error) {
        // A settings/decision write failure must not turn a valid AI result into
        // a retryable scoring failure. The application remains reviewable.
        this.logger.warn(
          `[AI Scoring] Auto-approval was not completed for ${loanPublicId}`,
          error instanceof Error ? error.message : String(error),
        );
      }
      this.logger.log(`[AI Scoring] Completed for loan ${loanPublicId}`);
    } catch (error) {
      const failureCode = this.aiScoringFailureCode(error);
      const missingInputs = this.aiScoringMissingInputs(error);
      this.logger.warn(
        `[AI Scoring] Failed for loan ${loanPublicId}: ${failureCode}`,
      );
      await this.loans.findByIdAndUpdate(loanStorageId, {
        $set: {
          aiScoringFailureCode: failureCode,
          aiScoringMissingInputs: missingInputs,
          aiScoringStatus: 'RETRY_REQUIRED',
        },
      });
      await this.auditLogs.create({
        action: 'AI_SCORING_FAILED',
        actorUserId: 'system',
        result: 'FAILURE',
        targetId: loanStorageId,
        targetType: 'LOAN',
        correlationId: loanPublicId,
        metadata: {
          failureCode,
          ...(missingInputs.length > 0 ? { missingInputs } : {}),
        },
      });
    }
  }

  private async autoApproveFromAi(
    loanStorageId: string,
    loanPublicId: string,
    probabilityOfDefault: number,
  ): Promise<void> {
    // Keep the feature opt-in at the module level for isolated/unit-test
    // instances that do not provide the settings service.
    if (!this.systemSettings) return;

    const configuredThreshold =
      await this.systemSettings.getAutoApprovalThreshold();
    const threshold = Number.isFinite(configuredThreshold)
      ? configuredThreshold
      : DEFAULT_AUTO_APPROVAL_THRESHOLD;

    // “Below the threshold” is intentional: a score exactly at the threshold
    // is sent to staff review instead of being auto-approved.
    if (probabilityOfDefault >= threshold) return;

    // The status predicate makes this safe against a concurrent manual review
    // decision. Whichever decision claims CREDIT_ASSESSMENT first wins.
    const approved = await this.loans.findOneAndUpdate(
      {
        _id: loanStorageId,
        status: LOAN_REVIEWABLE_STATUS,
      },
      {
        $set: {
          status: 'APPROVED',
          approvedBy: AUTO_APPROVAL_ACTOR_ID,
          approvedAt: new Date(),
        },
      },
      { new: true },
    );

    if (!approved) return;

    await this.auditLogs.create({
      action: 'LOAN_AUTO_APPROVED',
      actorUserId: AUTO_APPROVAL_ACTOR_ID,
      result: 'SUCCESS',
      targetId: loanPublicId,
      targetType: 'LOAN',
      metadata: {
        decision: 'AUTO_APPROVE',
        probabilityOfDefault,
        autoApprovalThreshold: threshold,
        status: approved.status,
      },
    });
    await this.notifyReviewDecision(approved.borrowerId, 'APPROVED');
    this.logger.log(
      `[AI Scoring] Auto-approved loan ${loanPublicId} at threshold ${threshold}`,
    );
  }

  private async applyAutoApprovalPolicy(): Promise<number> {
    if (!this.systemSettings) return 0;

    const configuredThreshold =
      await this.systemSettings.getAutoApprovalThreshold();
    const threshold = Number.isFinite(configuredThreshold)
      ? configuredThreshold
      : DEFAULT_AUTO_APPROVAL_THRESHOLD;
    const candidates = await this.loans
      .find({
        status: LOAN_REVIEWABLE_STATUS,
        aiScoringStatus: 'COMPLETED',
        aiProbabilityOfDefault: { $lt: threshold },
      })
      .select('id borrowerId aiProbabilityOfDefault')
      .lean()
      .exec();

    let autoApprovedCount = 0;
    for (const candidate of candidates) {
      const probabilityOfDefault = this.toReviewNumber(
        candidate.aiProbabilityOfDefault,
      );
      if (probabilityOfDefault === null || probabilityOfDefault >= threshold) {
        continue;
      }

      const approved = await this.loans.findOneAndUpdate(
        {
          _id: candidate._id,
          status: LOAN_REVIEWABLE_STATUS,
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: { $lt: threshold },
        },
        {
          $set: {
            status: 'APPROVED',
            approvedBy: AUTO_APPROVAL_ACTOR_ID,
            approvedAt: new Date(),
          },
        },
        { new: true },
      );
      if (!approved) continue;

      autoApprovedCount += 1;
      await this.auditLogs.create({
        action: 'LOAN_AUTO_APPROVED',
        actorUserId: AUTO_APPROVAL_ACTOR_ID,
        result: 'SUCCESS',
        targetId: String(candidate.id),
        targetType: 'LOAN',
        metadata: {
          decision: 'AUTO_APPROVE',
          probabilityOfDefault,
          autoApprovalThreshold: threshold,
          source: 'AUTO_APPROVAL_THRESHOLD_UPDATED',
          status: approved.status,
        },
      });
      await this.notifyReviewDecision(approved.borrowerId, 'APPROVED');
    }
    return autoApprovedCount;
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
    if (loan.status !== 'DRAFT')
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
  ): Promise<RepaymentPreviewResponse> {
    const scheduleInput = this.buildFineractScheduleInput(
      loan,
      product,
      client,
    );
    const principal = scheduleInput.principal;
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
      annualInterestRate: Number(loan.annualInterestRate.toString()),
      termMonths: loan.termMonths,
      repaymentFrequencyType: product.repaymentFrequencyType?.code || 'MONTHS',
      interestCalculationMethod,
      totalPrincipal: Number(
        scheduleResponse.totalPrincipalExpected || principal,
      ),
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
      else if (creditProfile.maxLoanAmount <= 0)
        reasons.push('CREDIT_SCORE_INSUFFICIENT');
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
        const purposeCategory = purposeCategoryForLoanProduct(p.shortName);
        const effectiveMinPrincipal = p.minPrincipal!;
        const effectiveMaxPrincipal = Math.min(
          p.maxPrincipal!,
          creditProfile.maxLoanAmount,
        );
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
      .findOne({ loanId: String(loan.id), type: 'LOAN' })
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
        { new: true },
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

    // Resolve Fineract Client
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

      // 13. ACCEPTED CURRENCY check
      if (product.currency?.code !== activeLoan.currency) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message:
            'Core product currency does not match accepted loan currency',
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
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message:
            'Core product terms have changed incompatibly. Cannot provision accepted terms.',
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
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }
    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({ loanId: String(loan.id), type: 'LOAN' })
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
        message:
          'Cannot verify final loan status in core banking after disbursement',
      });
    }

    if (!finalCoreLoan || finalCoreLoan.summary?.principalOutstanding == null) {
      activeLoan.fineractDisbursementStatus = 'FAILED';
      await activeLoan.save();
      throw new AppException(ErrorCode.FINERACT_UNAVAILABLE, {
        message: 'Fineract servicing outstanding is unavailable',
      });
    }

    activeLoan.fineractDisbursementStatus = 'DISBURSED';
    activeLoan.fineractPayoutStatus = 'PROCESSING';
    activeLoan.fineractPayoutAttemptAt = new Date();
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
    activeLoan.outstandingPrincipal = toDecimal128(
      finalCoreLoan.summary.principalOutstanding,
    );
    await activeLoan.save();

    try {
      await this.payoutBorrowerSavings(activeLoan);
    } catch (error: unknown) {
      activeLoan.fineractPayoutStatus = 'FAILED';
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

  async orchestrateFundedLoan(loanId: string, actorUserId = 'SYSTEM') {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (loan.status === 'ACTIVE' && loan.fineractPayoutStatus === 'COMPLETED') {
      return loan;
    }
    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED);
    }

    const contract = await this.contracts
      .findOne({ loanId: String(loan.id), type: 'LOAN' })
      .exec();
    if (!contract || contract.status !== 'ACTIVE') {
      return loan;
    }

    const provisioned = await this.provisionFineractLoan(String(loan.id));
    return this.disburseFineractLoan(String(provisioned.id), actorUserId);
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

    const movementKey = `loan-payout:${loan.id}`;
    await this.financialMovements.createPending({
      amount: decimalToSafeNumber(loan.amount),
      currency: loan.currency ?? 'VND',
      fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
      fromUserId: null,
      idempotencyKey: movementKey,
      loanId: loan.id,
      toSavingsAccountId: target.id,
      toUserId: loan.borrowerId,
      type: 'BORROWER_DISBURSEMENT',
    });
    const transfer = await this.financialMovements.execute(movementKey);
    if (!transfer.completed) {
      throw new AppException(
        ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
      );
    }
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
        ? baseItemsQuery.select('-aiRiskScore -aiRiskLevel -aiRecommendation')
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

  private buildLoanApplicationEvidenceInput(
    loan: any,
  ): LoanApplicationEvidenceInput | null {
    if (
      !loan?.id ||
      !loan?.borrowerId ||
      loan.amount == null ||
      !loan.termMonths
    ) {
      return null;
    }
    const submittedAt = loan.submittedAt ?? loan.createdAt;
    if (!submittedAt) return null;
    const submittedDate = new Date(submittedAt);
    if (Number.isNaN(submittedDate.getTime())) return null;
    const principalAmount = Math.round(
      Number(loan.amount?.toString?.() ?? loan.amount),
    );
    if (!Number.isSafeInteger(principalAmount) || principalAmount <= 0)
      return null;
    const currency = String(loan.currency ?? 'VND').toUpperCase();
    const toNumberOrNull = (value: unknown) => {
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    const toDateOrNull = (value: unknown) => {
      if (!value) return null;
      const date = new Date(value as string | number | Date);
      return Number.isNaN(date.getTime()) ? null : date.toISOString();
    };
    const preview =
      loan.acceptedRepaymentPreview &&
      typeof loan.acceptedRepaymentPreview === 'object'
        ? loan.acceptedRepaymentPreview
        : {};

    // This is the immutable, accepted submission snapshot. It deliberately
    // excludes workflow/audit fields (updatedAt, AI state and blockchain
    // mappings) so retries always derive exactly the same application hash.
    // Its content is hashed only; no purpose text or schedule details are
    // written to the Fabric evidence payload.
    const canonical = {
      acceptedInterestRatePerPeriod: String(
        loan.acceptedInterestRatePerPeriod ?? '',
      ),
      annualInterestRate: String(loan.annualInterestRate ?? ''),
      currency,
      expectedDisbursementDate: toDateOrNull(loan.expectedDisbursementDate),
      expectedNumberOfRepayments: toNumberOrNull(
        loan.expectedNumberOfRepayments,
      ),
      loanId: String(loan.id),
      loanProductId: toNumberOrNull(loan.loanProductId),
      preview: {
        fingerprint: String(preview.fingerprint ?? ''),
        installments: Array.isArray(preview.installments)
          ? preview.installments.map((installment: any) => ({
              dueDate: toDateOrNull(installment?.dueDate),
              installmentNumber: toNumberOrNull(installment?.installmentNumber),
              interest: toNumberOrNull(installment?.interest),
              principal: toNumberOrNull(installment?.principal),
              total: toNumberOrNull(installment?.total),
            }))
          : [],
        platformFee: toNumberOrNull(preview.platformFee),
        totalCost: toNumberOrNull(preview.totalCost),
        totalFees: toNumberOrNull(preview.totalFees),
        totalInterest: toNumberOrNull(preview.totalInterest),
        totalPrincipal: toNumberOrNull(preview.totalPrincipal),
        totalRepayment: toNumberOrNull(preview.totalRepayment),
      },
      principalAmount,
      productAmortizationType: String(loan.productAmortizationType ?? ''),
      productInterestRateFrequencyType: String(
        loan.productInterestRateFrequencyType ?? '',
      ),
      productInterestType: String(loan.productInterestType ?? ''),
      productRepaymentEvery: toNumberOrNull(loan.productRepaymentEvery),
      productRepaymentFrequencyType: String(
        loan.productRepaymentFrequencyType ?? '',
      ),
      purpose: String(loan.purpose ?? ''),
      submittedAt: submittedDate.toISOString(),
      termMonths: Number(loan.termMonths),
    };
    return {
      loanId: String(loan.id),
      borrowerRef: crypto
        .createHash('sha256')
        .update(`borrower:${String(loan.borrowerId)}`)
        .digest('hex'),
      principalAmount: String(principalAmount),
      currency,
      termMonths: Number(loan.termMonths),
      applicationHash: sha256Canonical(canonical),
      submittedAt: canonical.submittedAt,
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

  private async recordLoanApplicationEvidence(loan: any) {
    if (!this.blockchain || loan?.blockchainStatus === 'CONFIRMED') return loan;
    const input = this.buildLoanApplicationEvidenceInput(loan);
    if (!input) return loan;
    const eventId = `LOAN_SUBMITTED:${input.loanId}`;
    const executeUpdate = async (update: Record<string, unknown>) => {
      try {
        const query: any = this.loans.findOneAndUpdate(
          { id: input.loanId, borrowerId: loan.borrowerId },
          { $set: update },
          { new: true },
        );
        return typeof query?.exec === 'function' ? await query.exec() : query;
      } catch (error) {
        this.logger.error(
          `Unable to persist blockchain mapping for loan ${input.loanId}`,
          error,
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
      return (await executeUpdate(update)) ?? loan;
    } catch (error: unknown) {
      // Never persist a gateway error body: it may include implementation
      // details, endpoints, credentials or an upstream stack trace.
      const failureCode = this.blockchainFailureCode(error);
      this.logger.error(
        `Blockchain evidence recording failed for loan ${input.loanId}: ${failureCode}`,
      );
      return (
        (await executeUpdate({
          blockchainStatus: 'FAILED',
          blockchainEventId: eventId,
          blockchainLastError: failureCode,
        })) ?? loan
      );
    }
  }

  /**
   * Returns the complete borrower-facing snapshot for one loan.
   *
   * The list endpoint is intentionally small, while the detail screen needs
   * the accepted terms, lifecycle dates and the immutable preview snapshot.
   * Always scope this query by borrowerId so a borrower cannot inspect another
   * user's loan by changing the route parameter. Internal scoring, staff
   * identity and core-banking mapping fields are not part of the mobile
   * contract.
   */
  async getBorrowerLoanDetail(borrowerId: string, loanId: string) {
    const query: any = this.loans.findOne({ id: loanId, borrowerId });
    const selectedQuery =
      typeof query?.select === 'function'
        ? query.select(
            '-borrowerId -approvedBy -rejectedBy -aiRiskScore -aiProbabilityOfDefault -aiRiskLevel -aiRecommendation -aiModelVersion -aiScoredAt -aiScoringStatus -fineractLoanId -fineractLoanAccountNo -fineractProvisioningStatus -fineractProvisioningAttemptAt -fineractProvisionedAt -fineractDisbursementStatus -fineractDisbursementAttemptAt -draftCreationFingerprint -blockchainTxId -receivingAccountId',
          )
        : query;
    const loan =
      typeof selectedQuery?.exec === 'function'
        ? await selectedQuery.exec()
        : selectedQuery;

    if (!loan) {
      throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    }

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

    const publicLoan = typeof loan.toJSON === 'function' ? loan.toJSON() : loan;
    return { ...publicLoan, loanProductName };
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

  private reviewListStatuses = [
    'SUBMITTED',
    'CREDIT_ASSESSMENT',
    'APPROVED',
    'REJECTED',
  ];

  private toReviewNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private reviewRating(score: number | null): string | null {
    if (score === null) return null;
    return (
      P2P_CREDIT_BANDS.find(
        (band) => score >= band.minimumScore && score <= band.maximumScore,
      )?.rating ?? null
    );
  }

  private async mapReviewItems(
    loans: any[],
    productNames = new Map<string, string | null>(),
  ): Promise<StaffLoanReviewListItem[]> {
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
      return {
        id: String(loan.id),
        referenceCode: loan.referenceCode ?? null,
        borrower: {
          id: String(loan.borrowerId),
          fullName: user?.fullName ?? '—',
          status: user?.status ?? null,
          ekycStatus: user?.ekycStatus ?? null,
          creditScore,
          creditRating: this.reviewRating(creditScore),
          debtGroup: profile?.debtGroup ?? null,
        },
        amount: this.toReviewNumber(loan.amount) ?? 0,
        currency: loan.currency ?? null,
        termMonths: Number(loan.termMonths ?? 0),
        purpose: loan.purpose ?? '',
        loanProductId: Number(loan.loanProductId),
        product: {
          id: Number(loan.loanProductId),
          name: productNames.get(String(loan.loanProductId)) ?? null,
        },
        status: loan.status,
        aiScoringStatus: loan.aiScoringStatus ?? null,
        aiRiskScore: this.toReviewNumber(loan.aiRiskScore),
        aiProbabilityOfDefault: this.toReviewNumber(
          loan.aiProbabilityOfDefault,
        ),
        aiRiskLevel: loan.aiRiskLevel ?? null,
        aiRecommendation: loan.aiRecommendation ?? null,
        createdAt: loan.createdAt ?? null,
        submittedAt: loan.submittedAt ?? loan.createdAt ?? null,
        reviewReady: isLoanReviewReady(loan),
        reviewedAt: loan.approvedAt ?? loan.rejectedAt ?? null,
      };
    });
  }

  async getReviewableLoans(query?: StaffLoanReviewQueryDto) {
    // Keep the service's old direct-call shape for internal callers while the
    // staff controller always supplies the paginated query DTO.
    if (!query) {
      return this.loans
        .find({ status: LOAN_REVIEWABLE_STATUS })
        .select(
          'borrowerId amount termMonths purpose loanProductId status aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation createdAt',
        )
        .lean()
        .exec();
    }
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const filter: Record<string, any> = {
      status: query.status ? query.status : { $in: this.reviewListStatuses },
    };
    if (query.aiRiskLevel) filter.aiRiskLevel = query.aiRiskLevel;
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
      filter.$or = [
        { id: { $regex: escaped, $options: 'i' } },
        { borrowerId: { $in: matchingUsers.map((user: any) => user.id) } },
      ];
    }
    if (query.creditRating) {
      const band = P2P_CREDIT_BANDS.find(
        (item) => item.rating === query.creditRating,
      );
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
        'id borrowerId amount currency termMonths purpose loanProductId status aiScoringStatus aiRiskScore aiProbabilityOfDefault aiRiskLevel aiRecommendation submittedAt createdAt approvedAt rejectedAt',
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
        .then(() => this.fineract.listLoanProducts())
        .catch(() => [] as FineractLoanProduct[]),
    ]);
    const productNames = new Map(
      products.map((product) => [String(product.id), product.name ?? null]),
    );
    let items = await this.mapReviewItems(loans, productNames);
    if (query.creditRating) {
      items = items.filter(
        (item) => item.borrower.creditRating === query.creditRating,
      );
    }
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
    const totals = await Promise.all(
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
    );
    return Object.fromEntries(totals) as Record<
      (typeof statuses)[number],
      number
    >;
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
    ] = await Promise.all([
      this.mapReviewItems([loan]),
      Promise.resolve()
        .then(() => this.fineract.listLoanProducts())
        .catch(() => [] as FineractLoanProduct[]),
      this.ekycProfiles
        ? this.ekycProfiles
            .findOne({ userId: loan.borrowerId })
            .select('id status citizenIdMasked fullName')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.ekycService
        ? this.ekycService.adminDetailForUser(loan.borrowerId).catch(() => null)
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
        ? this.supportingDocuments.listForStaff(loanId).catch(() => [])
        : Promise.resolve([]),
    ]);
    const item = items[0];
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
            this.toReviewNumber(loan.acceptedPlatformFee) ??
            0,
          totalFees: this.toReviewNumber(acceptedPreview.totalFees),
          totalCost: this.toReviewNumber(acceptedPreview.totalCost),
          totalRepayment: this.toReviewNumber(acceptedPreview.totalRepayment),
          installments: Array.isArray(acceptedPreview.installments)
            ? acceptedPreview.installments
            : [],
        }
      : null;
    return {
      ...item,
      acceptedTerms: {
        principal: item.amount,
        currency: loan.currency ?? item.currency,
        termMonths: item.termMonths,
        annualInterestRate: this.toReviewNumber(loan.annualInterestRate) ?? 0,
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
        platformFee: this.toReviewNumber(loan.acceptedPlatformFee) ?? 0,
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
      creditProfile: {
        score: item.borrower.creditScore,
        rating: item.borrower.creditRating,
        maxLoanAmount:
          P2P_CREDIT_BANDS.find(
            (band) => band.rating === item.borrower.creditRating,
          )?.maxLoanAmount ?? 0,
        debtGroup: item.borrower.debtGroup,
        riskDataAvailable:
          item.borrower.debtGroup == null || item.borrower.debtGroup < 3,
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
        probabilityOfDefault: this.toReviewNumber(loan.aiProbabilityOfDefault),
        riskLevel: loan.aiRiskLevel ?? null,
        recommendation: loan.aiRecommendation ?? null,
        modelVersion: loan.aiModelVersion ?? null,
        scoredAt: loan.aiScoredAt ?? null,
        scoringStatus: loan.aiScoringStatus ?? null,
        scoringFailureCode: loan.aiScoringFailureCode ?? null,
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
      ? await lookup.select('status aiScoringStatus').lean().exec()
      : await lookup;
    if (!existing) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      throw new AppException(ErrorCode.LOAN_ALREADY_REVIEWED);
    }
    if (existing.status !== LOAN_REVIEWABLE_STATUS) {
      throw new AppException(ErrorCode.LOAN_NOT_REVIEWABLE);
    }
    throw new AppException(ErrorCode.LOAN_REVIEW_CONFLICT);
  }

  private async notifyReviewDecision(
    borrowerId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) {
    try {
      await this.notifications.create(
        borrowerId,
        decision === 'APPROVED'
          ? 'Khoản vay đã được duyệt'
          : 'Khoản vay đã bị từ chối',
        decision === 'APPROVED'
          ? 'Khoản vay của bạn đã được nhân viên phê duyệt.'
          : 'Khoản vay của bạn đã bị từ chối. Vui lòng xem lý do trong ứng dụng.',
      );
    } catch (error) {
      this.logger.warn(
        `Unable to notify borrower ${borrowerId} after loan review`,
        error,
      );
    }
  }

  async approveLoan(loanId: string, reviewerId: string) {
    const loan = await this.loans.findOneAndUpdate(
      {
        id: loanId,
        status: LOAN_REVIEWABLE_STATUS,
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
      return this.throwReviewDecisionError(loanId);
    }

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
    } catch (error) {
      this.logger.warn(
        `Unable to write approval audit for loan ${loanId}`,
        error,
      );
    }
    await this.notifyReviewDecision(loan.borrowerId, 'APPROVED');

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
        status: LOAN_REVIEWABLE_STATUS,
      },
      {
        $set: {
          status: 'REJECTED',
          rejectedBy: reviewerId,
          rejectedAt: new Date(),
          rejectionReason: normalizedReason,
        },
      },
      { new: true },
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
    } catch (error) {
      this.logger.warn(
        `Unable to write rejection audit for loan ${loanId}`,
        error,
      );
    }
    await this.notifyReviewDecision(loan.borrowerId, 'REJECTED');

    return loan;
  }

  async openFunding(loanId: string, staffId: string) {
    const loan = await this.loans.findOneAndUpdate(
      // Staff routes receive the public Loan.id. Mongo's _id is an internal
      // persistence identifier and must never be used as the API contract.
      { id: loanId, status: 'APPROVED' },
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
        'id borrowerId amount fundedAmount termMonths purpose loanProductId status aiRiskScore aiRiskLevel aiRecommendation aiProbabilityOfDefault expectedDisbursementDate createdAt acceptedInterestRatePerPeriod productInterestRateFrequencyType annualInterestRate -_id',
      )
      .lean()
      .exec();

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

    return loans
      .map((loan) => {
        // Marketplace consumers use the public UUID to invest. Do not leak
        // or accidentally substitute Mongo's internal _id in this API.
        const publicLoan = { ...loan } as Record<string, any>;
        delete publicLoan._id;
        const amount = Number(loan.amount.toString());
        const fundedAmount = Number(
          loan.fundedAmount ? loan.fundedAmount.toString() : 0,
        );
        return {
          ...publicLoan,
          id: loan.id,
          borrowerName: borrowerMap.get(loan.borrowerId) || 'Người vay ẩn danh',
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
  }
}
