import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  LOAN_APPLICATION_STEPS,
  LOAN_STATUSES,
  type LoanApplicationStep,
} from '@infra/database/schemas/database.enums';
import type { LoanStatus } from '@infra/database/schemas/database.enums';
import type {
  OverdueConfiguration,
  OverdueRepaymentStatus,
} from '@modules/system-settings/overdue-policy.types';
import {
  PublicDocument,
  configureSchema,
} from '@infra/database/schemas/base/base.schema';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '@common/utils/id-generator';
import {
  AI_LOAN_INTENTS,
  type AiLoanIntent,
} from '../loan-risk-prediction.constants';
import type { AiInputDiagnostic, LoanAiInputSnapshot } from '../loan-ai-input';
import {
  LOAN_DECISION_MODES,
  LOAN_DECISION_OUTCOMES,
  LOAN_DECISION_SOURCES,
  type LoanDecisionMode,
  type LoanDecisionOutcome,
  type LoanDecisionSource,
} from '../loan-decision.policy';
import {
  DISBURSEMENT_APPROVAL_STATUSES,
  DISBURSEMENT_DECISION_MODES,
  DISBURSEMENT_STATUSES,
  type DisbursementApprovalStatus,
  type DisbursementDecisionMode,
  type DisbursementStatus,
} from '../loan-disbursement.policy';

/** Statuses for which a final application fingerprint remains idempotent. */
export const LOAN_ACTIVE_APPLICATION_STATUSES = [
  'APPLICATION',
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'OVERDUE',
] as const;

export const LOAN_REPAYMENT_TYPES = ['BULLET', 'INSTALLMENT'] as const;
export type LoanRepaymentType = (typeof LOAN_REPAYMENT_TYPES)[number];

export const LOAN_OVERDUE_TYPES = [
  'INSTALLMENT_OVERDUE',
  'LOAN_MATURITY_OVERDUE',
  'DEFAULTED',
] as const;
export type LoanOverdueType = (typeof LOAN_OVERDUE_TYPES)[number];

export interface DefaultDebtSnapshot {
  defaultedAt: Date;
  dpdAtDefault?: number;
  principalOutstanding: number;
  normalInterestOutstanding: number;
  overdueInterestOutstanding: number;
  penaltyOutstanding: number;
  unpaidFees: number;
  /** Canonical borrower-facing components; legacy fields remain for compatibility. */
  interestOutstanding?: number;
  accumulatedPenaltyUntilDefault?: number;
  feeOutstanding?: number;
  totalOutstanding?: number;
  totalDebtAtDefault: number;
  policyRevision?: number;
}

@Schema({ collection: 'loans', timestamps: true })
export class Loan extends PublicDocument {
  @Prop({
    default: () => generateCanonicalId('loan'),
    index: true,
    required: true,
    unique: true,
  })
  id!: string;

  @Prop({
    default: () => generateReferenceCode('LN'),
    index: true,
    sparse: true,
    type: String,
    unique: true,
  })
  referenceCode!: string | null;

  /** Optional seed/demo classification kept separate from the public loan number. */
  @Prop({ default: null, index: true, type: String })
  demoCase!: string | null;

  @Prop({ index: true, required: true })
  borrowerId!: string;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  amount!: Types.Decimal128;

  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  fundedAmount!: Types.Decimal128;

  /** Funding allocations claimed in Mongo before the external transfer settles. */
  @Prop({
    default: () => Types.Decimal128.fromString('0.00'),
    type: SchemaTypes.Decimal128,
  })
  reservedFundingAmount!: Types.Decimal128;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  outstandingPrincipal!: Types.Decimal128;

  /** Atomic borrower repayment/payoff operation lease; Fineract remains the financial source of truth. */
  @Prop({ default: null, index: true, type: String })
  repaymentOperationKey!: string | null;

  @Prop({ default: null, type: Date })
  repaymentOperationAt!: Date | null;

  /** Prevents two live investor-initiated early settlement proposals for one loan. */
  @Prop({ default: null, index: true, type: String })
  investorSettlementRequestId!: string | null;

  @Prop({ default: null, type: Date })
  investorSettlementRequestAt!: Date | null;

  @Prop({ required: true, type: SchemaTypes.Decimal128 })
  annualInterestRate!: Types.Decimal128;

  @Prop({ required: true })
  termMonths!: number;

  /** Product-derived repayment mode. It is immutable once the loan is ACTIVE. */
  @Prop({
    default: 'INSTALLMENT',
    enum: LOAN_REPAYMENT_TYPES,
    type: String,
  })
  repaymentType!: LoanRepaymentType;

