import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { authenticatedRequest } from '@/services/api/authenticated-request';

/** Backend-authoritative outstanding components. null means historical/provider data cannot classify the charge. */
export type ApiBorrowerObligation = {
  normalInterest: number;
  overduePrincipal: number | null;
  unpaidDueInterest: number;
  overduePrincipalInterest: number | null;
  lateInterestOnUnpaidInterest: number | null;
  violationPenalty: number | null;
  unclassifiedOverdueCharges: number;
  overdueChargeTotal: number;
  totalOverdueObligation: number | null;
  componentBasis: 'OUTSTANDING';
  overdueComponentStatus: 'CLASSIFIED' | 'UNCLASSIFIED';
};

export type ApiLoanEligibility = {
  eligible: boolean;
  reasons: string[];
  creditScore?: number;
  scoreBand?: string | null;
  maxLoanAmount?: number;
  totalBorrowingLimit?: number;
  outstandingExposure?: number;
  reservedExposure?: number;
  usedExposure?: number;
  availableBorrowingLimit?: number;
  activeLoanCount?: number;
  maxConcurrentLoans?: number;
  canBorrow?: boolean;
  blockedReason?: string | null;
};

export type ApiBankAccount = {
  id: string;
  bankCode: string;
  bankName: string;
  accountNoMasked: string;
  currency: string;
  status: string;
  isDefault: boolean;
  availableBalance: number;
  simulated: boolean;
};

export type ApiSupportedBank = {
  code: string;
  name: string;
  simulated: boolean;
  available: boolean;
};

