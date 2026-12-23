import { P2P_CREDIT_RATINGS } from '@modules/credit-score/policies/credit-score.policy';
import { Type, Transform } from 'class-transformer';
import {
  IsIn,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { AiInputDiagnostic } from '../loan-ai-input';
import { LOAN_STATUSES } from '@infra/database/schemas/database.enums';
import { LOAN_STATUS_GROUPS, type LoanStatusGroup } from '../loan-status-group';

export const STAFF_LOAN_REVIEW_STATUSES = LOAN_STATUSES;

export const STAFF_LOAN_REVIEW_SCOPES = [
  'ALL',
  'NEEDS_REVIEW',
  'AUTO',
  'ASSISTED',
  'MANUAL',
] as const;

export class StaffLoanReviewQueryDto {
  @IsIn(['APPLICATION', 'PORTFOLIO'])
  @IsOptional()
  lifecycle?: 'APPLICATION' | 'PORTFOLIO';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit = 20;

  @IsString()
  @IsIn(STAFF_LOAN_REVIEW_STATUSES)
  @MaxLength(64)
  @IsOptional()
  status?: string;

  @IsIn(Object.keys(LOAN_STATUS_GROUPS))
  @IsOptional()
  statusGroup?: LoanStatusGroup;

  @IsIn([
    'OVERDUE',
    'DELINQUENT',
    'SERIOUS_DELINQUENT',
    'CRITICAL',
    'DEFAULTED',
  ])
  @IsOptional()
  repaymentStatus?: string;

  @IsIn(['true'])
  @IsOptional()
  reviewReadyOnly?: string;

  @IsIn(['true'])
  @IsOptional()
  overdueOnly?: string;

  @IsIn(['true'])
  @IsOptional()
  servicingOverdueOnly?: string;

  @IsIn(['true'])
  @IsOptional()
  upcomingDueOnly?: string;

  @IsIn(['true'])
  @IsOptional()
  exactStatusOnly?: string;

  @IsIn(['3'])
  @IsOptional()
  fundingDeadlineDays?: string;

  @IsIn(STAFF_LOAN_REVIEW_SCOPES)
  @IsOptional()
  reviewScope?: (typeof STAFF_LOAN_REVIEW_SCOPES)[number];

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  @IsOptional()
  aiRiskLevel?: string;

  @IsIn(P2P_CREDIT_RATINGS)
  @IsOptional()
  creditRating?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  loanProductId?: number;

  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @IsDateString()
  @IsOptional()
  toDate?: string;

  @IsIn(['submittedAt', 'amount', 'aiRiskScore', 'status'])
  @IsOptional()
  sortBy?: 'submittedAt' | 'amount' | 'aiRiskScore' | 'status';

  @IsIn(['asc', 'desc'])
  @IsOptional()
  sortOrder?: 'asc' | 'desc';
}

export class RejectLoanDto {
  @IsString()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : (value as unknown),
  )
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}

export interface StaffLoanReviewListItem {
  id: string;
  referenceCode: string | null;
  borrower: {
    id: string;
    fullName: string;
    status: string | null;
    ekycStatus: string | null;
    creditScore: number | null;
    creditRating: string | null;
    debtGroup: number | null;
  };
  amount: number;
  currency: string | null;
  termMonths: number;
  purpose: string;
  loanProductId: number;
  repaymentType: 'BULLET' | 'INSTALLMENT';
  product: { id: number; name: string | null };
  status: string;
  applicationStep?:
    'DRAFT' | 'CONFIRMATION' | 'SIGNATURE' | 'RECEIVED' | 'REVIEW' | null;
  rescheduleCount?: number;
  fundingStartedAt?: Date | null;
  cancellationReason: string | null;
  contractFlowVersion?: number;
  applicationConsentAt?: Date | null;
  signingStatus?: string | null;
  applicationSignatureStatus: 'PENDING' | 'SIGNED';
  aiScoringStatus: string | null;
  aiRiskScore: number | null;
  aiProbabilityOfDefault: number | null;
  aiRiskLevel: string | null;
  aiRecommendation: string | null;
  createdAt: Date | null;
  submittedAt: Date | null;
  reviewReady: boolean;
  reviewedAt: Date | null;
  decisionMode: 'AUTO' | 'ASSISTED' | 'MANUAL' | null;
  decisionOutcome: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  decisionSource: 'SYSTEM_POLICY' | 'STAFF' | null;
  decisionReasons: string[];
  requiresHumanDecision: boolean;
  disbursement: StaffLoanDisbursementSummary;
}