  @Prop({ required: true, type: Number })
  loanProductId!: number;

  @Prop({ default: null, type: Date })
  expectedDisbursementDate!: Date | null;

  /** Authoritative date returned by Fineract after real disbursement. */
  @Prop({ default: null, type: Date })
  actualDisbursementDate!: Date | null;

  /** Frozen at initial disbursement; servicing maturity must never replace it. */
  @Prop({ default: null, type: SchemaTypes.Mixed })
  originalTermSnapshot!:
    import('../loan-original-term').OriginalTermSnapshot | null;

  @Prop({ default: null, type: String })
  receivingAccountId!: string | null;

  @Prop({ default: '', trim: true, type: String })
  purpose!: string;

  /** Explicit taxonomy used by the per-loan AI risk model; never inferred from purpose text. */
  @Prop({ default: null, enum: [...AI_LOAN_INTENTS, null], type: String })
  loanIntent!: AiLoanIntent | null;

  @Prop({
    default: 'APPLICATION',
    enum: LOAN_STATUSES,
    index: true,
    type: String,
  })
  status!: LoanStatus;

  @Prop({ default: null, enum: LOAN_APPLICATION_STEPS, type: String })
  applicationStep!: LoanApplicationStep | null;

  /** Open reschedule workflow, cleared after rejection/cancellation/application. */
  @Prop({ default: null, index: true, type: String })
  activeRescheduleRequestId!: string | null;

  /** Count of applied repayment reschedules. */
  @Prop({ default: 0, min: 0, type: Number })
  rescheduleCount!: number;

  @Prop({ default: null, type: Date })
  lastRescheduledAt!: Date | null;

  /** Idempotency marker for the last schedule applied by the reschedule worker. */
  @Prop({ default: null, index: true, type: String })
  lastRescheduleRequestId!: string | null;

  /** Collections status is independent of Fineract's canonical loan lifecycle. */
  @Prop({ default: null, index: true, type: String })
  repaymentStatus!: OverdueRepaymentStatus | null;

  /** Collections semantic, kept separate from the risk tier status above. */
  @Prop({
    default: null,
    enum: [...LOAN_OVERDUE_TYPES, null],
    index: true,
    type: String,
  })
  overdueType!: LoanOverdueType | null;

  /** Immutable transition marker for the first DEFAULTED observation. */
  @Prop({ default: null, index: true, type: Date })
  defaultedAt!: Date | null;

  /** Debt frozen at default; Fineract remains authoritative for live payoff. */
  @Prop({ default: null, type: SchemaTypes.Mixed })
  defaultDebtSnapshot!: DefaultDebtSnapshot | null;

  @Prop({ default: 0, type: Number })
  overdueDays!: number;

  /** Fresh Fineract-derived next unpaid installment used by staff monitoring. */
  @Prop({ default: null, type: Date })
  nextInstallmentDueAt!: Date | null;

  @Prop({ default: null, type: Date })
  servicingScheduleSyncedAt!: Date | null;

  @Prop({ default: null, type: Boolean })
  servicingScheduleAvailable!: boolean | null;

  @Prop({ type: Object, default: null })
  servicingSummary!: Record<string, unknown> | null;

  @Prop({ default: null, type: String })
  overdueTierId!: string | null;

  @Prop({ default: null, type: String })
  penaltyRuleVersion!: string | null;

  @Prop({ default: null, type: String })
  legalPolicyVersion!: string | null;

  @Prop({ default: null, type: String })
  creditPenaltyRuleVersion!: string | null;

  @Prop({ default: null, type: Date })
  overdueAccrualEffectiveAt!: Date | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  overduePolicySnapshot!: OverdueConfiguration | null;

  @Prop({ default: null, type: String })
  blockchainTxId!: string | null;

  /** Immutable audit evidence state; never a financial/source-of-truth state. */
  @Prop({
    default: 'NOT_RECORDED',
    enum: ['NOT_RECORDED', 'PENDING', 'CONFIRMED', 'FAILED', 'SKIPPED'],
    type: String,
  })
  blockchainStatus!:
    'NOT_RECORDED' | 'PENDING' | 'CONFIRMED' | 'FAILED' | 'SKIPPED';

  @Prop({ default: null, type: String })
  blockchainEventId!: string | null;

  @Prop({ default: null, type: String })
  blockchainBlockNumber!: string | null;

  @Prop({ default: null, type: Date })
  blockchainRecordedAt!: Date | null;

  @Prop({ default: null, type: String })
  blockchainLastError!: string | null;

  @Prop({ default: null, type: Date })
  submittedAt!: Date | null;