export type ApiContractRecord = {
  id: string;
  referenceCode?: string | null;
  userId: string;
  loanId?: string | null;
  investmentId?: string | null;
  type: string;
  scope?: 'APPLICATION' | 'FUNDED';
  version: number;
  termsSnapshot?: Record<string, unknown> | null;
  status: string;
  documentHash?: string;
  signatureMethod?: 'HANDWRITTEN' | 'SMART_CA' | null;
  signedAt?: string | null;
  finalizedAt?: string | null;
  blockchainTxId?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type ApiContract = {
  id: string;
  contractNumber?: string;
  loanId: string;
  version?: number;
  amount: string;
  termMonths: number;
  currency: string;
  status: string;
  signatureMethod?: 'HANDWRITTEN' | 'SMART_CA' | null;
  signedAt?: string;
  signedByUserId?: string | null;
  documentHash?: string | null;
  finalizedAt?: string | null;
  borrowerAcceptance?: {
    signatureId: string;
    sourceDocumentId: string;
    sourceDocumentVersion: number;
    sourceDocumentHash: string;
    signedAt: string;
    verificationMethod: string | null;
    verificationReference: string | null;
  } | null;
  investorAcceptances?: Array<{
    acceptanceId: string;
    investmentId: string;
    investorId: string;
    displayName: string;
    amount: number;
    currency: string;
    acceptedAt: string;
    verificationMethod: string;
    verificationReference: string | null;
  }>;
  createdAt: string;
};

export type ApiLoanApplicationContract = {
  id: string;
  loanId: string;
  version: number;
  status: 'PENDING' | 'ACTIVE';
  documentHash: string;
  documentMimeType: string;
  documentUrl: string;
  generatedAt: string;
  previewFingerprint: string;
  signedAt: string | null;
  signedByUserId?: string | null;
  signatureHash?: string | null;
  signatureReference?: string | null;
  signatureMethod: 'HANDWRITTEN' | 'SMART_CA' | null;
  signedContractVersion?: number | null;
  signedContractHash?: string | null;
  smartCaTransactionId?: string | null;
  smartCaProviderTransactionId?: string | null;
  smartCaCertificateStatus?: 'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null;
};

export type LoanApplicationSignatureMethod = 'HANDWRITTEN' | 'SMART_CA';

export type SigningParty = {
  id: string;
  displayName: string;
  role: 'BORROWER' | 'INVESTOR';
  amount: number;
  status: 'PENDING' | 'SIGNING' | 'SIGNED' | 'DECLINED' | 'EXPIRED';
  signatureMethod?: string | null;
  signedAt?: string | null;
};

export type Signing = {
  contractId: string;
  loanId: string;
  referenceCode: string;
  version: number;
  documentHash: string;
  status: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  signingStatus: 'PENDING' | 'SIGNED' | 'DECLINED' | 'EXPIRED';
  amount: number;
  termMonths: number;
  annualInterestRate: number;
  generatedAt: string;
  deadlineAt: string;
  signedCount: number;
  totalCount: number;
  mySignerId: string | null;
  signers: SigningParty[];
};

export type SigningEvidence =
  | { signatureMethod: 'HANDWRITTEN'; signatureData: string; transactionPin: string; smartOtp: string }
  | { signatureMethod: 'SMART_CA'; transactionId: string };

function signingPath(loanId: string) {
  return `/api/v1/contracts/signing/${encodeURIComponent(loanId)}`;
}

function signingRevision({ contractId, version, documentHash }: Signing) {
  return { contractId, version, documentHash };
}

export type ApiLoanStatus =
  | 'APPLICATION'
  | 'FUNDING'
  | 'FUNDED'
  | 'ACTIVE'
  | 'OVERDUE'
  | 'COMPLETED'
  | 'STOPPED';

export type ApiLoanApplicationStep = 'DRAFT' | 'CONFIRMATION' | 'SIGNATURE' | 'RECEIVED' | 'REVIEW';

export type ApiRepaymentStatus =
  | 'CURRENT'
  | 'OVERDUE'
  | 'DELINQUENT'
  | 'SERIOUS_DELINQUENT'
  | 'CRITICAL'
  | 'DEFAULTED';

export type ApiOverdueType =
  | 'INSTALLMENT_OVERDUE'
  | 'LOAN_MATURITY_OVERDUE'
  | 'DEFAULTED';

export type ApiLoanOperationalStatus =
  | 'FUNDING'
  | 'FUNDED'
  | 'FINALIZING_AGREEMENT'
  | 'DISBURSING'
  | 'DISBURSEMENT_FAILED'
  | 'RECONCILIATION_REQUIRED'
  | 'ACTIVE';

export type ApiLoanApplicationRecovery = {
  applicationStep?: ApiLoan['applicationStep'];
  id: string;
  status: ApiLoanStatus;
  applicationSignatureStatus?: 'PENDING' | 'SIGNED';
  currentApplicationContractId?: string | null;
};

export type ApiSmartCaSigningTransaction = {
  transactionId: string;
  providerTransactionId: string | null;
  refTranId: string;
  provider: 'VNPT_SMART_CA' | 'VNPT_SMART_CA_MOCK';
  environment: 'MOCK' | 'DEVELOPMENT' | 'PRODUCTION';
  status: 'CREATED' | 'PENDING_USER_CONFIRMATION' | 'SIGNED' | 'FAILED' | 'CANCELLED' | 'EXPIRED';
  reconciliationStatus: 'NOT_REQUIRED' | 'REQUIRED' | 'COMPLETED';
  contractId: string;
  contractVersion: number;
  contractHash: string;
  expiresAt: string;
  signedAt: string | null;
  credentialId: string | null;
  providerStatus: number | null;
  providerStatusDescription: string | null;
  guidance: string | null;
  signedDocumentEvidence: {
    failureCode: string | null;
    hash: string | null;
    sizeBytes: number | null;
    source: 'DATA_SIGNED' | 'URL' | 'DETACHED_SIGNATURE' | null;
    storageVerifiedAt: string | null;
    verificationStatus: 'NOT_VERIFIED' | 'STRUCTURALLY_VALID' | 'CRYPTOGRAPHICALLY_VERIFIED';
  };
  certificateEnvironment: 'MOCK' | 'DEVELOPMENT' | 'PRODUCTION';
  certificateStatus: 'NOT_AVAILABLE_IN_MOCK' | 'PROVIDER_ISSUED' | null;
};

export type ApiLoanApplicationReview = {
  borrower: {
    fullName: string;
    citizenIdMasked?: string;
    phoneNumber?: string;
  };
  contract: ApiLoanApplicationContract | null;
  loan: {
    contractFlowVersion?: number;
    applicationStep?: ApiLoanApplicationStep | null;
    applicationConsentAt?: string | null;
    id: string;
    amount: number;
    annualInterestRate: number;
    currency: string;
    purpose: string;
    status: ApiLoanStatus;
    termMonths: number;
  };
};

export type ApiLoanSupportingDocument = {
  id: string;
  loanId: string;
  borrowerId: string;
  documentType: 'PURPOSE_SUPPORTING_DOCUMENT';
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'UPLOADED' | 'DELETED';
  uploadedAt: string | null;
  deletedAt: string | null;
  viewUrl: string | null;
};

export type LocalLoanSupportingDocument = {
  localId: string;
  uri: string;
  name: string;
  size: number;
  mimeType: string;
  status?: 'PENDING' | 'UPLOADING' | 'UPLOADED' | 'FAILED';
  error?: string;
};

export type ApiOfficialRepaymentSchedule = {
  loanId: string;
  repaymentStatus?: ApiRepaymentStatus | null;
  overdueType?: ApiOverdueType | null;
  actualOutstandingPrincipal?: number;
  overdueDays?: number;
  overdueTier?: ApiRepaymentStatus | null;
  remainingOverdueCharges?: number;
  unpostedOverdueCharges?: number;
  overdueChargeCollectionStatus?: 'PROJECTED' | 'POSTED' | 'PAID' | 'NONE';
  repaymentType: 'BULLET' | 'INSTALLMENT';
  currency: string;
  principal: number;
  totalPrincipal: number;
  totalInterest: number;
  totalFees: number;
  totalPenalties: number;
  totalRepayment: number;
  totalPaid: number;
  paymentProgressPercent: number;
  remainingPrincipal: number;
  remainingInterest: number;
  remainingFees: number;
  remainingPenalties: number;
  remainingTotal: number;
  fineractOutstanding?: {
    principal: number;
    interest: number | null;
    fees: number | null;
    penalties: number | null;
    total: number | null;
  };
  obligation?: ApiBorrowerObligation;
  overdueBreakdown?: {
    obligation?: ApiBorrowerObligation;
    overduePrincipalOutstanding: number;
    overdueInstallmentInterestOutstanding: number;
    overduePrincipalInterest: number;
    lateInterestOnUnpaidInterest: number;
    penaltyBaseAmount: number;
    annualOverduePrincipalRate: number;
    annualLateInterestRate: number;
    providerPenaltyOutstanding: number;
    projectedChargeAmount: number;
    unpostedChargeAmount: number;
  };
  overduePolicy?: {
    gracePeriodDays: number;
    penaltyStartAfterDays: number;
    defaultAfterDays: number;
    overduePrincipalRateMultiplier: number;
    lateInterestAnnualRate: number;
    penaltyBase: 'INSTALLMENT_REMAINING' | 'LOAN_PRINCIPAL_OUTSTANDING';
    maxOverdueChargePercent: number | null;
    maxOverdueChargeAmount: number | null;
    stopNormalInterestAtDefault: boolean;
    stopPenaltyAtDefault: boolean;
  };
  numberOfRepayments: number;
  nextInstallment: ApiOfficialRepaymentInstallment | null;
  installments: ApiOfficialRepaymentInstallment[];
};

export type ApiOfficialRepaymentInstallment = Omit<ApiRepaymentPreviewInstallment, 'dueDate'> & {
  obligation?: ApiBorrowerObligation;
  dueDate: string | null;
  overdueDays?: number;
  overduePrincipalInterest?: number;
  lateInterestOnUnpaidInterest?: number;
  remainingOverdueCharges?: number;
  unpostedOverdueCharges?: number;
  overdueChargeCollectionStatus?: 'PROJECTED' | 'POSTED' | 'PAID' | 'NONE';
  totalDue?: number;
  principalDue: number;
  interestDue: number;
  feesDue: number;
  penaltyDue: number;
  principalPaid: number;
  interestPaid: number;
  feesPaid: number;
  penaltyPaid: number;
  principalRemaining?: number;
  interestRemaining?: number;
  feesRemaining?: number;
  penaltyRemaining?: number;
  totalPaid: number;
  remainingTotal: number;
  status: 'PENDING' | 'DUE' | 'OVERDUE' | 'PAID';
};

export type ApiSmartCaConnection = {
  connected: boolean;
  connectedAt?: string;
  defaultCredentialId?: string | null;
  scope?: string;
  status: 'NOT_CONNECTED' | 'ACTIVE' | 'REAUTH_REQUIRED';
};

export type ApiSmartCaAuthorization = {
  authorizationUrl: string;
  expiresAt: string;
  method: 'GET';
};

export type ApiSmartCaCredential = {
  authMode: string | null;
  certificate: {
    issuer: string | null;
    serialNumber: string | null;
    status: string | null;
    subject: string | null;
    validFrom: string | null;
    validTo: string | null;
  };
  credentialId: string;
  key: {
    algorithms: string[];
    length: number | null;
    status: string | null;
  };
  scal: string | null;
  status: string | null;
};

export type ApiRescheduleEligibility = {
  eligible: boolean;
  blockedReason: 'OPEN_REQUEST_EXISTS' | 'DISBURSEMENT_DATE_UNAVAILABLE' | 'NO_UNPAID_INSTALLMENT' | 'OVERDUE_LIMIT_EXCEEDED' | 'MAX_TERM_EXCEEDED' | null;
  startInstallment: {
    installmentNumber: number;
    dueDate: string;
    status: 'PENDING' | 'DUE' | 'OVERDUE';
  } | null;
  earliestAllowedDate: string;
  unpaidPeriodCount: number;
  maxAdditionalPeriods: number;
  currentMaturityDate: string | null;
  activeRequest: {
    id: string;
    status: ApiRescheduleStatus;
    votingEndsAt: string | null;
  } | null;
};

export type ApiRescheduleStatus = 'PENDING_VOTE' | 'APPROVED' | 'REJECTED' | 'APPLYING' | 'APPLIED' | 'APPLY_FAILED' | 'CANCELLED';

export type ReschedulePreviewInput = {
  requestedFirstDueDate: string;
  additionalPeriods: number;
  reason: string;
};

export type ApiRescheduleScheduleItem = {
  installmentNumber: number;
  dueDate: string | null;
  principal: number;
  interest: number;
  total: number;
  status?: 'PENDING' | 'DUE' | 'OVERDUE' | 'PAID';
  fees?: number;
  penalty?: number;
};

export type ApiReschedulePreview = {
  currentUnpaidSchedule: ApiRescheduleScheduleItem[];
  proposedSchedule: ApiRescheduleScheduleItem[];
  totals: { principal: number; interest: number; total: number };
  resultingPeriodCount: number;
  newMaturityDate: string;
  outstandingPrincipal: number;
  legacyPenaltyOutstanding: number;
  annualInterestRate: number;
  proposalHash: string;
  proposalToken: string;
  proposalExpiresAt: string;
};

export type ApiRescheduleRequest = {
  id: string;
  loanId: string;
  status: 'PENDING_VOTE';
  votingStartedAt: string;
  votingEndsAt: string;
};

export type ApiBorrowerRescheduleRequest = {
  id: string;
  loanId: string;
  status: ApiRescheduleStatus;
  reason: string;
  requestedFirstDueDate: string;
  additionalPeriods: number;
  proposalHash: string;
  currency: string;
  votingStartedAt: string;
  votingEndsAt: string;
  resolvedAt: string | null;
  remainingSeconds: number;
  approveWeight: number;
  rejectWeight: number;
  pendingWeight: number;
  currentSchedule: ApiRescheduleScheduleItem[];
  proposedSchedule: ApiRescheduleScheduleItem[];
  addendumId: string | null;
  applicationMessage: string | null;
};

type ApiEnvelope<T> = { data?: T; error?: { code?: string; message?: string | string[] } | string; message?: string | string[]; success?: boolean };

export const financeConstraints = {
  loanMaximum: 2_000_000_000,
  loanMinimum: 1_000_000,
  loanPurposeMinimumLength: 5,
  repaymentMinimum: 1,
  termMonthsMaximum: 60,
  termMonthsMinimum: 1,
} as const;

export type ApiInvestmentConstraints = {
  currency: string;
  digitsAfterDecimal: number;
  inMultiplesOf: number;
  minimum: number;
  maximum: number;
};

export function isApiUuid(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  // Accepts Canonical TypeID (e.g. loan_01j...), Reference Code (LN-260829-...), or Legacy UUID
  return (
    /^[a-z][a-z0-9]{1,7}_[0-9a-z]{26}$/.test(trimmed) ||
    /^[A-Z]{2,4}-\d{6}-[0-9A-Z]{6}$/.test(trimmed) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[345][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)
  );
}

export type ApiLoanProduct = {
  id: number;
  name: string;
  shortName: string;
  purposeCategory?: string | null;
  loanIntent?: string | null;
  description?: string;
  currency: { code: string; name: string; decimalPlaces: number };
  principal: { default: number; min?: number; max?: number };
  minPrincipal: number;
  maxPrincipal: number;
  borrowerMinPrincipal: number;
  borrowerMaxPrincipal: number;
  effectiveMinPrincipal: number;
  effectiveMaxPrincipal: number;
  eligibleForProduct: boolean;
  term: { default: number; min?: number; max?: number };
  termFrequencyType: string;
  interest: { default: number; min?: number; max?: number };
  applicationConstraints?: {
    principal: { min: number; max: number; step: number; integer: boolean; currency: string };
    term: { minMonths: number; maxMonths: number; stepMonths: number };
    requestedInterestRate: { min: number; max: number; decimalPlaces: number; unit: string; step: number };
  };
  interestFrequencyType: string;
  amortizationType: string;
  interestType: string;
  platformFee?: {
    name: string;
    calculationType: string;
    rate: number;
    chargeTime: string;
    currency: string;
  };
};

export type ApiInvestorLoanProduct = Pick<ApiLoanProduct, 'id' | 'name' | 'shortName' | 'loanIntent'>;

export type ApiRepaymentPreviewInstallment = {
  installmentNumber: number;
  dueDate: string;
  principal: number;
  interest: number;
  total: number;
};

export type ApiRepaymentPreview = {
  overduePreview?: {
    penaltyEnabled: boolean;
    gracePeriodDays: number;
    penaltyBase: 'INSTALLMENT_REMAINING' | 'LOAN_PRINCIPAL_OUTSTANDING';
    installments: {
      installmentNumber: number;
      charges: {
        daysLate: number;
        overduePrincipalInterest: number;
        lateInterestOnUnpaidInterest: number;
        capped: boolean;
      }[];
    }[];
  };
  draftId?: string | null;
  principal: number;
  totalPrincipal: number;
  acceptedInterestRatePerPeriod: number;
  annualInterestRate: number;
  termMonths?: number;
  repaymentFrequencyType?: string;
  interestCalculationMethod?: string;
  totalInterest: number;
  platformFee: number;
  grossPrincipal?: number;
  netDisbursementAmount?: number;
  expectedInterest?: number;
  expectedTotalRepayment?: number;
  otherScheduleFees?: number;
  platformFeeSnapshot?: {
    policyVersion: number;
    tierId: string;
    percentageRate: number;
    percentageAmount: number;
    fixedAmount: number;
    minFee: number | null;
    maxFee: number | null;
    platformFee: number;
    grossPrincipal: number;
    netDisbursementAmount: number;
  };
  platformFeeBreakdown?: {
    policyVersion: number;
    tierId: string;
    percentageRate: number;
    percentageAmount: number;
    fixedAmount: number;
    minFee: number | null;
    maxFee: number | null;
  };
  totalFees: number;
  totalCost: number;
  totalRepayment: number;
  numberOfRepayments: number;
  installments: ApiRepaymentPreviewInstallment[];
  previewFingerprint: string;
};

export type CreateLoanDraftRequest = {
  loanProductId: number;
  amount: number;
  termMonths: number;
  loanIntent: string;
  purpose: string;
  requestedInterestRate: number;
  receivingAccountId?: string;
  previewFingerprint?: string;
};

export type ApiLoanAiAssessment = {
  status?: 'NOT_STARTED' | 'RUNNING' | 'COMPLETED' | 'RETRY_REQUIRED' | 'FAILED' | string | null;
  probabilityOfDefault?: number | null;
  riskLevel?: string | null;
  score?: number | null;
  borrowerDescription?: string | null;
  assessedAt?: string | null;
};

export type ScheduleSummary = Pick<ApiOfficialRepaymentSchedule, 'numberOfRepayments' | 'remainingTotal'> & {
  nextInstallment: Pick<ApiOfficialRepaymentInstallment, 'installmentNumber' | 'dueDate' | 'remainingTotal' | 'status'> | null;
  syncedAt?: string;
};

export type ApiLoan = {
  contractFlowVersion?: number;
  applicationConsentAt?: string | null;
  signingStatus?: Signing['signingStatus'] | null;
  servicingSummary?: ScheduleSummary | null;
  servicingScheduleSyncedAt?: string | null;
  servicingScheduleAvailable?: boolean;
  id: string;
  /** Optional local/demo classification; never used as the route identifier. */
  demoCase?: string | null;
  referenceCode?: string | null;
  loanProductId: number;
  loanProductName?: string | null;
  amount: string;
  fundedAmount: string;
  outstandingPrincipal?: string;
  currency?: string | null;
  termMonths: number;
  annualInterestRate: string;
  acceptedInterestRatePerPeriod?: number;
  acceptedPlatformFee?: string | number;
  platformFeePolicyVersion?: number | null;
  platformFeeTierId?: string | null;
  platformFeePercentage?: string | number | null;
  platformFeeFixedAmount?: string | number | null;
  platformFeeMin?: string | number | null;
  platformFeeMax?: string | number | null;
  grossPrincipal?: string | null;
  netDisbursementAmount?: string | null;
  productInterestRateFrequencyType?: string | null;
  productAmortizationType?: string | null;
  productInterestType?: string | null;
  productRepaymentEvery?: number | null;
  productRepaymentFrequencyType?: string | null;
  expectedNumberOfRepayments?: number | null;
  expectedDisbursementDate?: string | null;
  actualDisbursementDate?: string | null;
  purpose: string;
  borrowerName?: string | null;
  loanIntent?: string | null;
  status: ApiLoanStatus;
  applicationStep?: ApiLoanApplicationStep | null;
  decisionOutcome?: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  rescheduleCount?: number;
  repaymentStatus?: ApiRepaymentStatus | null;
  overdueType?: ApiOverdueType | null;
  overdueDays?: number;
  repaymentType?: 'BULLET' | 'INSTALLMENT';
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string | null;
  approvedAt?: string;
  fundingStartedAt?: string | null;
  fundedAt?: string | null;
  fundingExpiresAt?: string | null;
  fundingDurationDays?: number;
  cancellationReason?: 'FUNDING_EXPIRED' | 'ADMIN_CANCELLED' | 'SYSTEM_CANCELLED' | null;
  refundBatchId?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  applicationSignatureStatus?: 'PENDING' | 'SIGNED';
  currentApplicationContractId?: string | null;
  fundedContractStatus?: 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | null;
  fundedContractSignedAt?: string | null;
  disbursementDecisionMode?: 'AUTO' | 'MANUAL' | null;
  disbursementApprovalStatus?: 'PENDING' | 'AUTO_APPROVED' | 'MANUALLY_APPROVED' | null;
  disbursementStatus?: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'RECONCILIATION_REQUIRED' | null;
  disbursementFailureCode?: string | null;
  fundedOrchestrationStatus?: string | null;
  fundedOrchestrationStep?: string | null;
  activatedAt?: string | null;
  operationalStatus?: ApiLoanOperationalStatus | null;
  fineractProvisioningStatus?: string | null;
  fineractDisbursementStatus?: string | null;
  fineractPayoutStatus?: string | null;
  settledAt?: string | null;
  defaultedAt?: string | null;
  defaultDebtSnapshot?: {
    defaultedAt?: string | null;
    principalOutstanding?: number;
    normalInterestOutstanding?: number;
    overdueInterestOutstanding?: number;
    penaltyOutstanding?: number;
    unpaidFees?: number;
    totalDebtAtDefault?: number;
    policyRevision?: number;
  } | null;
  defaultSnapshot?: {
    defaultedAt?: string | null;
    dpdAtDefault?: number | null;
    principalOutstanding?: number;
    interestOutstanding?: number;
    penaltyOutstanding?: number;
    feeOutstanding?: number;
    totalOutstanding?: number;
  } | null;
  journey?: {
    submittedAt?: string | null;
    assessedAt?: string | null;
    fundingStartedAt?: string | null;
    fundedAt?: string | null;
    disbursedAt?: string | null;
    activatedAt?: string | null;
    repaymentDate?: string | null;
    settledAt?: string | null;
  } | null;
  aiRiskScore?: number | null;
  aiRiskLevel?: string | null;
  aiProbabilityOfDefault?: number | null;
  aiRecommendation?: string | null;
  maturityDate?: string | null;
  completion?: {
    type: 'SCHEDULE_COMPLETED' | 'EARLY_SETTLEMENT' | 'MATURITY_FULL_PAYMENT' | 'UNKNOWN';
    completedAt: string | null; paidInstallments: number; totalInstallments: number;
    installmentsPaidBeforeSettlement: number | null; principalAtSettlement: number | null; earlySettlementFee: number | null;
  };
  repaymentHistory?: { installmentNumber: number; dueDate: string | null; actualPaidAt: string | null;
    principalDue: number; principalPaid: number; interestDue: number; interestPaid: number;
    overduePrincipalInterest: number | null; lateInterestOnUnpaidInterest: number | null;
    totalPaid: number; paid: boolean; daysLate: number | null; status: string }[];
  aiAssessment?: ApiLoanAiAssessment | null;
  acceptedRepaymentPreview?: {
    totalPrincipal?: number;
    totalInterest?: number;
    platformFee?: number;
    grossPrincipal?: number;
    netDisbursementAmount?: number;
    platformFeeSnapshot?: ApiRepaymentPreview['platformFeeSnapshot'];
    platformFeeBreakdown?: ApiRepaymentPreview['platformFeeBreakdown'];
    expectedTotalRepayment?: number;
    totalFees?: number;
    otherScheduleFees?: number;
    totalCost?: number;
    totalRepayment?: number;
    installments?: ApiRepaymentPreviewInstallment[];
    overduePreview?: ApiRepaymentPreview['overduePreview'];
  } | null;
};

/** Borrower detail contract intentionally contains only normalized AI data. */
export type ApiLoanDetail = Omit<
  ApiLoan,
  'aiRiskScore' | 'aiRiskLevel' | 'aiProbabilityOfDefault' | 'aiRecommendation'
> & {
  fundingContributors?: { displayName: string | null; amount: number }[];
  completion?: {
    type: 'SCHEDULE_COMPLETED' | 'EARLY_SETTLEMENT' | 'MATURITY_FULL_PAYMENT' | 'UNKNOWN';
    completedAt: string | null; paidInstallments: number; totalInstallments: number;
    installmentsPaidBeforeSettlement: number | null; principalAtSettlement: number | null; earlySettlementFee: number | null;
  };
  repaymentHistory?: { installmentNumber: number; dueDate: string | null; actualPaidAt: string | null;
    principalDue: number; principalPaid: number; interestDue: number; interestPaid: number;
    overduePrincipalInterest: number | null; lateInterestOnUnpaidInterest: number | null;
    totalPaid: number; paid: boolean; daysLate: number | null; status: string }[];
  aiAssessment?: ApiLoanAiAssessment | null;
};

export type ApiLoanListPagination = {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type ApiPaginatedLoans = {
  items: ApiLoan[];
  pagination: ApiLoanListPagination;
};

export type ApiInvestment = {
  fundingAuthorizedAt?: string | null;
  amount: string;
  id: string;
  loan: ApiLoan | null;
  loanId: string;
  status: string;
  fundingState?: 'PENDING' | 'CONFIRMED' | 'FAILED';
  refundState?: 'NONE' | 'PENDING' | 'RECONCILIATION_REQUIRED' | 'REFUNDED';
  investedPrincipal: number;
  principalReturned: number;
  interestReceived: number;
  totalReceived: number;
  outstandingPrincipal: number;
  expectedInterest?: number;
  fundingDate?: string;
  disbursementDate?: string | null;
  maturityDate?: string | null;
  repayments: ApiInvestorRepayment[];
  referenceCode?: string;
  contractStatus?: string;
  authorizationMethod?: 'SMART_OTP' | 'AUTO_INVEST_MANDATE';
  mandateId?: string | null;
  signatureMethod?: string;
  signedAt?: string;
  acceptedAt?: string | null;
  investorAcceptanceId?: string | null;
  loanOfferId?: string | null;
  loanOfferVersion?: number | null;
  loanOfferHash?: string | null;
  createdAt?: string;
  updatedAt?: string;
  refundedAmount?: number;
  transferredPrincipal?: number;
  transferSaleProceeds?: number;
  totalCashReceived?: number;
  transferDate?: string | null;
  investmentSource?: 'PRIMARY_FUNDING' | 'SECONDARY_TRANSFER';
  primaryFundingContributed?: number;
  secondaryAcquisitionCost?: number;
  refundedAt?: string | null;
  refundMovementId?: string | null;
  refundBatchId?: string | null;
  refundReason?: 'FUNDING_EXPIRED' | 'ADMIN_CANCELLED' | 'SYSTEM_CANCELLED' | null;
};

export type ApiInvestorExitListing = {
  exitRequestId: string;
  loan: {
    id: string;
    referenceCode?: string | null;
    annualInterestRate?: string | null;
    termMonths: number;
    maturityDate: string | null;
    performanceStatus: string;
    status: string;
  };
  outstandingPrincipal: number;
  transferPrice: number;
  currency: string;
  listedAt: string | null;
  expiresAt: string | null;
};

export type ApiInvestorExitRequest = {
  id: string;
  loanId: string;
  investmentId: string;
  sellerInvestorId: string;
  buyerInvestorId: string | null;
  requestedPrincipal: number;
  eligiblePrincipal: number;
  transferPrice: number;
  currency: string;
  status: string;
  requestedAt: string;
  listedAt: string | null;
  matchedAt: string | null;
  paymentStartedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  expiresAt: string | null;
  transferId: string | null;
  failureCode: string | null;
};

export type ApiInvestorSettlementPreview = {
  actualDisbursementAt: string | null;
  originalMaturityAt: string | null;
  requestCutoffAt: string | null;
  elapsedTermPercent: number | null;
  remainingCreateWindowPercent: number | null;
  canCreateRequest: boolean;
  reasonCode: string | null;
  ineligibleReason: string | null;
  loanId: string;
  investmentId: string;
  status: string;
  outstandingPrincipal: number;
  normalInterest: number;
  accruedInterest: number;
  overduePrincipalInterest: number;
  lateInterestOnUnpaidInterest: number;
  overdueObligations: number;
  otherLegitimateCharges: number;
  estimatedSettlementAmount: number;
  earlySettlementFee: 0;
  borrowerPlatformFee: 0;
  investorPlatformFeeTotal: number;
  investorPlatformFeeAllocations: Array<{ investorId: string; amount: number }>;
  myPlatformFee: number;
  currentInvestorCount: number;
  voteRequired: boolean;
  expiryHours: number;
  futureInterestWarning: string;
};

export type ApiInvestorSettlementRequest = {
  id: string;
  loanId: string;
  borrowerId: string;
  initiatorInvestorId: string;
  initiatingInvestmentId: string;
  settlementInitiator: 'INVESTOR_REQUEST';
  status: string;
  expiresAt: string;
  ownershipSnapshot: Array<{ investmentId: string; investorId: string; status: string; outstandingOwnershipCents: string }>;
  voters: Array<{ investorId: string; decision: string; votedAt: string | null; outstandingOwnershipCents: string; votingPowerPercent: number; investmentIds: string[] }>;
  timeWindowSnapshot?: Record<string, any> | null;
  votingSummary?: { approvedOutstandingOwnershipCents: string; totalOutstandingOwnershipCents: string; approvedVotingPowerPercent: number };
  platformFeeTotal: number;
  platformFeeAllocations: Array<{ investorId: string; amount: number; status: string; idempotencyKey?: string; movementId?: string | null }>;
  previewSnapshot?: Record<string, any> | null;
  quoteSnapshot?: Record<string, any> | null;
  quoteToken?: string;
  borrowerDecision?: Record<string, any> | null;
  agreementEvidence?: Array<Record<string, any>>;
  paymentId?: string | null;
  myVote?: string | null;
  myPlatformFee?: number;
  failureCode?: string | null;
  failureMessageSafe?: string | null;
  completedAt?: string | null;
  createdAt?: string;
};

export type ApiInvestmentTransfer = {
  id: string;
  exitRequestId: string;
  loanId: string;
  investmentId: string;
  fromInvestorId: string;
  toInvestorId: string;
  principalTransferred: number;
  transferPrice: number;
  currency: string;
  effectiveAt: string | null;
  status: string;
  buyerInvestmentId: string | null;
  completedAt: string | null;
  agreementSnapshot?: Record<string, unknown> | null;
};

export type ApiInvestorRepayment = {
  borrowerRepaymentId: string | null;
  completedAt: string | null;
  createdAt: string;
  fineractRepaymentTransactionId: string | null;
  feeAmount: number;
  id: string;
  interestAmount: number;
  earlySettlementFeeAmount?: number;
  penaltyAmount: number;
  principalAmount: number;
  status: string;
  totalAmount: number;
};

export type ApiInvestmentSummary = {
  totalInvested: number;
  activePrincipal: number;
  principalReturned: number;
  interestEarned: number;
  totalReceived: number;
  activeInvestments: number;
  principalReceived?: number;
  interestReceived?: number;
  refundReceived?: number;
  transferSaleProceeds?: number;
  earlySettlementCompensation?: number;
  totalCashReceived?: number;
  primaryFundingContributed?: number;
  secondaryAcquisitionCost?: number;
  completedInvestments: number;
};

export type ApiPaginatedInvestments = {
  items: ApiInvestment[];
  pagination: ApiLoanListPagination;
};

export type ApiPayment = {
  amount: string;
  createdAt: string;
  id: string;
  loanId: string | null;
  installmentNumber?: number | null;
  repaymentMode?: 'INSTALLMENT' | 'FULL_PAYOFF';
  status: string;
  type: string;
  completedAt?: string | null;
  principalAmount?: string | number | null;
  interestAmount?: string | number | null;
  earlySettlementFeeAmount?: string | number | null;
  feeAmount?: string | number | null;
  penaltyAmount?: string | number | null;
  allocationStatus?: string | null;
  fineractRepaymentTransactionId?: string | null;
  idempotencyKey?: string | null;
  financialMovementId?: string | null;
};

export type ApiPayoffQuote = {
  normalInterest?: number;
  unpaidDueInterest?: number;
  overduePrincipalInterest?: number | null;
  lateInterestOnUnpaidInterest?: number | null;
  violationPenalty?: number | null;
  unclassifiedOverdueCharges?: number;
  overdueComponentStatus?: 'CLASSIFIED' | 'UNCLASSIFIED';
  quoteId: string;
  borrowerId: string;
  dueUnpaidInterest: number;
  accruedNotDueInterest: number;
  totalInterest: number;
  earlySettlementRate: number;
  earlySettlementFee: number;
  policySource: 'LOAN_SNAPSHOT' | 'LEGACY_NO_SNAPSHOT';
  remainingTermRatio: number;
  expiresAt: string;
  accruedInterest: number;
  calculatedAt: string;
  currency: string;
  lateFees: number;
  loanId: string;
  otherFees: number;
  outstandingPrincipal: number;
  overdueInterest: number;
  quoteToken: string;
  totalPayoffAmount: number;
  validUntil: string;
};

export type ApiPayoffResult = {
  allocationStatus: string | null;
  quoteId: string | null;
  success: boolean;
  loanId: string;
  paymentId: string;
  paidAmount: number;
  loanStatus: ApiLoanStatus | null;
  paidOffAt: string | null;
  remainingBalance: number;
};

export type ApiNotification = {
  body: string;
  createdAt: string;
  id: string;
  readAt: string | null;
  title: string;
  type: string;
  data?: {
    action?: string;
    loanId?: string;
    rescheduleRequestId?: string;
    [key: string]: unknown;
  } | null;
};

export type ApiRescheduleVoteDetail = {
  requestId: string;
  loanId: string;
  status: 'PENDING_VOTE' | 'APPROVED' | 'REJECTED' | 'APPLYING' | 'APPLIED' | 'APPLY_FAILED' | 'CANCELLED';
  reason: string;
  proposalHash: string;
  currency: string;
  votingStartedAt: string;
  votingEndsAt: string;
  remainingSeconds: number;
  currentSchedule: (ApiRescheduleScheduleItem & { fees: number; penalties: number })[];
  proposedSchedule: (ApiRescheduleScheduleItem & { fees: number; penalties: number })[];
  currentTotals: { principal: number; interest: number; fees: number; penalties: number; total: number };
  proposedTotals: { principal: number; interest: number; fees: number; penalties: number; total: number };
  currentMaturityDate: string | null;
  proposedMaturityDate: string | null;
  approveWeight: number;
  rejectWeight: number;
  pendingWeight: number;
  voter: { votingPrincipal: number; votingWeight: number; decision: 'APPROVE' | 'REJECT' | null; votedAt: string | null };
};

export type ApiAutoInvestSignedMandate = {
  loanProductIds: number[];
  maxInterestRate: number;
  minInterestRate: number;
  perBorrowerLimit: number;
  perLoanAmount: number;
  riskLevels: ('LOW' | 'MEDIUM' | 'HIGH')[];
  termRanges: { maxMonths: number; minMonths: number }[];
  totalBudget: number;
};

export type ApiAutoInvestConfig = {
  activePrincipal: string;
  changeType?:
    | 'INITIAL_MANDATE'
    | 'MANDATE_EXPANSION'
    | 'RESTRICTION'
    | 'RESTORE_WITHIN_MANDATE';
  configVersion: number;
  id: string;
  investorId: string;
  loanProductIds: number[];
  mandateCode: string;
  matchedLoansCount: number;
  maxInterestRate: string;
  minInterestRate: string;
  perBorrowerLimit: string;
  perLoanAmount: string;
  remainingBudget?: number;
  requiresSignature?: boolean;
  reservedAmount: string;
  riskLevels: ('LOW' | 'MEDIUM' | 'HIGH')[];
  signedAt: string;
  signedMandate?: ApiAutoInvestSignedMandate;
  sourceSavingsAccountId?: string | null;
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
  termRanges: { maxMonths: number; minMonths: number }[];
  totalBudget: string;
};

export type ApiAutoInvestExecution = {
  amount: number;
  createdAt: string;
  failureCode: string | null;
  id: string;
  investmentId: string | null;
  loanAnnualInterestRate: number | null;
  loanId: string;
  loanPurpose: string | null;
  loanReferenceCode: string | null;
  loanTermMonths: number | null;
  status: 'RESERVED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'RECONCILIATION_REQUIRED';
};

export type SetupAutoInvestRequest = {
  loanProductIds: number[];
  maxInterestRate: number;
  minInterestRate: number;
  perBorrowerLimit: number;
  perLoanAmount: number;
  riskLevels: ('LOW' | 'MEDIUM' | 'HIGH')[];
  smartOtp: string;
  sourceSavingsAccountId?: string;
  termRanges: { maxMonths: number; minMonths: number }[];
  totalBudget: number;
  transactionPin: string;
};

export type UpdateAutoInvestRequest = Omit<
  SetupAutoInvestRequest,
  'smartOtp' | 'transactionPin'
> & {
  configVersion: number;
  smartOtp?: string;
  transactionPin?: string;
};

export class FinanceApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail?: string,
  ) {
    super(detail || code);
  }
}

