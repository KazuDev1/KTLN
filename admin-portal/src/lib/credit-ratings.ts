export const CREDIT_RATINGS = ['POOR', 'BELOW_AVERAGE', 'FAIR', 'AVERAGE', 'GOOD', 'VERY_GOOD', 'EXCELLENT'] as const;
export type CreditRating = (typeof CREDIT_RATINGS)[number];
