import type { CreditRating } from "@/lib/credit-ratings";
import type { ContractSigning, SigningStatus } from "@/features/oversight/types";
export interface StaffFunding {
 startedAt: string | null; deadline: string | null; durationDays: number; targetAmount: number | null; fundedAmount: number | null;
 remainingAmount: number | null; percentage: number | null; investorCount: number; status: string; cancellationReason: string | null; refundBatchId: string | null;
 canExtend: boolean; canCancel: boolean;
 refund: { id: string; status: string; totalAmount: number | null; refundedAmount: number | null; pendingAmount: number | null; failedAmount: number | null;
 totalItems: number; completedItems: number; failedItems: number; canRetry: boolean } | null;
}
export interface StaffServicing {
 source: string; repaymentStatus: string | null; overdueDays: number | null; overdueTier: string | null; defaultedAt: string | null;
 overduePrincipal: number | null; unpaidDueInterest: number | null; penaltyOutstanding: number | null;
 stopNormalInterestAtDefault: boolean | null; stopPenaltyAtDefault: boolean | null;
}
import type { BorrowingCapacity } from "@/components/cards/borrowing-capacity-card";
export interface LoanReviewItem {
  id: string;
  referenceCode?: string | null;
  borrower: {
    id: string;
    fullName: string;
    status: string | null;
    ekycStatus: string | null;
    creditScore: number | null;
    creditRating: CreditRating | null;
    debtGroup: number | null;
  };
  amount: number;
  currency: string | null;
  termMonths: number;
  purpose: string;
  loanProductId: number;
  repaymentType?: "BULLET" | "INSTALLMENT";
  product: { id: number; name: string | null };
  status: string;
  applicationStep?: "DRAFT" | "SIGNATURE" | "RECEIVED" | "REVIEW" | null;
  fundingStartedAt?: string | null;
  rescheduleCount?: number;
  cancellationReason: string | null;
  applicationSignatureStatus: "PENDING" | "SIGNED";
  contractFlowVersion?: number;
  applicationConsentAt?: string | null;
  signingStatus?: SigningStatus | null;
  aiScoringStatus: string | null;
  aiRiskScore: number | null;
  aiProbabilityOfDefault: number | null;
  aiRiskLevel: string | null;
  aiRecommendation: string | null;
  createdAt: string | null;
  submittedAt: string | null;
  reviewReady: boolean;
  reviewedAt: string | null;
  decisionMode: "AUTO" | "ASSISTED" | "MANUAL" | null;
  decisionOutcome: "PENDING" | "APPROVED" | "REJECTED" | null;
  decisionSource: "SYSTEM_POLICY" | "STAFF" | null;
  decisionReasons: string[];
  requiresHumanDecision: boolean;
  disbursement: LoanDisbursementSummary;
}

export interface LoanDisbursementSummary {
  decisionMode: "AUTO" | "MANUAL" | null;
  approvalStatus: "PENDING" | "AUTO_APPROVED" | "MANUALLY_APPROVED" | null;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "RECONCILIATION_REQUIRED" | null;
  operationalStatus: "FUNDING" | "FUNDED" | "FINALIZING_AGREEMENT" | "DISBURSING" | "DISBURSEMENT_FAILED" | "RECONCILIATION_REQUIRED" | "ACTIVE";
  amount: number;
  thresholdSnapshot: number | null;
  policyVersion: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  autoApprovedAt: string | null;
  decisionEvaluatedAt: string | null;
  startedAt: string | null;
  disbursedAt: string | null;
  failureCode: string | null;
  lastAttemptAt: string | null;
  failureStage: "PAYOUT" | "CORE_DISBURSEMENT" | "CORE_PROVISIONING" | null;
  orchestrationStatus: string | null;
  orchestrationStep: string | null;
  orchestrationAttemptAt: string | null;
  orchestrationRetryCount: number;
  orchestrationFailureCode: string | null;
  canApprove: boolean;
  canRetry: boolean;
  guards: {
    fullyFunded: boolean;
    finalAgreementFinalized: boolean;
    borrowerSignatureExists: boolean;
    investorAcceptancesComplete: boolean;
    settlementBackingValid: boolean;
    borrowerSavingsAccountExists: boolean;
    ready: boolean;
  };
}

export interface LoanReviewListResponse {
  items: LoanReviewItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  productOptions: Array<{ id: number; name: string }>;
}