function unwrapSmartCaResponse(response: unknown): unknown {
  let candidate = response;
  const visited = new Set<object>();
  for (let depth = 0; depth < 8; depth += 1) {
    if (!candidate || typeof candidate !== 'object') return candidate;
    if (visited.has(candidate)) return candidate;
    visited.add(candidate);
    const record = candidate as Record<string, unknown>;
    if (
      typeof record.status === 'string' ||
      typeof record.transactionId === 'string' ||
      typeof record.refTranId === 'string' ||
      typeof record.providerTransactionId === 'string'
    ) {
      return candidate;
    }
    if (!Object.prototype.hasOwnProperty.call(record, 'data')) return candidate;
    candidate = record.data;
  }
  return candidate;
}

function normalizeSmartCaTransaction(
  response: ApiSmartCaSigningTransaction | { data?: unknown },
): ApiSmartCaSigningTransaction {
  const candidate = unwrapSmartCaResponse(response);
  const transaction = candidate as ApiSmartCaSigningTransaction & {
    _id?: unknown;
    id?: unknown;
  };
  const transactionId = [
    transaction.transactionId,
    transaction.id,
    transaction._id,
    transaction.refTranId,
    transaction.providerTransactionId,
  ].find((value): value is string => typeof value === 'string' && value.length > 0);

  return { ...transaction, transactionId: transactionId ?? '' };
}

