import { Model } from 'mongoose';
import { StaffCustomerDirectoryService } from '../staff-customer-directory.service';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { BorrowingCapacityService } from '@modules/loan/borrowing-capacity.service';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { InvestorProfile } from '@modules/investor/schemas/investor-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { FineractClientMapping } from '@modules/fineract/schemas/fineract-client.schema';
import { SavingsAccount } from '@modules/fineract/schemas/savings-account.schema';

function readModel<T>(record: unknown, aggregate: unknown = []) {
  const chain = {
    select: () => chain,
    lean: () => chain,
    sort: () => chain,
    limit: () => chain,
    exec: () => Promise.resolve(record),
  };
  return {
    findOne: () => chain,
    find: () => chain,
    aggregate: () => ({ exec: () => Promise.resolve(aggregate) }),
  } as unknown as Model<T>;
}
describe('Customer 360 read boundary', () => {
  it('never invokes operational capacity reconciliation on borrower GET', async () => {
    const getBorrowingCapacity = jest.fn(() => {
      throw new Error('mutation-capable capacity read must not run');
    });
    const service = new StaffCustomerDirectoryService(
      {
        getCreditProfile: () =>
          Promise.resolve({
            score: 520,
            band: { rating: 'FAIR', maxLoanAmount: 1000000 },
          }),
      } as unknown as CreditScoreService,
      { getBorrowingCapacity } as unknown as BorrowingCapacityService,
      readModel<User>({
        id: 'borrower-test',
        phoneNumber: '0901234567',
        email: 'borrower@example.test',
      }),
      readModel<BorrowerProfile>({ creditScore: 520 }),
      readModel<InvestorProfile>(null),
      readModel<EkycProfile>(null),
      readModel<Loan>(
        [],
        [{ totalCount: 2, activeCount: 1, totalAmount: 100 }],
      ),
      readModel<Investment>([]),
      readModel<FineractClientMapping>(null),
      readModel<SavingsAccount>([]),
    );
    const result = await service.getBorrower('borrower-test');
    expect(getBorrowingCapacity).not.toHaveBeenCalled();
    expect(result.capacity).toBeNull();
    expect(result.user.phoneNumber).toBe('0901234567');
    expect(result.user.email).toBe('borrower@example.test');
    expect(result.loanSummary).toMatchObject({ totalCount: 2, activeCount: 1 });
  });
});