export interface StaffLoanDisbursementSummary {
  decisionMode: 'AUTO' | 'MANUAL' | null;
  approvalStatus: 'PENDING' | 'AUTO_APPROVED' | 'MANUALLY_APPROVED' | null;
  status:
    | 'PENDING'
    | 'PROCESSING'
    | 'COMPLETED'
    | 'FAILED'
    | 'RECONCILIATION_REQUIRED'
    | null;
  operationalStatus:
    | 'FUNDING'
    | 'FUNDED'
    | 'FINALIZING_AGREEMENT'
    | 'DISBURSING'
    | 'DISBURSEMENT_FAILED'
    | 'RECONCILIATION_REQUIRED'
    | 'ACTIVE';
  amount: number;
  thresholdSnapshot: number | null;
  policyVersion: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  autoApprovedAt: Date | null;
  decisionEvaluatedAt: Date | null;
  startedAt: Date | null;
  disbursedAt: Date | null;
  failureCode: string | null;
  lastAttemptAt: Date | null;
  failureStage: 'PAYOUT' | 'CORE_DISBURSEMENT' | 'CORE_PROVISIONING' | null;
  orchestrationStatus: string | null;
  orchestrationStep: string | null;
  orchestrationAttemptAt: Date | null;
  orchestrationRetryCount: number;
  orchestrationFailureCode: string | null;
  canApprove: boolean;
  canRetry: boolean;
  guards: {
    fullyFunded: boolean;
    finalAgreementFinalized: boolean;
    borrowerSignatureExists: boolean;
    investorAcceptancesComplete: boolean;
    committedInvestmentAmount: number;
    custodyAmount: number;
    custodyBackingValid: boolean;
    settlementBackingValid: boolean;
    borrowerSavingsAccountExists: boolean;
    ready: boolean;
  };
}

