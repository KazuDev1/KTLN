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
  blockchainTxId: string | null;
  createdAt: string;
}

export interface InvestmentListResponse {
  items: InvestmentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    committedAmount: number;
    activeLoanCount: number;
    statusBreakdown: Record<string, number>;
  };
}

export interface InvestorExitRequestItem {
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
  expiresAt: string | null;
  transferId: string | null;
  failureCode: string | null;
}

export interface InvestorExitTimelineItem {
  id: string;
  type: string;
  status: string;
  amount: number;
  fromUserId: string | null;
  toUserId: string | null;
  idempotencyKey: string;
  providerReference: string | null;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface InvestorExitDetail {
  request: InvestorExitRequestItem;
  transfer: {
    id: string;
    principalTransferred: number;
    transferPrice: number;
    status: string;
    effectiveAt: string | null;
    failureCode?: string | null;
    sellerOutstandingBefore: number;
    sellerOutstandingAfter: number;
    buyerOutstandingBefore: number;
    buyerOutstandingAfter: number;
    sellerAcceptance: Record<string, unknown> | null;
    buyerAcceptance: Record<string, unknown> | null;
    agreementSnapshot: Record<string, unknown> | null;
  } | null;
  sellerAcceptance: Record<string, unknown> | null;
  buyerAcceptance: Record<string, unknown> | null;
  timeline: InvestorExitTimelineItem[];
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
    status: string;
    amount: number;
    earlySettlementFeeAmount: number;
    allocationStatus: string | null;
    completedAt: string | null;
    settlementAllocations: Array<Record<string, unknown>> | null;
    providerSubmissionStartedAt: string | null;
  } | null;
}

export interface ContractItem {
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
  page?: number;
  limit?: number;
  status?: string;
  type?: string;
  scope?: string;
  loanId?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
}
