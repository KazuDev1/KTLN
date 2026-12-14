export const P2P_CREDIT_SCORE_MIN = 403;
export const P2P_CREDIT_SCORE_MAX = 706;
export const DEFAULT_P2P_CREDIT_SCORE = 500;

export const P2P_CREDIT_RATINGS = [
  'POOR',
  'BELOW_AVERAGE',
  'FAIR',
  'AVERAGE',
  'GOOD',
  'VERY_GOOD',
  'EXCELLENT',
] as const;
export type P2pCreditRating = (typeof P2P_CREDIT_RATINGS)[number];

export interface P2pCreditBand {
  minimumScore: number;
  maximumScore: number;
  rating: P2pCreditRating;
  ratingLabel: string;
  maxLoanAmount: number;
  /** Total open borrowing exposure; defaults to the per-loan cap for safe rollout. */
  totalBorrowingLimit: number;
  /** Maximum simultaneous submitted/servicing loans. */
  maxConcurrentLoans: number;
}

export const P2P_CREDIT_BANDS: readonly P2pCreditBand[] = [
  {
    minimumScore: 403,
    maximumScore: 454,
    rating: 'POOR',
    ratingLabel: 'Xấu',
    maxLoanAmount: 0,
    totalBorrowingLimit: 0,
    maxConcurrentLoans: 0,
  },
  {
    minimumScore: 455,
    maximumScore: 479,
    rating: 'BELOW_AVERAGE',
    ratingLabel: 'Dưới trung bình',
    maxLoanAmount: 5_000_000,
    totalBorrowingLimit: 5_000_000,
    maxConcurrentLoans: 1,
  },
  {
    minimumScore: 480,
    maximumScore: 544,
    rating: 'FAIR',
    ratingLabel: 'Trung bình',
    maxLoanAmount: 20_000_000,
    totalBorrowingLimit: 20_000_000,
    maxConcurrentLoans: 2,
  },
  {
    minimumScore: 545,
    maximumScore: 571,
    rating: 'AVERAGE',
    ratingLabel: 'Khá',
    maxLoanAmount: 50_000_000,
    totalBorrowingLimit: 50_000_000,
    maxConcurrentLoans: 3,
  },
  {
    minimumScore: 572,
    maximumScore: 605,
    rating: 'GOOD',
    ratingLabel: 'Tốt',
    maxLoanAmount: 100_000_000,
    totalBorrowingLimit: 100_000_000,
    maxConcurrentLoans: 4,
  },
  {
    minimumScore: 606,
    maximumScore: 644,
    rating: 'VERY_GOOD',
    ratingLabel: 'Rất tốt',
    maxLoanAmount: 150_000_000,
    totalBorrowingLimit: 150_000_000,
    maxConcurrentLoans: 5,
  },
  {
    minimumScore: 645,
    maximumScore: 706,
    rating: 'EXCELLENT',
    ratingLabel: 'Xuất sắc',
    maxLoanAmount: 200_000_000,
    totalBorrowingLimit: 200_000_000,
    maxConcurrentLoans: 5,
  },
];

export function normalizeP2pCreditScore(
  score: number | null | undefined,
): number {
  return score == null || !Number.isFinite(Number(score))
    ? DEFAULT_P2P_CREDIT_SCORE
    : Number(score);
}
export function getCreditBand(
  score: number | null | undefined,
): P2pCreditBand | null {
  const value = normalizeP2pCreditScore(score);
  return (
    P2P_CREDIT_BANDS.find(
      (band) => value >= band.minimumScore && value <= band.maximumScore,
    ) ?? null
  );
}
export function getMaxLoanAmountForCreditScore(
  score: number | null | undefined,
): number {
  return getCreditBand(score)?.maxLoanAmount ?? 0;
}