export interface StaffLoanReviewDetail extends StaffLoanReviewListItem {
  funding: Awaited<
    ReturnType<
      import('../funding-lifecycle.service').FundingLifecycleService['staffSummary']
    >
  > | null;
  servicing: {
    source: string;
    repaymentStatus: string | null;
    overdueDays: number | null;
    overdueTier: string | null;
    defaultedAt: Date | null;
    overduePrincipal: number | null;
    unpaidDueInterest: number | null;
    penaltyOutstanding: number | null;
    stopNormalInterestAtDefault: boolean | null;
    stopPenaltyAtDefault: boolean | null;
  };
  capacity: import('../borrowing-capacity.service').BorrowingCapacity | null;
  disbursement: StaffLoanDisbursementSummary;
  acceptedTerms: {
    principal: number;
    currency: string | null;
    termMonths: number;
    repaymentType: 'BULLET' | 'INSTALLMENT';
    annualInterestRate: number | null;
    interestRatePerPeriod: number | null;
    repaymentEvery: number | null;
    repaymentFrequencyType: string | null;
    interestRateFrequencyType: string | null;
    interestType: string | null;
    amortizationType: string | null;
    expectedNumberOfRepayments: number | null;
    expectedDisbursementDate: Date | null;
    purpose: string;
    platformFee: number | null;
  };
  actualDisbursementDate: Date | null;
  creditProfile: {
    score: number | null;
    rating: string | null;
    maxLoanAmount: number;
    debtGroup: number | null;
    riskDataAvailable: boolean;
  };
  product: { id: number; name: string | null };
  borrowerProfile: {
    phoneNumber: string | null;
    email: string | null;
    dateOfBirth: Date | null;
    address: string | null;
    employmentStatus: string | null;
    employerName: string | null;
    monthlyIncome: number | null;
  };
  ekyc: {
    profileId: string | null;
    status: string | null;
    maskedCitizenId: string | null;
    fullName: string | null;
    approvedAt: Date | null;
    livenessPassed: boolean | null;
    faceMatchScore: number | null;
    images: Array<{ side: string; url: string }>;
  };
  supportingDocuments: Array<{
    id: string;
    loanId: string;
    borrowerId: string;
    documentType: 'PURPOSE_SUPPORTING_DOCUMENT';
    originalFileName: string;
    mimeType: string;
    sizeBytes: number;
    status: 'UPLOADED' | 'DELETED';
    uploadedAt: Date | null;
    deletedAt: Date | null;
    viewUrl: string | null;
  }>;
  aiAssessment: {
    score: number | null;
    probabilityOfDefault: number | null;
    riskLevel: string | null;
    recommendation: string | null;
    modelVersion: string | null;
    scoredAt: Date | null;
    scoringStatus: string | null;
    scoringFailureCode: string | null;
    scoringFailureCategory: string | null;
    missingInputs: AiInputDiagnostic[];
    predictedStatus: 0 | 1 | null;
  };
  repaymentPreview: {
    source: 'FINERACT';
    fingerprint: string | null;
    totalPrincipal: number | null;
    totalInterest: number | null;
    platformFee: number | null;
    totalFees: number | null;
    totalCost: number | null;
    totalRepayment: number | null;
    installments: Array<{
      installmentNumber: number;
      dueDate: Date | string | null;
      principal: number;
      interest: number;
      total: number;
    }>;
  } | null;
  repaymentSummary: {
    source: 'FINERACT' | 'UNAVAILABLE';
    repaymentType: 'BULLET' | 'INSTALLMENT';
    totalPrincipal: number;
    totalInterest: number | null;
    totalRepayment: number | null;
    totalPaid: number;
    principalPaid: number;
    interestPaid: number;
    remainingPrincipal: number;
    remainingTotal: number | null;
    nextInstallment: {
      installmentNumber: number;
      dueDate: string | null;
      principalDue: number;
      interestDue: number;
      totalDue: number;
    } | null;
    installments: Array<{
      installmentNumber: number;
      dueDate: string | null;
      principalDue: number;
      interestDue: number;
      totalDue: number;
      totalPaid: number;
      remainingTotal: number;
      status: string;
      displayStatus?: string;
      feesDue?: number | null;
      penaltyDue?: number | null;
    }>;
    history: Array<{
      id: string;
      installmentNumber: number | null;
      amount: number;
      principalAmount: number;
      interestAmount: number;
      status: string;
      allocationStatus: string | null;
      completedAt: Date | null;
    }>;
    distributions: Array<{
      id: string;
      investmentId: string | null;
      amount: number;
      principalAmount: number;
      interestAmount: number;
      status: string;
      completedAt: Date | null;
    }>;
  };
  decision: {
    approvedBy: string | null;
    approvedByName: string | null;
    approvedAt: Date | null;
    rejectedBy: string | null;
    rejectedByName: string | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
    mode: 'AUTO' | 'ASSISTED' | 'MANUAL' | null;
    outcome: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
    source: 'SYSTEM_POLICY' | 'STAFF' | null;
    reasons: string[];
    policyVersion: string | null;
    policySnapshot: Record<string, unknown> | null;
    evaluatedAt: Date | null;
    decidedAt: Date | null;
    requiresHumanDecision: boolean;
  };
  blockchain: {
    status: string | null;
    eventId: string | null;
    transactionId: string | null;
    blockNumber: string | null;
    recordedAt: Date | null;
  };
  timeline: Array<{
    event:
      | 'SUBMITTED'
      | 'AI_SCORING_COMPLETED'
      | 'BLOCKCHAIN_EVIDENCE_RECORDED'
      | 'APPROVED'
      | 'REJECTED';
    occurredAt: Date;
  }>;
}