function normalizeOptionalSmartCaTransaction(
  response: ApiSmartCaSigningTransaction | { data?: unknown } | null,
): ApiSmartCaSigningTransaction | null {
  const candidate = unwrapSmartCaResponse(response);
  return candidate === null ? null : normalizeSmartCaTransaction(candidate as ApiSmartCaSigningTransaction);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedRequest(path, init);
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) {
    const rawDetail = typeof payload.error === 'object' && payload.error
      ? payload.error.message ?? payload.message
      : payload.message;
    const detail = Array.isArray(rawDetail) ? rawDetail.join(', ') : rawDetail;
    const code = typeof payload.error === 'string'
      ? payload.error
      : payload.error?.code ?? detail;
    throw new FinanceApiError(response.status, code ?? 'REQUEST_FAILED', detail);
  }
  return (payload.data ?? payload) as T;
}

export const financeApi = {
  autoInvest: () => request<ApiAutoInvestConfig | null>('/api/v1/investor/auto-invest'),
  autoInvestExecutions: () => request<ApiAutoInvestExecution[]>('/api/v1/investor/auto-invest/executions'),
  setupAutoInvest: (input: SetupAutoInvestRequest) =>
    request<ApiAutoInvestConfig>('/api/v1/investor/auto-invest/setup', {
      body: JSON.stringify(input),
      method: 'POST',
    }),
  updateAutoInvest: (input: UpdateAutoInvestRequest) =>
    request<ApiAutoInvestConfig>('/api/v1/investor/auto-invest', {
      body: JSON.stringify(input),
      method: 'PATCH',
    }),
  pauseAutoInvest: () => request<ApiAutoInvestConfig>('/api/v1/investor/auto-invest/pause', { method: 'PATCH' }),
  resumeAutoInvest: () => request<ApiAutoInvestConfig>('/api/v1/investor/auto-invest/resume', { method: 'PATCH' }),
  cancelAutoInvest: () => request<ApiAutoInvestConfig>('/api/v1/investor/auto-invest/cancel', { method: 'PATCH' }),
  supportedBanks: () => request<ApiSupportedBank[]>('/api/v1/banking/banks'),
  bankAccounts: () => request<{ accounts: ApiBankAccount[] }>('/api/v1/banking/accounts'),
  linkBankAccount: (bankCode: string) => request<ApiBankAccount>('/api/v1/banking/accounts/link', {
    body: JSON.stringify({ bankCode }),
    method: 'POST',
  }),
  checkEligibility: () => request<ApiLoanEligibility>('/api/v1/borrower/loans/eligibility'),
  borrowerLoans: (params: { page?: number; limit?: number; status?: string; servicingOnly?: boolean } = {}) => {
    const search = new URLSearchParams();
    if (params.page !== undefined) search.set('page', String(params.page));
    if (params.limit !== undefined) search.set('limit', String(params.limit));
    if (params.status) search.set('status', params.status);
    if (params.servicingOnly) search.set('servicingOnly', 'true');
    const query = search.toString();
    return request<ApiPaginatedLoans>(`/api/v1/borrower/loans${query ? `?${query}` : ''}`);
  },
  borrowerLoanDetail: (loanId: string) => request<ApiLoanDetail>(`/api/v1/borrower/loans/${loanId}`),
  borrowerContracts: () => request<ApiContractRecord[]>('/api/v1/borrower/contracts'),
  confirmLoanApplication: (loanId: string) =>
    request<Pick<ApiLoan, 'id' | 'status' | 'applicationStep' | 'contractFlowVersion'>>(
      `/api/v1/borrower/loans/${encodeURIComponent(loanId)}/confirm-application`,
      { method: 'POST', body: JSON.stringify({ consentAccepted: true }) },
    ),
  mySignings: () => request<Signing[]>('/api/v1/contracts/signing/mine'),
  signing: (loanId: string) => request<Signing | null>(signingPath(loanId)).then((data) => data?.contractId ? data : null),
  signingContent: (loanId: string) => authenticatedRequest(`${signingPath(loanId)}/content`, { method: 'GET' }),
  signAgreement: (agreement: Signing, evidence: SigningEvidence) =>
    request<Signing>(`${signingPath(agreement.loanId)}/sign`, {
      method: 'POST',
      body: JSON.stringify({ ...signingRevision(agreement), consentAccepted: true, ...evidence }),
    }),
  declineAgreement: (agreement: Signing) => request<Signing>(`${signingPath(agreement.loanId)}/decline`, {
    method: 'POST', body: JSON.stringify(signingRevision(agreement)),
  }),
  startAgreementSmartCa: ({ loanId, contractId }: Signing, credentialId?: string) =>
    request<ApiSmartCaSigningTransaction>(`${signingPath(loanId)}/smart-ca/transactions`, {
      method: 'POST', body: JSON.stringify({ contractId, credentialId }),
    }).then(normalizeSmartCaTransaction),
  currentAgreementSmartCa: (loanId: string) =>
    request<ApiSmartCaSigningTransaction | null>(`${signingPath(loanId)}/smart-ca/current-transaction`)
      .then(normalizeOptionalSmartCaTransaction),
  agreementSmartCa: (loanId: string, transactionId: string, confirmMock = false) =>
    request<ApiSmartCaSigningTransaction>(
      `${signingPath(loanId)}/smart-ca/transactions/${encodeURIComponent(transactionId)}${confirmMock ? '/confirm' : ''}`,
      { method: confirmMock ? 'POST' : 'GET' },
    ).then(normalizeSmartCaTransaction),
  recoverLoanApplication: (previewFingerprint: string) => request<ApiLoanApplicationRecovery | null>(
    `/api/v1/borrower/loans/application/recover?previewFingerprint=${encodeURIComponent(previewFingerprint)}`,
  ),
  createInvestment: (
    loanId: string,
    amount: number,
    smartOtp?: string,
    transactionPin?: string,
    signatureMethod?: string,
    sourceSavingsAccountId?: string,
    idempotencyKey?: string,
    signatureData?: string,
    smartCaTransactionId?: string,
    acceptTerms?: boolean,
  ) => request<ApiInvestment>(`/api/v1/investor/loans/${loanId}/investments`, {
    body: JSON.stringify({
      amount,
      idempotencyKey,
      loanId,
      signatureMethod,
      signatureData,
      smartCaTransactionId,
      acceptTerms,
      smartOtp,
      transactionPin,
      sourceSavingsAccountId,
    }),
    method: 'POST',
  }),
  createLoanDraft: (payload: CreateLoanDraftRequest) => request<ApiLoan>('/api/v1/borrower/loans/draft', {
    body: JSON.stringify(payload),
    method: 'POST',
  }),
  submitLoanApplication: (payload: CreateLoanDraftRequest) => request<ApiLoan>('/api/v1/borrower/loans', {
    body: JSON.stringify(payload),
    method: 'POST',
  }),
  loanProducts: () => request<ApiLoanProduct[]>('/api/v1/borrower/loans/products'),
  previewRepayment: (draftId: string) => request<ApiRepaymentPreview>(`/api/v1/borrower/loans/${draftId}/repayment-preview`),
  previewRepaymentFromInput: (payload: Omit<CreateLoanDraftRequest, 'previewFingerprint'>) => request<ApiRepaymentPreview>('/api/v1/borrower/loans/repayment-preview', {
    body: JSON.stringify(payload),
    method: 'POST',
  }),
  submitLoanDraft: (draftId: string, previewFingerprint: string) => request<ApiLoan>(`/api/v1/borrower/loans/${draftId}/submit`, {
    body: JSON.stringify({ previewFingerprint }),
    method: 'POST',
  }),
  loanApplicationReview: (loanId: string) => request<ApiLoanApplicationReview>(`/api/v1/borrower/loans/${loanId}/review`),
  investorLoanApplicationReview: (loanId: string) => request<ApiLoanApplicationReview>(`/api/v1/investor/loans/${loanId}/review`),
  supportingDocuments: (loanId: string) => request<ApiLoanSupportingDocument[]>(`/api/v1/borrower/loans/${loanId}/supporting-documents`),
  uploadSupportingDocument: async (
    loanId: string,
    document: Pick<LocalLoanSupportingDocument, 'uri' | 'name' | 'mimeType'>,
  ) => {
    if (Platform.OS !== 'web') {
      let localReadFailed = false;
      let contentBase64 = '';
      try {
        contentBase64 = await (async () => {
          try {
            const direct = await new File(document.uri).base64();
            if (direct) return direct;
          } catch {
            // Fallback below handles SAF content:// or encoded URIs via fetch + FileReader.
          }
          const response = await fetch(document.uri);
          if (!response.ok) throw new Error(`DOCUMENT_READ_HTTP_${response.status}`);
          const blob = await response.blob();
          return new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              const commaIndex = result.indexOf(',');
              const encoded = commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
              if (!encoded) {
                reject(new Error('DOCUMENT_EMPTY_BASE64'));
                return;
              }
              resolve(encoded);
            };
            reader.onerror = () => reject(reader.error ?? new Error('DOCUMENT_READ_FAILED'));
            reader.readAsDataURL(blob);
          });
        })();
      } catch {
        localReadFailed = true;
      }
      if (!localReadFailed && contentBase64) {
        try {
          return await request<ApiLoanSupportingDocument>(
            `/api/v1/borrower/loans/${loanId}/supporting-documents/base64`,
            {
              body: JSON.stringify({
                fileName: document.name,
                mimeType: document.mimeType,
                contentBase64,
              }),
              method: 'POST',
            },
          );
        } catch (error) {
          if (!(error instanceof FinanceApiError) || error.status !== 404) {
            throw error;
          }
        }
      }
    }
    const form = new FormData();
    if (Platform.OS === 'web') {
      const response = await fetch(document.uri);
      if (!response.ok) throw new Error('SUPPORTING_DOCUMENT_UNREADABLE');
      const blob = await response.blob();
      form.append('file', blob.slice(0, blob.size, document.mimeType), document.name);
    } else {
      form.append('file', {
        uri: document.uri,
        name: document.name,
        type: document.mimeType,
      } as never);
    }
    return request<ApiLoanSupportingDocument>(`/api/v1/borrower/loans/${loanId}/supporting-documents`, {
      body: form,
      method: 'POST',
    });
  },
  deleteSupportingDocument: (loanId: string, documentId: string) => request<{ id: string; status: 'DELETED' }>(`/api/v1/borrower/loans/${loanId}/supporting-documents/${documentId}`, {
    method: 'DELETE',
  }),
  ensureLoanApplicationContract: (loanId: string) => request<ApiLoanApplicationContract>(`/api/v1/borrower/loans/${loanId}/application-contract`, {
    method: 'POST',
  }),
  getLoanApplicationContract: (loanId: string) => request<ApiLoanApplicationContract>(`/api/v1/borrower/loans/${loanId}/application-contract`),
  loanApplicationContractContent: (loanId: string) => authenticatedRequest(`/api/v1/borrower/loans/${loanId}/application-contract/content`, {
    method: 'GET',
  }),
  investorLoanApplicationContractContent: (loanId: string) => authenticatedRequest(`/api/v1/investor/loans/${loanId}/application-contract/content`, {
    method: 'GET',
  }),
  createInvestorSmartCaSigningTransaction: (
    loanId: string,
    payload?: { contractId?: string; credentialId?: string },
  ) => request<ApiSmartCaSigningTransaction>(`/api/v1/investor/loans/${loanId}/application-contract/smart-ca/transactions`, {
    body: JSON.stringify(payload ?? {}),
    method: 'POST',
  }).then(normalizeSmartCaTransaction),
  getCurrentInvestorSmartCaSigningTransaction: (loanId: string) => request<ApiSmartCaSigningTransaction | null>(`/api/v1/investor/loans/${loanId}/application-contract/smart-ca/current-transaction`).then(normalizeOptionalSmartCaTransaction),
  getInvestorSmartCaSigningTransaction: (loanId: string, transactionId: string) => request<ApiSmartCaSigningTransaction>(`/api/v1/investor/loans/${loanId}/application-contract/smart-ca/transactions/${transactionId}`).then(normalizeSmartCaTransaction),
  confirmInvestorSmartCaSigningTransaction: (loanId: string, transactionId: string) => request<ApiSmartCaSigningTransaction>(`/api/v1/investor/loans/${loanId}/application-contract/smart-ca/transactions/${transactionId}/confirm`, {
    method: 'POST',
  }).then(normalizeSmartCaTransaction),
  createSmartCaSigningTransaction: (loanId: string, contractId: string, credentialId?: string) => request<ApiSmartCaSigningTransaction>(`/api/v1/borrower/loans/${loanId}/application-contract/smart-ca/transactions`, {
    body: JSON.stringify({ contractId, credentialId }),
    method: 'POST',
  }).then(normalizeSmartCaTransaction),
  smartCaConnection: () => request<ApiSmartCaConnection>('/api/v1/borrower/smart-ca/connection'),
  startSmartCaAuthorization: (redirectTarget?: string) => request<ApiSmartCaAuthorization>('/api/v1/borrower/smart-ca/authorization', {
    body: redirectTarget ? JSON.stringify({ redirectTarget }) : undefined,
    method: 'POST',
  }),
  checkSmartCaCertificate: (loanId: string, citizenId: string) => request<{
    available: boolean;
    signingReadiness: string;
    blocker: string;
  }>(`/api/v1/borrower/loans/${loanId}/application-contract/smart-ca/certificate`, {
    method: 'POST', body: JSON.stringify({ citizenId }),
  }),
  disconnectSmartCa: () => request<ApiSmartCaConnection>('/api/v1/borrower/smart-ca/connection', {
    method: 'DELETE',
  }),
  smartCaCredentials: () => request<ApiSmartCaCredential[]>('/api/v1/borrower/smart-ca/credentials'),
  getCurrentSmartCaSigningTransaction: (loanId: string) => request<ApiSmartCaSigningTransaction | null>(`/api/v1/borrower/loans/${loanId}/application-contract/smart-ca/current-transaction`).then(normalizeOptionalSmartCaTransaction),
  getSmartCaSigningTransaction: (loanId: string, transactionId: string) => request<ApiSmartCaSigningTransaction>(`/api/v1/borrower/loans/${loanId}/application-contract/smart-ca/transactions/${transactionId}`).then(normalizeSmartCaTransaction),
  confirmSmartCaSigningTransaction: (loanId: string, transactionId: string) => request<ApiSmartCaSigningTransaction>(`/api/v1/borrower/loans/${loanId}/application-contract/smart-ca/transactions/${transactionId}/confirm`, {
    method: 'POST',
  }).then(normalizeSmartCaTransaction),
  signLoanApplicationContract: (
    loanId: string,
    contractId: string,
    input: {
      consentAccepted: boolean;
      signatureMethod: LoanApplicationSignatureMethod;
      transactionId?: string;
      providerTransactionId?: string;
      signatureData?: string;
    },
  ) => request<ApiLoanApplicationContract>(`/api/v1/borrower/loans/${loanId}/application-contract/sign`, {
    body: JSON.stringify({ ...input, contractId }),
    method: 'POST',
  }),
  getContract: (loanId: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract`),
  createContract: (loanId: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract`, {
    method: 'POST',
  }),
  signContract: (loanId: string, input: {
    consentAccepted: boolean;
    signatureMethod: 'HANDWRITTEN' | 'SMART_CA';
    signatureData?: string;
    transactionId?: string;
  }) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/contract/sign`, {
    body: JSON.stringify(input),
    method: 'POST',
  }),
  finalContract: (loanId: string) => request<ApiContract>(`/api/v1/borrower/loans/${loanId}/final-contract`),
  finalContractContent: (loanId: string) => authenticatedRequest(`/api/v1/borrower/loans/${loanId}/final-contract/content`, {
    method: 'GET',
  }),
  investorFinalContract: (loanId: string) => request<ApiContract>(`/api/v1/investor/loans/${loanId}/final-contract`),
  investorFinalContractContent: (loanId: string) => authenticatedRequest(`/api/v1/investor/loans/${loanId}/final-contract/content`, {
    method: 'GET',
  }),
  async scheduleSummary(loan: ApiLoan, refresh = false): Promise<ScheduleSummary> {
    const syncedAt = loan.servicingScheduleSyncedAt;
    const age = syncedAt ? Date.now() - Date.parse(syncedAt) : Infinity;
    if (!refresh && loan.servicingScheduleAvailable && loan.servicingSummary && syncedAt && age >= 0 && age < 15 * 60_000) {
      return { ...loan.servicingSummary, syncedAt };
    }
    return financeApi.officialSchedule(loan.id);
  },
  officialSchedule: (loanId: string) => request<ApiOfficialRepaymentSchedule>(`/api/v1/borrower/loans/${loanId}/repayment-schedule`),
  rescheduleEligibility: (loanId: string) => request<ApiRescheduleEligibility>(`/api/v1/borrower/loans/${loanId}/reschedule/eligibility`),
  previewReschedule: (loanId: string, input: ReschedulePreviewInput) => request<ApiReschedulePreview>(`/api/v1/borrower/loans/${loanId}/reschedule/preview`, {
    body: JSON.stringify(input),
    method: 'POST',
  }),
  submitRescheduleRequest: (loanId: string, input: { proposalToken: string; proposalHash: string; reason: string; smartOtp: string }) =>
    request<ApiRescheduleRequest>(`/api/v1/borrower/loans/${loanId}/reschedule-requests`, {
      body: JSON.stringify(input),
      method: 'POST',
    }),
  borrowerRescheduleRequest: (loanId: string, requestId?: string) => {
    const query = requestId ? `?requestId=${encodeURIComponent(requestId)}` : '';
    return request<ApiBorrowerRescheduleRequest>(`/api/v1/borrower/loans/${loanId}/reschedule-requests/current${query}`);
  },
  rescheduleVoteDetail: (requestId: string) => request<ApiRescheduleVoteDetail>(`/api/v1/investor/reschedule-votes/${requestId}`),
  castRescheduleVote: (requestId: string, decision: 'APPROVE' | 'REJECT', smartOtp: string) =>
    request<ApiRescheduleVoteDetail>(`/api/v1/investor/reschedule-votes/${requestId}`, {
      body: JSON.stringify({ decision, smartOtp }),
      method: 'POST',
    }),
  payoffQuote: (loanId: string) => request<ApiPayoffQuote>(`/api/v1/borrower/loans/${loanId}/payoff-quote`),
  requestFullPayoff: (loanId: string, input: { quoteToken: string; idempotencyKey: string; transactionPin: string; smartOtp: string }) => request<ApiPayoffResult>(`/api/v1/borrower/loans/${loanId}/payoff`, {
    body: JSON.stringify(input),
    method: 'POST',
  }),
  investments: async () => {
    const res = await request<ApiInvestment[] | ApiPaginatedInvestments>('/api/v1/investor/investments');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.items)) return res.items;
    return [];
  },
  investmentsPage: (params: { page: number; limit: number; status?: string }) => {
    const search = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
    });
    if (params.status) search.set('status', params.status);
    return request<ApiPaginatedInvestments>(`/api/v1/investor/investments?${search.toString()}`);
  },
  investmentSummary: () => request<ApiInvestmentSummary>('/api/v1/investor/investments/summary'),
  investorSettlementPreview: (investmentId: string) => request<ApiInvestorSettlementPreview>(
    `/api/v1/investor/investments/${encodeURIComponent(investmentId)}/settlement-request-preview`,
  ),
  createInvestorSettlementRequest: (investmentId: string, input: { transactionPin: string; smartOtp: string }) => request<ApiInvestorSettlementRequest>(
    `/api/v1/investor/investments/${encodeURIComponent(investmentId)}/settlement-requests`,
    { body: JSON.stringify(input), method: 'POST' },
  ),
  investorSettlementRequests: () => request<ApiInvestorSettlementRequest[]>('/api/v1/investor/settlement-requests'),
  investorSettlementRequest: (requestId: string) => request<ApiInvestorSettlementRequest>(
    `/api/v1/investor/settlement-requests/${encodeURIComponent(requestId)}`,
  ),
  voteInvestorSettlement: (requestId: string, input: { decision: 'APPROVE' | 'REJECT'; transactionPin: string; smartOtp: string }) => request<ApiInvestorSettlementRequest>(
    `/api/v1/investor/settlement-requests/${encodeURIComponent(requestId)}/vote`,
    { body: JSON.stringify(input), method: 'POST' },
  ),
  cancelInvestorSettlement: (requestId: string) => request<ApiInvestorSettlementRequest>(
    `/api/v1/investor/settlement-requests/${encodeURIComponent(requestId)}/cancel`,
    { method: 'POST' },
  ),
  borrowerInvestorSettlementRequests: () => request<ApiInvestorSettlementRequest[]>('/api/v1/borrower/settlement-requests'),
  borrowerInvestorSettlementRequest: (requestId: string) => request<ApiInvestorSettlementRequest>(
    `/api/v1/borrower/settlement-requests/${encodeURIComponent(requestId)}`,
  ),
  acceptInvestorSettlement: (requestId: string, input: { quoteId: string; quoteToken: string; transactionPin: string; smartOtp: string }) => request<ApiInvestorSettlementRequest>(
    `/api/v1/borrower/settlement-requests/${encodeURIComponent(requestId)}/accept`,
    { body: JSON.stringify(input), method: 'POST' },
  ),
  rejectInvestorSettlement: (requestId: string, input: { transactionPin: string; smartOtp: string }) => request<ApiInvestorSettlementRequest>(
    `/api/v1/borrower/settlement-requests/${encodeURIComponent(requestId)}/reject`,
    { body: JSON.stringify(input), method: 'POST' },
  ),
  investmentExitPreview: (investmentId: string) => request<{
    accruedInterestHandling: 'WAIVED_TO_BUYER';
    annualInterestRate: string | null;
    currency: string;
    eligiblePrincipal: number;
    fee: number;
    interestReceived: number;
    investmentId: string;
    loanId: string;
    loanReferenceCode: string | null;
    maturityDate: string | null;
    remainingDays: number | null;
    status: string;
    termMonths: number;
    transferPrice: number;
  }>(`/api/v1/investor/investments/${encodeURIComponent(investmentId)}/exit-preview`),
  createInvestmentExit: (investmentId: string, input: { acceptTerms: true; acceptAccruedInterestWaiver: true; transactionPin: string; smartOtp: string; requestedPrincipal?: string }) => request<ApiInvestorExitRequest>(
    `/api/v1/investor/investments/${encodeURIComponent(investmentId)}/exit-requests`,
    { body: JSON.stringify(input), method: 'POST' },
  ),
  investorExitListings: () => request<ApiInvestorExitListing[]>('/api/v1/investor/investment-exits/listings'),
  investorExitsMine: () => request<{ requests: ApiInvestorExitRequest[]; transfers: ApiInvestmentTransfer[] }>('/api/v1/investor/investment-exits/mine'),
  cancelInvestorExit: (exitRequestId: string) => request<ApiInvestorExitRequest>(
    `/api/v1/investor/investment-exits/${encodeURIComponent(exitRequestId)}/cancel`,
    { method: 'POST' },
  ),
  acceptInvestorExit: (exitRequestId: string, input: { acceptTerms: true; transactionPin: string; smartOtp: string }) => request<{
    request: ApiInvestorExitRequest;
    transfer: ApiInvestmentTransfer;
    buyerInvestmentId: string;
  }>(`/api/v1/investor/investment-exits/${encodeURIComponent(exitRequestId)}/accept`, {
    body: JSON.stringify(input),
    method: 'POST',
  }),
  investmentConstraints: () => request<ApiInvestmentConstraints>('/api/v1/investor/constraints'),
  investorLoanProducts: () => request<ApiInvestorLoanProduct[]>('/api/v1/investor/loan-products'),
  marketplace: async () => {
    const res = await request<ApiLoan[] | { items: ApiLoan[] }>('/api/v1/investor/loans');
    if (Array.isArray(res)) return res;
    if (res && Array.isArray(res.items)) return res.items;
    return [];
  },
  marketplacePage: (params: { page: number; limit: number; sortBy: string; sortOrder: 'asc' | 'desc' }) => {
    const search = new URLSearchParams({
      page: String(params.page),
      limit: String(params.limit),
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
    });
    return request<ApiPaginatedLoans>(`/api/v1/investor/loans?${search.toString()}`);
  },
  notifications: () => request<ApiNotification[]>('/api/v1/notifications'),
  markNotificationRead: (id: string) => request<{ count: number }>(`/api/v1/notifications/${id}/read`, {
    method: 'PATCH',
  }),
  markAllNotificationsRead: () => request<{ count: number }>('/api/v1/notifications/read-all', {
    method: 'PATCH',
  }),
  payments: () => request<ApiPayment[]>('/api/v1/payments'),
  requestRepayment: (loanId: string, installmentNumber: number, transactionPin: string, smartOtp: string, idempotencyKey: string) => request<ApiPayment>('/api/v1/payments/repayments', {
    body: JSON.stringify({ loanId, installmentNumber, transactionPin, smartOtp, idempotencyKey }),
    method: 'POST',
  }),
};

export function useFinanceResource<T>(
  load: () => Promise<T>,
  { autoLoad = true }: { autoLoad?: boolean } = {},
) {
  const requestSequence = useRef({ value: 0 });
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    const sequence = ++requestSequence.current.value;
    const isCurrent = () => sequence === requestSequence.current.value;
    setLoading(true);
    setError(null);
    void load()
      .then((value) => { if (isCurrent()) setData(value); })
      .catch((reason: unknown) => { if (isCurrent()) setError(reason); })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { if (isCurrent()) requestSequence.current.value++; };
  }, [load]);

  useEffect(() => {
    const sequence = requestSequence.current;
    const timeout = autoLoad ? setTimeout(reload, 0) : undefined;
    return () => {
      clearTimeout(timeout);
      sequence.value++;
    };
  }, [autoLoad, reload]);
  return { data, error, loading, reload };
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof FinanceApiError) {
    if (error.code === 'PARTIAL_INVESTMENT_EXIT_NOT_SUPPORTED') return 'Chuyển nhượng một phần chưa được hỗ trợ. Bạn chỉ có thể chuyển toàn bộ dư nợ gốc còn lại.';
    if (error.code === 'INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_OVERDUE_LOAN') return 'Khoản vay đang quá hạn nên chưa thể chuyển nhượng.';
    if (error.code === 'INVESTMENT_TRANSFER_NOT_ALLOWED_FOR_DEFAULTED_LOAN') return 'Khoản vay đã chuyển xử lý nợ nên chưa thể chuyển nhượng.';
    if (error.code === 'INVESTMENT_EXIT_NOT_ELIGIBLE') return 'Khoản đầu tư không còn đủ điều kiện chuyển nhượng.';
    if (error.code === 'ACTIVE_EXIT_REQUEST_EXISTS') return 'Khoản đầu tư này đã có yêu cầu chuyển nhượng đang mở.';
    if (error.code === 'EXIT_REQUEST_ALREADY_MATCHED') return 'Listing đã được nhà đầu tư khác nhận.';
    if (error.code === 'EXIT_REQUEST_NOT_CANCELLABLE') return 'Yêu cầu đã được nhận mua hoặc đang thanh toán nên không thể hủy.';
    if (error.code === 'EXIT_QUOTE_STALE') return 'Dư nợ đã thay đổi. Listing cũ đã đóng; hãy tải lại và xác nhận giá mới.';
    if (error.code === 'INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT') return 'Khoản chi trả gốc hoặc lãi trước đó chưa hoàn tất. Vui lòng chờ đối soát trước khi chuyển nhượng.';
    if (error.code === 'INVESTMENT_TRANSFER_IN_PROGRESS') return 'Chuyển nhượng đang được xử lý hoặc đối soát. Vui lòng thử lại sau.';
    if (error.code === 'SMART_CA_TRANSACTION_NOT_FOUND') return 'SmartCA signing transaction was not found.';
    if (error.code === 'SMART_CA_CONNECTION_REQUIRED') return 'Bạn cần liên kết lại tài khoản VNPT SmartCA.';
    if (error.code === 'SMART_CA_OAUTH_STATE_INVALID') return 'Phiên liên kết SmartCA đã hết hạn. Vui lòng liên kết lại.';
    if (error.code === 'SMART_CA_OAUTH_FAILED') return 'Không thể hoàn tất liên kết SmartCA. Vui lòng thử lại.';
    if (error.code === 'SMART_CA_IDENTITY_NOT_MATCHED') return 'Thông tin tài khoản SmartCA không phù hợp với hồ sơ eKYC. Vui lòng sử dụng tài khoản SmartCA cá nhân đăng ký bằng CCCD chính chủ.';
    if (error.code === 'SMART_CA_CREDENTIAL_INVALID') return 'Chứng thư SmartCA đã chọn không còn hợp lệ.';
    if (error.code === 'SMART_CA_CREDENTIAL_SELECTION_REQUIRED') return 'Vui lòng chọn một chứng thư SmartCA để ký.';
    if (error.code === 'SMART_CA_TRANSACTION_EXPIRED') return 'Giao dịch SmartCA đã hết hạn. Vui lòng tạo giao dịch mới.';
    if (error.code === 'SMART_CA_TRANSACTION_NOT_SIGNED') return 'Giao dịch chưa được xác nhận trên ứng dụng VNPT SmartCA.';
    if (error.code === 'SMART_CA_CONTRACT_MISMATCH') return 'Hợp đồng đã thay đổi. Vui lòng tải lại và tạo giao dịch ký mới.';
    if (error.code === 'SMART_CA_PROVIDER_UNAVAILABLE') return 'VNPT SmartCA đang tạm thời không khả dụng. Vui lòng thử lại sau.';
    if (error.code === 'SMART_CA_PROVIDER_REJECTED') return 'Yêu cầu ký đã bị từ chối trên VNPT SmartCA.';
    if (error.code === 'SMART_CA_PROVIDER_UNAVAILABLE' || error.code === 'SMART_CA_NOT_CONFIGURED') return 'SmartCA is temporarily unavailable.';
    if (error.code === 'BANK_NOT_SUPPORTED') return 'Ngân hàng mô phỏng này chưa được hỗ trợ.';
    if (error.code === 'BANK_SAVINGS_PRODUCT_NOT_FOUND') return 'Tài khoản HD Bank mô phỏng chưa sẵn sàng. Vui lòng thử lại sau.';
    if (error.code === 'BANK_ACCOUNT_ACTIVATION_FAILED' || error.code === 'BANK_ACCOUNT_LINK_FAILED') return 'Không thể liên kết tài khoản ngân hàng mô phỏng. Vui lòng thử lại.';
    if (error.code === 'SAVINGS_ACCOUNT_NOT_FOUND') return 'Savings account was not found.';
    if (error.code === 'SAVINGS_ACCOUNT_NOT_ACTIVE') return 'Savings account is not active.';
    if (error.code === 'INSUFFICIENT_FUNDS') return 'Insufficient available funds for this transaction.';
    if (error.code === 'INSUFFICIENT_BALANCE') return 'Số dư khả dụng không đủ cho giao dịch này.';
    if (error.code === 'INVALID_PAYMENT_SOURCE') return 'The payment source is invalid.';
    if (error.code === 'FINANCIAL_TRANSFER_PENDING_RECONCILIATION') return 'The transaction is pending reconciliation. Please retry later.';
    if (error.code === 'INVALID_LOAN_ID') return 'Loan request is invalid. Please return to the loan list.';
    if (error.code === 'LOAN_INTEREST_RATE_OUT_OF_RANGE') return 'Lãi suất yêu cầu không hợp lệ.';
    if (error.code === 'LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT') {
      return error.detail && error.detail !== error.code
        ? error.detail
        : 'Số tiền vay không nằm trong hạn mức cho phép.';
    }
    if (error.code === 'ELIGIBILITY_CHANGED') {
      return error.detail && error.detail !== error.code
        ? error.detail
        : 'Bạn hiện chưa đủ điều kiện vay khoản mới theo chính sách tín dụng.';
    }
    if (error.code === 'LOAN_TERM_INVALID') return 'Kỳ hạn vay không hợp lệ.';
    if (error.code === 'LOAN_NOT_ACTIVE') return 'Khoản vay chưa có lịch trả nợ chính thức.';
    if (error.code === 'LOAN_NOT_FOUND') return 'Không tìm thấy khoản vay.';
    if (error.code === 'LOAN_NOT_PROVISIONED') return 'Khoản vay chưa được giải ngân.';
    if (error.code === 'REPAYMENT_SCHEDULE_UNAVAILABLE') return 'Lịch trả nợ chính thức chưa sẵn sàng từ Core Banking.';
    if (error.code === 'RESCHEDULE_REQUEST_NOT_FOUND') return 'Không tìm thấy yêu cầu cơ cấu của khoản vay.';
    if (error.code === 'RESCHEDULE_REQUEST_EXISTS') return 'Khoản vay đang có một yêu cầu cơ cấu chưa kết thúc.';
    if (error.code === 'RESCHEDULE_NOT_ELIGIBLE') return 'Khoản vay hiện không đủ điều kiện cơ cấu.';
    if (error.code === 'RESCHEDULE_PROPOSED_DATE_INVALID') return 'Ngày thanh toán mới phải sau hạn ban đầu và cách ngày gửi ít nhất 3 ngày.';
    if (error.code === 'RESCHEDULE_MAX_TERM_EXCEEDED') return 'Tổng thời hạn sau cơ cấu không được vượt quá 24 tháng.';
    if (error.code === 'RESCHEDULE_PROPOSAL_EXPIRED' || error.code === 'RESCHEDULE_PROPOSAL_STALE') return 'Phương án đã hết hiệu lực. Vui lòng lập lại phương án mới.';
    if (error.code === 'RESCHEDULE_VOTING_CLOSED') return 'Phiên biểu quyết đã kết thúc.';
    if (error.code === 'RESCHEDULE_VOTE_ALREADY_CAST') return 'Phiếu đã được ghi nhận và không thể thay đổi.';
    if (error.code === 'FINERACT_UNAVAILABLE') return 'Không thể kết nối đến hệ thống Core Banking. Vui lòng thử lại sau.';
    if (error.code === 'REPAYMENT_NOT_DUE') return 'Khoản vay hiện không có kỳ phải thanh toán.';
    if (error.code === 'REPAYMENT_INSTALLMENT_INVALID') return 'Kỳ thanh toán không hợp lệ.';
    if (error.code === 'REPAYMENT_IN_PROGRESS') return 'Một giao dịch thanh toán khoản vay đang được xử lý. Vui lòng chờ hoàn tất.';
    if (error.code === 'PAYOFF_QUOTE_STALE') return 'Số tiền tất toán đã thay đổi hoặc báo giá đã hết hạn. Vui lòng kiểm tra lại số tiền mới.';
    if (error.code === 'EARLY_SETTLEMENT_NOT_ALLOWED_FOR_DEFAULTED_LOAN') return 'Khoản vay đã chuyển xử lý nợ; không thể tất toán qua luồng thông thường.';
    if (error.code === 'PAYOFF_NOT_AVAILABLE') return 'Khoản vay hiện không thể tất toán. Vui lòng kiểm tra lại trạng thái khoản vay.';
    if (error.code === 'LOAN_DOCUMENT_UNAVAILABLE') return 'The contract document is temporarily unavailable. Please try again.';
    if (error.code === 'LOAN_PREVIEW_STALE') return 'Điều khoản sản phẩm đã thay đổi. Vui lòng xem lại lịch trả nợ dự kiến.';
    if (error.code === 'LOAN_PREVIEW_REQUIRED') return 'Vui lòng xem và xác nhận dự toán trước khi nộp yêu cầu vay.';
    if (error.code === 'SMART_OTP_NOT_ACTIVE') return 'Bạn cần kích hoạt Smart OTP trước khi thực hiện giao dịch.';
    if (error.code === 'SMART_OTP_INVALID' || error.code === 'SMART_OTP_REPLAYED') return 'Smart OTP không hợp lệ, đã hết hạn hoặc đã được sử dụng.';
    if (error.code === 'SMART_OTP_LOCKED') return 'Smart OTP đang tạm khóa do nhập sai quá nhiều lần.';
    if (error.code === 'TRANSACTION_PIN_NOT_CONFIGURED') return 'Bạn cần thiết lập Transaction PIN trước khi đầu tư.';
    if (error.code === 'TRANSACTION_PIN_INVALID') return 'Transaction PIN không hợp lệ.';
    if (error.code === 'TRANSACTION_PIN_LOCKED') return 'Transaction PIN đang tạm khóa. Vui lòng thử lại sau.';
    if (error.code === 'INVESTMENT_LIMIT_EXCEEDED') return 'Số tiền đầu tư không nằm trong giới hạn hoặc không đúng bội số cho phép.';
    if (error.code === 'INVALID_DECIMAL_VALUE') return 'Số tiền đầu tư phải là số nguyên VND hợp lệ.';
    if (error.code === 'CONTRACT_ALREADY_SIGNED') return 'Hợp đồng này đã được ký.';
    if (error.code === 'SIGNATURE_METHOD_INVALID') return 'Phương thức ký không hợp lệ.';
    if (error.code === 'SIGNATURE_UPLOAD_FAILED' || error.code === 'SIGNATURE_CAPTURE_FAILED') return 'Không thể lưu chữ ký. Vui lòng thử lại.';
    if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (error.status === 403) return 'Tài khoản không có quyền xem dữ liệu này.';
    if (error.status >= 400) {
      return error.detail && error.detail !== error.code
        ? `${error.detail} [${error.code}]`
        : `Không thể xử lý yêu cầu. Vui lòng kiểm tra lại thông tin và thử lại. [${error.code}]`;
    }
    if (error.status === 0) return 'Chưa cấu hình địa chỉ API cho ứng dụng.';
  }
  if (error instanceof Error && error.message === 'Địa chỉ mở trong trình duyệt không hợp lệ.') {
    return error.message;
  }
  return 'Không thể kết nối máy chủ. Vui lòng thử lại.';
}
