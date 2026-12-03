import type { CreditRating } from "@/lib/credit-ratings";
import type { BorrowingCapacity } from "@/components/cards/borrowing-capacity-card";
export type CustomerKind = "borrower" | "investor";

export type CustomerQuery = {
  page: number;
  limit: number;
  search?: string;
  status?: string;
  ekycStatus?: string;
  creditRating?: string;
  fromDate?: string;
  toDate?: string;
  sortBy?: "createdAt" | "creditScore";
  sortOrder?: "asc" | "desc";
};

export interface BorrowerListItem {
  id: string;
  fullName: string;
  phoneNumber: string | null;
  email: string | null;
  ekycStatus: string;
  creditScore: number | null;
  creditRating: CreditRating | null;
  creditLimit: number | null;
  debtGroup: number | null;
  loanCount: number;
  activeLoanCount: number;
  totalBorrowedAmount: number;
  createdAt: string | null;
  updatedAt: string | null;
  lastLoginAt: string | null;
  status: string;
}

export interface InvestorListItem {
  id: string;
  fullName: string;
  phoneNumber: string | null;
  email: string | null;
  ekycStatus: string;
  investmentCount: number;
  activeInvestmentCount: number;
  totalInvestedAmount: number;
  riskTolerance: string | null;
  investmentTier: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastLoginAt: string | null;
  status: string;
}

export interface BorrowerSummary {
  totalBorrowers: number;
  ekycApproved: number;
  ekycIncomplete: number;
  activeBorrowers: number;
}

export interface InvestorSummary {
  totalInvestors: number;
  ekycApproved: number;
  activeAccounts: number;
  totalInvestedAmount: number;
}

export interface CustomerListResponse<TItem, TSummary> {
  items: TItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  summary: TSummary;
}

export interface CustomerUser {
  id: string;
  fullName: string;
  phoneNumber: string;
  email: string | null;
  status: string;
  primaryRole: string;
  roles: string[];
  ekycStatus: string;
  dateOfBirth: string | null;
  gender: string | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface EkycDetail {
  id: string | null;
  status: string | null;
  documentType: string | null;
  citizenIdMasked: string | null;
  fullName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string | null;
  permanentAddress: string | null;
  currentAddress: string | null;
  livenessResult: boolean | null;
  faceMatchScore: number | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  expiredAt: string | null;
  retryCount: number;
  createdAt: string | null;
  updatedAt: string | null;
  images?: Array<{ side: string; url: string }> | null;
  frontCardUrl?: string | null;
  backCardUrl?: string | null;
  selfieUrl?: string | null;
}

export interface FineractDetail {
  client: {
    id: string | null;
    clientId: string;
    accountNo: string | null;
    officeId: string | null;
    status: string;
    activatedAt: string | null;
    syncStatus: string;
    lastSyncedAt: string | null;
  } | null;
  savingsAccounts: Array<{
    id: string;
    fineractClientId: string;
    fineractSavingsAccountId: string;
    fineractProductId: string;
    accountNo: string | null;
    status: string;
    activatedAt: string | null;
    bankCode: string | null;
    bankName: string | null;
    currency: string | null;
    provider: string;
    isDefault: boolean;
    linkedAt: string | null;
    lastSyncedAt: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface BorrowerDetail {
  capacity: BorrowingCapacity | null;
  user: CustomerUser;
  profile: {
    userId: string;
    employmentStatus: string | null;
    employerName: string | null;
    monthlyIncome: number | null;
    creditScore: number;
    creditScoreUpdatedAt: string | null;
    debtGroup: number | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  ekyc: EkycDetail | null;
  credit: {
    score: number | null;
    rating: string | null;
    creditLimit: number | null;
    debtGroup: number | null;
    updatedAt: string | null;
  };
  loanSummary: { totalCount: number; activeCount: number; totalAmount: number };
  recentLoans: Array<{
    id: string;
    amount: number;
    fundedAmount: number;
    outstandingPrincipal: number;
    currency: string | null;
    termMonths: number;
    loanProductId: number;
    purpose: string;
    status: string;
    createdAt: string;
    submittedAt: string | null;
    expectedDisbursementDate: string | null;
    actualDisbursementDate: string | null;
    blockchainStatus: "NOT_RECORDED" | "PENDING" | "CONFIRMED" | "FAILED" | "SKIPPED";
    blockchainEventId: string | null;
    blockchainTxId: string | null;
    blockchainBlockNumber: string | null;
    blockchainRecordedAt: string | null;
  }>;
  fineract: FineractDetail;
}

export interface BlockchainEvent {
  aggregateId: string;
  aggregateType: 'LOAN' | 'INVESTMENT';
  actorRef?: string;
  actorRole: 'BORROWER' | 'INVESTOR' | 'ADMIN' | 'SYSTEM';
  subjectRef?: string | null;
  details: Record<string, string>;
  detailsHash: string;
  eventId: string;
  eventType: string;
  occurredAt: string;
  recordedAt: string;
  txId: string;
}

export interface BlockchainDeliverySummary {
  pending: number;
  retrying: number;
  failed: number;
  confirmed: number;
}

export interface BlockchainEventPageResponse {
  items: BlockchainEvent[];
  nextBookmark: string;
  pageSize: number;
  hasMore: boolean;
  blockchainAvailable: boolean;
  deliverySummary: BlockchainDeliverySummary;
}

export interface InvestorDetail {
  user: CustomerUser;
  profile: {
    userId: string;
    bankName: string | null;
    bankVerifiedAt: string | null;
    riskTolerance: string | null;
    investmentTier: string;
    riskAssessmentAt: string | null;
    createdAt: string;
    updatedAt: string;
  } | null;
  ekyc: EkycDetail | null;
  investmentSummary: { totalCount: number; activeCount: number; totalAmount: number };
  recentInvestments: Array<{
    id: string;
    loanId: string;
    amount: number;
    status: string;
    blockchainTxId: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  fineract: FineractDetail;
}