  @Prop({ default: null, type: Date })
  termsSnapshottedAt!: Date | null;

  /** Canonical stateless preview fingerprint used to make final draft creation idempotent. */
  @Prop({ default: null, index: true, type: String })
  draftCreationFingerprint!: string | null;

  /** Fineract-backed preview captured while the borrower is still reviewing a draft. */
  @Prop({ default: null, type: SchemaTypes.Mixed })
  draftRepaymentPreview!: Record<string, unknown> | null;

  /** Fast ownership-safe projection of the authoritative application Contract evidence. */
  @Prop({ default: null, type: String })
  currentApplicationContractId!: string | null;

  @Prop({ type: Number, enum: [1, 2], default: 1 })
  contractFlowVersion!: number;

  @Prop({ type: Date, default: null })
  applicationConsentAt!: Date | null;

  @Prop({
    type: String,
    default: null,
    enum: ['PENDING', 'SIGNED', 'EXPIRED', 'DECLINED'],
  })
  signingStatus!: 'PENDING' | 'SIGNED' | 'EXPIRED' | 'DECLINED' | null;

  @Prop({ default: null, type: Number })
  currentApplicationContractVersion!: number | null;

  @Prop({ default: 'PENDING', enum: ['PENDING', 'SIGNED'], type: String })
  applicationSignatureStatus!: 'PENDING' | 'SIGNED';

  @Prop({ default: null, type: String })
  signedApplicationContractHash!: string | null;

  @Prop({ default: null, type: Date })
  applicationContractSignedAt!: Date | null;

  @Prop({ default: null, type: Date })
  approvedAt!: Date | null;

  /** Deadline snapshot captured when this loan first enters FUNDING. */
  @Prop({ default: null, type: Date, index: true })
  fundingStartedAt!: Date | null;

  /** Timestamp at which the loan reached 100% funding. */
  @Prop({ default: null, type: Date, index: true })
  fundedAt!: Date | null;

  @Prop({ default: null, type: Date, index: true })
  fundingExpiresAt!: Date | null;

  @Prop({ default: 30, min: 1, max: 365, type: Number })
  fundingDurationDays!: number;

  @Prop({
    default: null,
    enum: [
      'FUNDING_EXPIRED',
      'ADMIN_CANCELLED',
      'SYSTEM_CANCELLED',
      'SIGNING_EXPIRED',
      'SIGNING_DECLINED',
    ],
    type: String,
  })
  cancellationReason!:
    | 'FUNDING_EXPIRED'
    | 'ADMIN_CANCELLED'
    | 'SYSTEM_CANCELLED'
    | 'SIGNING_EXPIRED'
    | 'SIGNING_DECLINED'
    | null;

  @Prop({ default: null, type: Date })
  cancelledAt!: Date | null;

  @Prop({ default: null, type: String })
  cancelledBy!: string | null;

  @Prop({ default: null, type: String })
  cancellationNote!: string | null;

  @Prop({ default: null, index: true, type: String })
  refundBatchId!: string | null;

  @Prop({ default: null, type: Date })
  refundStartedAt!: Date | null;

  @Prop({ default: null, type: Date })
  fundingThreeDayNoticeSentAt!: Date | null;

  @Prop({ default: null, type: Date })
  fundingOneDayNoticeSentAt!: Date | null;

  @Prop({ default: [], type: [SchemaTypes.Mixed] })
  fundingExtensionHistory!: Array<{
    oldExpiresAt: Date;
    additionalDays: number;
    newExpiresAt: Date;
    staffId: string;
    reason: string;
    createdAt: Date;
  }>;

  /** Last time the auto-invest worker evaluated this funding loan. */
  @Prop({ default: null, index: true, type: Date })
  autoInvestLastScannedAt!: Date | null;

  @Prop({ default: null, type: String })
  approvedBy!: string | null;

  @Prop({ default: null, type: Date })
  rejectedAt!: Date | null;

  @Prop({ default: null, type: String })
  rejectedBy!: string | null;

  @Prop({ default: null, type: String })
  rejectionReason!: string | null;

  /** Immutable operational decision snapshot, separate from Loan.status. */
  @Prop({ default: null, enum: LOAN_DECISION_MODES, type: String })
  decisionMode!: LoanDecisionMode | null;

  @Prop({ default: 'PENDING', enum: LOAN_DECISION_OUTCOMES, type: String })
  decisionOutcome!: LoanDecisionOutcome;

  @Prop({ default: null, enum: LOAN_DECISION_SOURCES, type: String })
  decisionSource!: LoanDecisionSource | null;

