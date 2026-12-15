import type { Model } from 'mongoose';
import type { Loan } from './schemas/loan.schema';

// Return a fresh query so each caller controls projection, session and hydration.
export function borrowerLoanQuery(
  loans: Pick<Model<Loan>, 'findOne'>,
  loanId: string,
  borrowerId: string,
) {
  return loans.findOne({ id: loanId, borrowerId });
}
