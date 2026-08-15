export const LOAN_REVIEWABLE_STATUS = 'CREDIT_ASSESSMENT' as const;
export const LOAN_REVIEWABLE_AI_STATUS = 'COMPLETED' as const;

export function isLoanReviewReady(loan: {
  status?: string | null;
  aiScoringStatus?: string | null;
}): boolean {
  return (
    loan.status === LOAN_REVIEWABLE_STATUS &&
    loan.aiScoringStatus === LOAN_REVIEWABLE_AI_STATUS
  );
}