  @Prop({ default: [], type: [String] })
  decisionReasons!: string[];

  @Prop({ default: null, type: String })
  decisionPolicyVersion!: string | null;

  @Prop({ default: null, type: SchemaTypes.Mixed })
  decisionPolicySnapshot!: Record<string, unknown> | null;

  @Prop({ default: null, type: Date })
  decisionEvaluatedAt!: Date | null;

  @Prop({ default: null, type: Date })
  decisionDecidedAt!: Date | null;

  @Prop({ default: false, index: true, type: Boolean })
  requiresHumanDecision!: boolean;

  /** Operational disbursement decision; intentionally separate from credit decision fields. */
  @Prop({ default: null, enum: DISBURSEMENT_DECISION_MODES, type: String })
  disbursementDecisionMode!: DisbursementDecisionMode | null;

  @Prop({
    default: null,
    enum: DISBURSEMENT_APPROVAL_STATUSES,
    type: String,
  })
  disbursementApprovalStatus!: DisbursementApprovalStatus | null;

  @Prop({
    default: null,
    enum: DISBURSEMENT_STATUSES,
    index: true,
    type: String,
  })
  disbursementStatus!: DisbursementStatus | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  disbursementThresholdSnapshot!: Types.Decimal128 | null;

  @Prop({ default: null, type: String })
  disbursementPolicyVersion!: string | null;

  @Prop({ default: null, type: String })
  disbursementApprovedBy!: string | null;

  @Prop({ default: null, type: Date })
  disbursementApprovedAt!: Date | null;

  @Prop({ default: null, type: Date })
  disbursementAutoApprovedAt!: Date | null;

  @Prop({ default: null, type: Date })
  disbursementDecisionEvaluatedAt!: Date | null;

  @Prop({ default: null, type: Date })
  disbursementStartedAt!: Date | null;

  @Prop({ default: null, type: Date })
  disbursedAt!: Date | null;

  /** Timestamp at which the funded loan became active after payout. */
  @Prop({ default: null, type: Date })
  activatedAt!: Date | null;

  /** Safe category/code only; provider error details never enter this field. */
  @Prop({ default: null, type: String })
  disbursementFailureCode!: string | null;

  @Prop({ default: null, type: Date })
  disbursementLastAttemptAt!: Date | null;

  @Prop({
    default: null,
    enum: [
      'PENDING',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
      'RECONCILIATION_REQUIRED',
    ],
    index: true,
    type: String,
  })
  fundedOrchestrationStatus!: string | null;

  @Prop({ default: null, type: String })
  fundedOrchestrationStep!: string | null;

  @Prop({ default: null, type: Date })
  fundedOrchestrationAttemptAt!: Date | null;

  @Prop({ default: 0, type: Number })
  fundedOrchestrationRetryCount!: number;

  @Prop({ default: null, type: String })
  fundedOrchestrationFailureCode!: string | null;

  @Prop({ default: null, type: Date })
  settledAt!: Date | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  acceptedInterestRatePerPeriod!: Types.Decimal128;

  @Prop({
    default: Types.Decimal128.fromString('0'),
    type: SchemaTypes.Decimal128,
  })
  acceptedPlatformFee!: Types.Decimal128;

  @Prop({ default: null, type: Number })
  platformFeePolicyVersion!: number | null;

  @Prop({ type: SchemaTypes.Mixed, default: null })
  earlySettlementPolicySnapshot!:
    import('../early-settlement.policy').EarlySettlementPolicySnapshot | null;

  @Prop({ default: null, type: String })
  platformFeeTierId!: string | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  platformFeePercentage!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  platformFeeFixedAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  platformFeeMin!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  platformFeeMax!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  grossPrincipal!: Types.Decimal128 | null;

  @Prop({ default: null, type: SchemaTypes.Decimal128 })
  netDisbursementAmount!: Types.Decimal128 | null;

  @Prop({ default: null, type: String })
  productInterestRateFrequencyType!: string;

  @Prop({ default: null, type: String })
  productAmortizationType!: string;

  @Prop({ default: null, type: String })
  productInterestType!: string;

  @Prop({ default: null, type: Number })
  productRepaymentEvery!: number;

  @Prop({ default: null, type: String })
  productRepaymentFrequencyType!: string;

  @Prop({ default: null, type: Number })
  expectedNumberOfRepayments!: number;

  @Prop({ default: null, type: String })
  currency!: string | null;

  @Prop({ default: null, type: Number })
  aiRiskScore!: number | null;

  @Prop({ default: null, type: Number })
  aiProbabilityOfDefault!: number | null;

