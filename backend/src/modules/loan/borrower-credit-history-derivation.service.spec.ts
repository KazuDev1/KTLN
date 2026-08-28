import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';

describe('BorrowerCreditHistoryDerivationService', () => {
  const asOf = new Date('2026-08-17T00:00:00.000Z');

  function serviceFor(actualDisbursementDate: Date | null) {
    const query = {
      exec: jest
        .fn()
        .mockResolvedValue(
          actualDisbursementDate ? { actualDisbursementDate } : null,
        ),
      lean: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
    };
    const loans = { findOne: jest.fn().mockReturnValue(query) };
    return {
      loans,
      service: new BorrowerCreditHistoryDerivationService(loans as never),
    };
  }

  it('uses the model minimum when no real disbursement exists', async () => {
    const { loans, service } = serviceFor(null);

    await expect(service.derive('borrower-1', asOf)).resolves.toEqual({
      source: 'MODEL_MINIMUM_FALLBACK',
      years: 2,
    });
    expect(loans.findOne).toHaveBeenCalledWith({
      actualDisbursementDate: { $ne: null, $lte: asOf },
      borrowerId: 'borrower-1',
    });
  });

  it.each([
    ['today', '2026-08-17T00:00:00.000Z', 2],
    ['one year ago', '2025-08-17T00:00:00.000Z', 2],
    ['two years ago', '2024-08-17T00:00:00.000Z', 2],
    ['five years ago', '2021-08-17T00:00:00.000Z', 5],
  ])(
    'derives %s with the two-year minimum',
    async (_label, startedAt, years) => {
      const { service } = serviceFor(new Date(startedAt));

      await expect(service.derive('borrower-1', asOf)).resolves.toEqual({
        source: 'INTERNAL_CREDIT_HISTORY',
        years,
      });
    },
  );
});