export type LoanReviewSummary = {
  total?: number;
  needsHumanReview: number;
  APPLICATION: number;
  FUNDING: number;
  FUNDED: number;
  ACTIVE: number;
  OVERDUE: number;
  COMPLETED: number;
  STOPPED: number;
};

export interface LoanReviewDetail extends LoanReviewItem {
  signing?: ContractSigning | null;
  funding: StaffFunding | null;
  servicing: StaffServicing;
  capacity: BorrowingCapacity | null;
  acceptedTerms: {
    principal: number;
    currency: string | null;
    termMonths: number;
    repaymentType: "BULLET" | "INSTALLMENT";
    annualInterestRate: number | null;
    interestRatePerPeriod: number | null;
    repaymentEvery: number | null;
    repaymentFrequencyType: string | null;
    interestRateFrequencyType: string | null;
    interestType: string | null;
    amortizationType: string | null;
    expectedNumberOfRepayments: number | null;
    expectedDisbursementDate: string | null;
    purpose: string;
    platformFee: number | null;
  };
  product: { id: number; name: string | null };
  actualDisbursementDate: string | null;
  creditProfile: {
    score: number | null;
    rating: string | null;
    maxLoanAmount: number;
    debtGroup: number | null;
    riskDataAvailable: boolean;
  };
  borrowerProfile: {
    phoneNumber: string | null;
    email: string | null;
    dateOfBirth: string | null;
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
    approvedAt: string | null;
    livenessPassed: boolean | null;
    faceMatchScore: number | null;
    images: Array<{ side: string; url: string }>;
  };
  supportingDocuments: Array<{
    id: string;
    loanId: string;
    borrowerId: string;
    documentType: "PURPOSE_SUPPORTING_DOCUMENT";
    originalFileName: string;
    mimeType: string;
    sizeBytes: number;
    status: "UPLOADED" | "DELETED";
    uploadedAt: string | null;
    deletedAt: string | null;
    viewUrl: string | null;
  }>;
  aiAssessment: {
    score: number | null;
    probabilityOfDefault: number | null;
    riskLevel: string | null;
    recommendation: string | null;
    modelVersion: string | null;
    scoredAt: string | null;
    scoringStatus: string | null;
    scoringFailureCode: string | null;
    missingInputs: Array<{
      field: string;
      source: string;
      issue: "missing" | "invalid";
      label: string;
    }>;
    predictedStatus: 0 | 1 | null;
  };
  repaymentPreview: {
    source: "FINERACT";
    fingerprint: string | null;
    totalPrincipal: number | null;
    totalInterest: number | null;
    platformFee: number | null;
    totalFees: number | null;
    totalCost: number | null;
    totalRepayment: number | null;
    installments: Array<{
      installmentNumber: number;
      dueDate: string | null;
      principal: number;
      interest: number;
      total: number;
    }>;
  } | null;
  repaymentSummary?: {
    source: "FINERACT" | "UNAVAILABLE";
    repaymentType: "BULLET" | "INSTALLMENT";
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
      completedAt: string | null;
    }>;
    distributions: Array<{
      id: string;
      investmentId: string | null;
      amount: number;
      principalAmount: number;
      interestAmount: number;
      status: string;
      completedAt: string | null;
    }>;
  };
  decision: {
    approvedBy: string | null;
    approvedByName?: string | null;
    approvedAt: string | null;
    rejectedBy: string | null;
    rejectedByName?: string | null;
    rejectedAt: string | null;
    rejectionReason: string | null;
    mode: "AUTO" | "ASSISTED" | "MANUAL" | null;
    outcome: "PENDING" | "APPROVED" | "REJECTED" | null;
    source: "SYSTEM_POLICY" | "STAFF" | null;
    reasons: string[];
    policyVersion: string | null;
    policySnapshot: Record<string, unknown> | null;
    evaluatedAt: string | null;
    decidedAt: string | null;
    requiresHumanDecision: boolean;
  };
  blockchain: {
    status: string | null;
    eventId: string | null;
    transactionId: string | null;
    blockNumber: string | null;
    recordedAt: string | null;
  };
  timeline: Array<{
    event: "SUBMITTED" | "AI_SCORING_COMPLETED" | "BLOCKCHAIN_EVIDENCE_RECORDED" | "APPROVED" | "REJECTED";
    occurredAt: string;
  }>;
}