  @Prop({ default: null, type: String })
  aiRiskLevel!: string | null;

  @Prop({ default: null, type: String })
  aiRecommendation!: string | null;

  @Prop({ default: null, type: String })
  aiModelVersion!: string | null;

  @Prop({ default: null, type: Date })
  aiScoredAt!: Date | null;

  @Prop({ default: null, type: String })
  aiScoringStatus!: string | null;

  /** Sanitized failure category only; raw provider errors are never persisted. */
  @Prop({ default: null, type: String })
  aiScoringFailureCode!: string | null;

  /** Coarse retry classification used by the recovery worker. */
  @Prop({ default: null, type: String })
  aiScoringFailureCategory!: string | null;

  /** Number of scoring attempts for the current assessment. */
  @Prop({ default: 0, type: Number })
  aiScoringAttemptCount!: number;

  /** Timestamp of the latest claim, used to recover crashed workers. */
  @Prop({ default: null, type: Date })
  aiScoringLastAttemptAt!: Date | null;

  /** Earliest time at which a transient failure may be retried. */
  @Prop({ default: null, type: Date, index: true })
  aiScoringNextRetryAt!: Date | null;

  /** Safe field-level diagnostics for an incomplete model input. */
  @Prop({ default: [], type: SchemaTypes.Mixed })
  aiScoringMissingInputs!: AiInputDiagnostic[];

  /** Internal, immutable-on-success input/provenance evidence for the current AI assessment. */
  @Prop({ default: null, select: false, type: SchemaTypes.Mixed })
  aiInputSnapshot!: LoanAiInputSnapshot | null;

  /** SHA-256 of the canonical AI input snapshot; never an API secret. */
  @Prop({ default: null, select: false, type: String })
  aiInputHash!: string | null;

  /** Technical model flag (default-risk classification), never a loan decision. */
  @Prop({ default: null, enum: [0, 1, null], type: Number })
  aiPredictedStatus!: 0 | 1 | null;

  /** Immutable Fineract schedule snapshot accepted at borrower submission. */
  @Prop({ default: null, type: SchemaTypes.Mixed })
  acceptedRepaymentPreview!: Record<string, unknown> | null;

  @Prop({ default: null, type: String })
  fineractLoanId!: string | null;

  @Prop({ default: null, type: String })
  fineractLoanAccountNo!: string | null;

  @Prop({ default: null, type: String })
  fineractProvisioningStatus!: string | null;

  @Prop({ default: null, type: Date })
  fineractProvisioningAttemptAt!: Date | null;

  @Prop({ default: null, type: Date })
  fineractProvisionedAt!: Date | null;

  @Prop({ default: null, type: String })
  fineractDisbursementStatus!: string | null;

  @Prop({ default: null, type: Date })
  fineractDisbursementAttemptAt!: Date | null;

  @Prop({ default: null, type: String })
  fineractPayoutStatus!: string | null;

  @Prop({ default: null, type: Date })
  fineractPayoutAttemptAt!: Date | null;
}
export const LoanSchema = configureSchema(SchemaFactory.createForClass(Loan));
LoanSchema.index({ borrowerId: 1, status: 1, createdAt: -1 });
LoanSchema.index({ borrowerId: 1, repaymentStatus: 1, status: 1 });
LoanSchema.index({ borrowerId: 1, createdAt: -1 });
LoanSchema.index({ borrowerId: 1, actualDisbursementDate: 1 });
LoanSchema.index({ status: 1, createdAt: -1 });
LoanSchema.index({
  status: 1,
  servicingScheduleAvailable: 1,
  servicingScheduleSyncedAt: 1,
  nextInstallmentDueAt: 1,
});
LoanSchema.index({ status: 1, autoInvestLastScannedAt: 1, id: 1 });
LoanSchema.index({
  status: 1,
  aiScoringStatus: 1,
  aiScoringNextRetryAt: 1,
  aiScoringAttemptCount: 1,
});
LoanSchema.index(
  { fineractLoanId: 1 },
  {
    partialFilterExpression: { fineractLoanId: { $type: 'string' } },
    unique: true,
  },
);
LoanSchema.index(
  { borrowerId: 1, draftCreationFingerprint: 1 },
  {
    // The preview fingerprint is an idempotency key for an active create
    // request, not a permanent business key. Once an application reaches a
    // terminal/review state, a borrower must be able to submit a new attempt
    // with the same terms and therefore the same preview fingerprint.
    partialFilterExpression: {
      draftCreationFingerprint: { $type: 'string' },
      status: { $in: LOAN_ACTIVE_APPLICATION_STATUSES },
    },
    unique: true,
  },
);
