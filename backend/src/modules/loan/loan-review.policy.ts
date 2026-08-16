export const LOAN_REVIEWABLE_STATUS = 'CREDIT_ASSESSMENT' as const;

export function isLoanReviewReady(loan: {
  status?: string | null;
}): boolean {
  return loan.status === LOAN_REVIEWABLE_STATUS;
}
