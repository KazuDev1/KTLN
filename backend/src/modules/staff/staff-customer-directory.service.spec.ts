import { Model } from 'mongoose';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { FineractClientMapping } from '@modules/fineract/schemas/fineract-client.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { InvestorProfile } from '@modules/investor/schemas/investor-profile.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { SavingsAccount } from '@modules/fineract/schemas/savings-account.schema';
import { User } from '@modules/users/schemas/user.schema';
import { StaffCustomerDirectoryService } from './staff-customer-directory.service';
import { StaffCustomerDirectoryQueryDto } from './dto/staff-customer-directory.dto';

function model<T>(): Model<T> {
  return {} as Model<T>;
}

function query<T>(value: T) {
  return {
    exec: jest.fn().mockResolvedValue(value),
  };
}

describe('StaffCustomerDirectoryService', () => {
  it('keeps borrower pagination server-side at seven records per page', async () => {
    const aggregate = jest
      .fn()
      .mockReturnValueOnce(
        query([
          {
            items: [
              {
                id: 'borrower-1',
                fullName: 'Borrower',
                creditScore: 500,
                status: 'ACTIVE',
                ekycStatus: 'NOT_STARTED',
              },
            ],
            total: [{ value: 11 }],
          },
        ]),
      )
      .mockReturnValueOnce(query([{ value: 11 }]));
    const users = {
      aggregate,
      countDocuments: jest.fn(() => query(11)),
    } as unknown as Model<User>;
    const loans = {
      distinct: jest.fn(() => query([])),
    } as unknown as Model<Loan>;
    const service = new StaffCustomerDirectoryService(
      users,
      model<BorrowerProfile>(),
      model<InvestorProfile>(),
      model<EkycProfile>(),
      loans,
      model<Investment>(),
      model<FineractClientMapping>(),
      model<SavingsAccount>(),
    );

    const input = Object.assign(new StaffCustomerDirectoryQueryDto(), {
      page: 2,
      limit: 7,
    });
    const result = await service.listBorrowers(input);
    const pipeline = aggregate.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    const facet = pipeline.find((stage) => stage.$facet) as {
      $facet: { items: Array<Record<string, unknown>> };
    };

    expect(result.page).toBe(2);
    expect(result.limit).toBe(7);
    expect(result.total).toBe(11);
    expect(result.totalPages).toBe(2);
    expect(facet.$facet.items).toEqual(
      expect.arrayContaining([{ $skip: 7 }, { $limit: 7 }]),
    );
    expect(users.aggregate).toHaveBeenCalledTimes(2);
  });

  it('does not compute investor totals in the client layer', async () => {
    const aggregate = jest
      .fn()
      .mockReturnValueOnce(query([{ items: [], total: [] }]))
      .mockReturnValueOnce(query([{ value: 2 }]))
      .mockReturnValueOnce(query([{ _id: null, total: '1250000' }]));
    const users = {
      aggregate,
      countDocuments: jest.fn(() => query(2)),
    } as unknown as Model<User>;
    const investments = {
      aggregate: jest.fn(() => query([{ _id: null, total: '1250000' }])),
    } as unknown as Model<Investment>;
    const service = new StaffCustomerDirectoryService(
      users,
      model<BorrowerProfile>(),
      model<InvestorProfile>(),
      model<EkycProfile>(),
      model<Loan>(),
      investments,
      model<FineractClientMapping>(),
      model<SavingsAccount>(),
    );

    const result = await service.listInvestors(
      new StaffCustomerDirectoryQueryDto(),
    );

    expect(result.summary.totalInvestedAmount).toBe(1250000);
    expect(investments.aggregate).toHaveBeenCalledWith([
      {
        $match: {
          transferOriginId: null,
          status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED'] },
        },
      },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
  });
});
