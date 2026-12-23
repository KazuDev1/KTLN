export interface InvestmentItem {
  fundingPercentage: number | null;
  canRefund: boolean;
  canRetryFunding: boolean;
  id: string;
  referenceCode?: string | null;
  investorId: string;
  investorName: string | null;
  investorEmail: string | null;
  loanId: string;
  loanStatus: string | null;
  loanAmount: number | null;
  loanFundedAmount: number | null;
  amount: number | null;
  status: string;
  fundingState?: string;
  refundState?: string;
  blockchainTxId: string | null;
  createdAt: string;
}

export interface InvestmentLoanGroup {
  loanId: string;
  referenceCode?: string | null;
  loanStatus: string | null;
  loanAmount: number | null;
  loanFundedAmount: number | null;
  fundingPercentage: number | null;
  investmentCount: number;
  totalAmount: number;
  latestCreatedAt: string | null;
  items: InvestmentItem[];
}

export interface InvestmentListResponse {
  items: InvestmentItem[];
  groups?: InvestmentLoanGroup[];
  total: number;
  totalGroups?: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    committedAmount: number;
    activeLoanCount: number;
    statusBreakdown: Record<string, number>;
  };
}

export interface InvestorSettlementRequestItem {
  timeWindowSnapshot?: Record<string, unknown> | null;
  votingSummary?: {
    approvedOutstandingOwnershipCents: string;
    totalOutstandingOwnershipCents: string;
    approvedVotingPowerPercent: number;
  };
  id: string;
  loanId: string;
  borrowerId: string;
  initiatorInvestorId: string;
  initiatorName?: string | null;
  borrowerName?: string | null;
  loanReferenceCode?: string | null;
  loanPurpose?: string | null;
  initiatingInvestmentId: string;
  settlementInitiator: "INVESTOR_REQUEST";
  status: string;
  expiresAt: string;
  ownershipSnapshot: Array<Record<string, unknown>>;
  voters: Array<Record<string, unknown>>;
  platformFeeTotal: number;
  platformFeeAllocations: Array<Record<string, unknown>>;
  previewSnapshot: Record<string, unknown> | null;
  quoteSnapshot: Record<string, unknown> | null;
  borrowerDecision: Record<string, unknown> | null;
  agreementEvidence: Array<Record<string, unknown>>;
  paymentId: string | null;
  failureCode: string | null;
  failureMessageSafe: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface InvestorSettlementMovementItem {
  id: string;
  type: string;
  status: string;
  amount: number;
  fromUserId: string | null;
  toUserId: string | null;
  idempotencyKey: string;
  fineractTransactionId: string | null;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface InvestorSettlementDetail extends InvestorSettlementRequestItem {
  participantNames?: Record<string, string>;
  investmentReferenceCodes?: Record<string, string | null>;
  movements: InvestorSettlementMovementItem[];
  platformFeeLedger: {
    status: string;
    feeAmount: number;
    idempotencyKey: string;
    platformAccountId: string;
    lastFailureCode: string | null;
  } | null;
  payment: {
    id: string;
    referenceCode?: string | null;
    status: string;
    amount: number;
    earlySettlementFeeAmount: number;
    allocationStatus: string | null;
    completedAt: string | null;
    settlementAllocations: Array<Record<string, unknown>> | null;
    providerSubmissionStartedAt: string | null;
  } | null;
}

export type SigningStatus = "PENDING" | "SIGNED" | "DECLINED" | "EXPIRED";

export interface ContractSigning {
  contractId: string;
  loanId: string;
  referenceCode: string;
  version: number;
  documentHash: string;
  status: "PENDING" | "ACTIVE" | "CANCELLED" | "COMPLETED";
  signingStatus: SigningStatus;
  amount: number;
  termMonths: number;
  annualInterestRate: number;
  generatedAt: string;
  deadlineAt: string;
  cancelledAt?: string | null;
  signedCount: number;
  totalCount: number;
  signers: {
    id: string;
    displayName: string;
    role: "BORROWER" | "INVESTOR";
    amount: number;
    status: SigningStatus | "SIGNING";
    signatureMethod?: "HANDWRITTEN" | "SMART_CA" | null;
    signedAt?: string | null;
    declinedAt?: string | null;
  }[];
}

export interface ContractItem {
  signing?: ContractSigning | null;
  canViewSignedPdf?: boolean;
  id: string;
  referenceCode?: string | null;
  userId: string;
  borrowerName: string | null;
  borrowerEmail: string | null;
  loanId: string | null;
  loanStatus: string | null;
  type: string;
  scope: string;
  version: number;
  status: string;
  signatureMethod: string | null;
  smartCaTransactionId: string | null;
  smartCaProviderTransactionId: string | null;
  smartCaCertificateStatus: string | null;
  documentHash: string;
  documentSizeBytes: number | null;
  generatedAt: string | null;
  createdAt: string;
}

export interface ContractListResponse {
  items: ContractItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    signedCount: number;
    statusBreakdown: Record<string, number>;
  };
}

export interface PaymentItem {
  id: string;
  referenceCode?: string | null;
  userId: string;
  payerName: string | null;
  payerEmail: string | null;
  loanId: string | null;
  installmentNumber?: number | null;
  loanStatus: string | null;
  type: string;
  status: string;
  amount: number | null;
  principalAmount: number | null;
  interestAmount: number | null;
  penaltyAmount: number | null;
  /** Legacy aggregate remains available; components may be unknown in historical records. */
  chargeBreakdown?: {
    overduePrincipalInterest: number | null;
    lateInterestOnUnpaidInterest: number | null;
    violationPenalty: number | null;
    unclassifiedOverdueCharges: number;
    overdueComponentStatus: "CLASSIFIED" | "UNCLASSIFIED";
  } | null;
  normalInterest?: number | null;
  earlySettlementFee?: number | null;
  externalReference: string | null;
  allocationStatus: string | null;
  blockchainTxId: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface PaymentListResponse {
  items: PaymentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    completedCount: number;
    completedAmount: number;
    statusBreakdown: Record<string, number>;
  };
}

export interface RoleCatalogEntry {
  code: string;
  description: string;
  permissions?: string[];
  staffCount?: number;
  activeStaffCount?: number;
  revision?: number;
  lockedPermissions?: string[];
}

export interface RoleCatalogResponse {
  matrix: Array<{
    id: string;
    group: string;
    label: string;
    roles?: string[];
    actions: Partial<Record<"VIEW" | "CREATE" | "UPDATE" | "DELETE", string>>;
  }>;
  specialPermissions: string[];
  roles: Array<
    RoleCatalogEntry & {
      permissions: string[];
      staffCount: number;
      activeStaffCount: number;
    }
  >;
  permissions: Array<{ code: string; description: string }>;
  p2pRoles: Array<{ code: string; description: string }>;
}

export interface OversightQuery {
  signingStatus?: SigningStatus;
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  scope?: string;
  loanId?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
  groupBy?: "loan";
}

export interface AutoInvestQuery {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}

export interface AutoInvestExecutionQuery {
  page?: number;
  limit?: number;
  status?: string;
  investorId?: string;
  loanId?: string;
  search?: string;
}

export interface AutoInvestConfigItem {
  id: string;
  investorId: string;
  investorName: string | null;
  investorEmail: string | null;
  investorPhone: string | null;
  mandateCode: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  totalBudget: number;
  remainingBudget: number;
  activePrincipal: number;
  reservedAmount: number;
  perLoanAmount: number;
  perBorrowerLimit: number;
  minInterestRate: number;
  maxInterestRate: number;
  riskLevels: Array<"LOW" | "MEDIUM" | "HIGH">;
  termRanges: Array<{ minMonths: number; maxMonths: number }>;
  matchedCount: number;
  matchedTotalAmount: number;
  lastMatchedAt: string | null;
  signedAt: string | null;
  updatedAt: string | null;
}

export interface AutoInvestConfigListResponse {
  items: AutoInvestConfigItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalConfigs: number;
    activeCount: number;
    pausedCount: number;
    cancelledCount: number;
    totalActiveBudget: number;
    totalActivePrincipal: number;
    totalMatchedExecutions: number;
  };
}

export interface AutoInvestExecutionItem {
  id: string;
  configId: string;
  investorId: string;
  investorName: string | null;
  investorEmail: string | null;
  loanId: string;
  loanReferenceCode: string | null;
  loanStatus: string | null;
  investmentId: string | null;
  amount: number;
  unitCount: number | null;
  status: string;
  failureCode: string | null;
  createdAt: string;
}

export interface AutoInvestExecutionListResponse {
  items: AutoInvestExecutionItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
