import type { P2pCreditRating } from '../policies/credit-score.policy';
export class CreditScoreSummaryDto {
  score!: number;
  needsEkyc!: boolean;
  needsFinancialProfile!: boolean;
  minScore!: number;
  maxScore!: number;
  rating!: P2pCreditRating;
  ratingLabel!: string;
  maxLoanAmount!: number;
  totalBorrowingLimit?: number;
  maxConcurrentLoans?: number;
  currency!: 'VND';
  debtGroup!: number | null;
  hasDefaultedLoan!: boolean;
  eligibleForNewLoan!: boolean;
  bands!: Array<{
    minimumScore: number;
    maximumScore: number;
    rating: P2pCreditRating;
    ratingLabel: string;
    maxLoanAmount: number;
    totalBorrowingLimit?: number;
    maxConcurrentLoans?: number;
  }>;
  nextBand?: {
    minimumScore: number;
    pointsRequired: number;
    maxLoanAmount: number;
    totalBorrowingLimit?: number;
  };
}
