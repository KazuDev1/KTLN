import { Mongoose } from 'mongoose';
import { Loan, LoanSchema } from './schemas/loan.schema';
import { borrowerLoanQuery } from './borrower-loan.repository';

it('isolates borrower filters, projections and transaction options', () => {
  const db = new Mongoose();
  const loans = db.model<Loan>(Loan.name, LoanSchema);
  const session = new db.mongo.MongoClient(
    'mongodb://127.0.0.1',
  ).startSession();
  const first = borrowerLoanQuery(loans, 'L1', 'A')
    .select('status')
    .session(session);
  const second = borrowerLoanQuery(loans, 'L1', 'B');
  expect(first.getFilter()).toEqual({ id: 'L1', borrowerId: 'A' });
  expect(second.getFilter()).toEqual({ id: 'L1', borrowerId: 'B' });
  expect(first.getOptions().session).toBe(session);
  expect(second.getOptions().session).toBeUndefined();
  expect(second.projection()).toBeUndefined();
  return session.endSession();
});
