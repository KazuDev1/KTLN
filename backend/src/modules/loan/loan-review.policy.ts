import type { LoanApplicationStep } from '@infra/database/schemas/database.enums';

export const LOAN_REVIEW_FILTER = {
  status: 'APPLICATION',
  applicationStep: 'REVIEW',
} as const;
export const SUBMITTED_APPLICATION_FILTER = {
  status: 'APPLICATION',
  applicationStep: { $in: ['RECEIVED', 'REVIEW'] as LoanApplicationStep[] },
} as const;

export function isLoanReviewReady(loan: {
  status?: string | null;
  applicationStep?: LoanApplicationStep | null;
}): boolean {
  return (
    loan.status === LOAN_REVIEW_FILTER.status &&
    loan.applicationStep === LOAN_REVIEW_FILTER.applicationStep
  );
}
