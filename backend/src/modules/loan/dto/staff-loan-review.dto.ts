import { Type, Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const STAFF_LOAN_REVIEW_STATUSES = [
  'CREDIT_ASSESSMENT',
  'APPROVED',
  'REJECTED',
] as const;

export class StaffLoanReviewQueryDto {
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

  @IsIn(STAFF_LOAN_REVIEW_STATUSES)
  @IsOptional()
  status?: (typeof STAFF_LOAN_REVIEW_STATUSES)[number];

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
  @IsOptional()
  aiRiskLevel?: string;

  @IsIn(['A', 'B', 'C', 'D', 'E'])
  @IsOptional()
  creditRating?: string;

  @IsIn(['submittedAt', 'amount', 'aiRiskScore', 'status'])
  @IsOptional()
  sortBy?: 'submittedAt' | 'amount' | 'aiRiskScore' | 'status';

  @IsIn(['asc', 'desc'])
  @IsOptional()
  sortOrder?: 'asc' | 'desc';
}

export class RejectLoanDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}

export interface StaffLoanReviewListItem {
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
  submittedAt: Date | null;
  reviewReady: boolean;
  reviewedAt: Date | null;
}

export interface StaffLoanReviewDetail extends StaffLoanReviewListItem {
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
    expectedDisbursementDate: Date | null;
    purpose: string;
    platformFee: number;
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
  ekyc: { status: string | null; maskedCitizenId: string | null; fullName: string | null };
  aiAssessment: {
    score: number | null;
    probabilityOfDefault: number | null;
    riskLevel: string | null;
    recommendation: string | null;
    modelVersion: string | null;
    scoredAt: Date | null;
    scoringStatus: string | null;
  };
  repaymentPreview: {
    source: 'FINERACT';
    fingerprint: string | null;
    totalPrincipal: number | null;
    totalInterest: number | null;
    platformFee: number;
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
  decision: {
    approvedBy: string | null;
    approvedAt: Date | null;
    rejectedBy: string | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
  };
}
