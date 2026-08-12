export interface LoanReviewItem {
  id: string;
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
  status: string;
  aiScoringStatus: string | null;
  aiRiskScore: number | null;
  aiRiskLevel: string | null;
  aiRecommendation: string | null;
  submittedAt: string | null;
  reviewReady: boolean;
  reviewedAt: string | null;
}

export interface LoanReviewListResponse {
  items: LoanReviewItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface LoanReviewDetail extends LoanReviewItem {
  acceptedTerms: {
    principal: number;
    currency: string | null;
    termMonths: number;
    annualInterestRate: number;
    interestRatePerPeriod: number | null;
    repaymentEvery: number | null;
    repaymentFrequencyType: string | null;
    interestRateFrequencyType: string | null;
    interestType: string | null;
    amortizationType: string | null;
    expectedNumberOfRepayments: number | null;
    expectedDisbursementDate: string | null;
    purpose: string;
    platformFee: number;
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
  ekyc: { status: string | null; maskedCitizenId: string | null; fullName: string | null };
  aiAssessment: {
    score: number | null;
    probabilityOfDefault: number | null;
    riskLevel: string | null;
    recommendation: string | null;
    modelVersion: string | null;
    scoredAt: string | null;
    scoringStatus: string | null;
  };
  repaymentPreview: {
    source: "FINERACT";
    fingerprint: string | null;
    totalPrincipal: number | null;
    totalInterest: number | null;
    platformFee: number;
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
  decision: {
    approvedBy: string | null;
    approvedAt: string | null;
    rejectedBy: string | null;
    rejectedAt: string | null;
    rejectionReason: string | null;
  };
}
