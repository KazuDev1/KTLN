import type { P2pCreditRating } from '../policies/credit-score.policy';
export class CreditScoreSummaryDto {
  score!: number;
  minScore!: number;
  maxScore!: number;
  rating!: P2pCreditRating;
  ratingLabel!: string;
  maxLoanAmount!: number;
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
  }>;
  nextBand?: {
    minimumScore: number;
    pointsRequired: number;
    maxLoanAmount: number;
  };
}
