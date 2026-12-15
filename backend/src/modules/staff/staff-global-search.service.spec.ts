import { StaffGlobalSearchService } from './staff-global-search.service';

function queryResult<T>(value: T) {
  const query = {
    exec: jest.fn().mockResolvedValue(value),
    lean: jest.fn(),
    limit: jest.fn(),
    select: jest.fn(),
    sort: jest.fn(),
  };
  query.lean.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  return query;
}

describe('StaffGlobalSearchService', () => {
  it('returns bounded, minimal borrower, loan, and transaction matches from the models', async () => {
    const borrowerIdsQuery = queryResult([{ id: 'borrower-1' }]);
    const borrowerResultsQuery = queryResult([
      { id: 'borrower-1', fullName: 'Nguyen Van A', email: 'a@example.test' },
    ]);
    const loanBorrowersQuery = queryResult([
      { id: 'borrower-1', fullName: 'Nguyen Van A' },
    ]);
    const users = {
      find: jest
        .fn()
        .mockReturnValueOnce(borrowerIdsQuery)
        .mockReturnValueOnce(borrowerResultsQuery)
        .mockReturnValueOnce(loanBorrowersQuery),
    };
    const loans = {
      find: jest.fn().mockReturnValue(
        queryResult([
          {
            id: 'loan-1',
            referenceCode: 'LN-001',
            borrowerId: 'borrower-1',
            status: 'ACTIVE',
          },
        ]),
      ),
    };
    const payments = {
      find: jest.fn().mockReturnValue(
        queryResult([
          {
            id: 'payment-1',
            referenceCode: 'TX-001',
            loanId: 'loan-1',
            type: 'REPAYMENT',
            status: 'COMPLETED',
          },
        ]),
      ),
    };
    const service = new StaffGlobalSearchService(
      users as never,
      loans as never,
      payments as never,
    );

    const result = await service.search({ q: 'TX-001' });

    expect(result).toEqual({
      borrowers: [
        { id: 'borrower-1', name: 'Nguyen Van A', email: 'a@example.test' },
      ],
      loans: [
        {
          id: 'loan-1',
          reference: 'LN-001',
          borrowerName: 'Nguyen Van A',
          status: 'ACTIVE',
        },
      ],
      transactions: [
        {
          id: 'payment-1',
          reference: 'TX-001',
          loanId: 'loan-1',
          type: 'REPAYMENT',
          status: 'COMPLETED',
        },
      ],
    });
    expect(borrowerIdsQuery.limit).toHaveBeenCalledWith(100);
    expect(borrowerResultsQuery.limit).toHaveBeenCalledWith(5);
    expect(loans.find).toHaveBeenCalledWith(
      expect.objectContaining({
        $or: expect.arrayContaining([{ referenceCode: /^TX-001/i }]),
      }),
    );
    expect(borrowerResultsQuery.select).toHaveBeenCalledWith(
      'id fullName email',
    );
  });

  it('escapes search input before constructing a prefix regex', async () => {
    const noResults = queryResult([]);
    const users = { find: jest.fn().mockReturnValue(noResults) };
    const loans = { find: jest.fn().mockReturnValue(queryResult([])) };
    const payments = { find: jest.fn().mockReturnValue(queryResult([])) };
    const service = new StaffGlobalSearchService(
      users as never,
      loans as never,
      payments as never,
    );

    const result = await service.search({ q: '.*' });

    const pattern = users.find.mock.calls[0][0].$and[1].fullName as RegExp;
    expect(pattern).toEqual(/^\.\*/i);
    expect(result).toEqual({ borrowers: [], loans: [], transactions: [] });
  });

  it('matches Vietnamese names when the query omits diacritics', async () => {
    const noResults = queryResult([]);
    const users = { find: jest.fn().mockReturnValue(noResults) };
    const loans = { find: jest.fn().mockReturnValue(queryResult([])) };
    const payments = { find: jest.fn().mockReturnValue(queryResult([])) };
    const service = new StaffGlobalSearchService(
      users as never,
      loans as never,
      payments as never,
    );

    await service.search({ q: 'Nguyen Quang huy' });

    const namePattern = users.find.mock.calls[0][0].$and[1].fullName as RegExp;
    expect(namePattern.test('Nguyễn Quang Huy')).toBe(true);
    expect(namePattern.test('Nguyễn Quang Huyền')).toBe(true);
  });
});
