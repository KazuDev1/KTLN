import { CreditScoreService } from '../credit-score.service';
import { P2P_CREDIT_BANDS } from '../policies/credit-score.policy';
describe('CreditScoreService', () => {
  const model = { findOne: jest.fn() } as any;
  const service = new CreditScoreService(model);
  beforeEach(() => jest.clearAllMocks());
  it('returns summary owned by the module', async () => {
    model.findOne.mockReturnValue({
      select: () => ({
        lean: () => ({
          exec: async () => ({ creditScore: 500, debtGroup: 1 }),
        }),
      }),
    });
    const summary = await service.getCreditSummary('u1');
    expect(summary.score).toBe(500);
    expect(summary.maxLoanAmount).toBe(20_000_000);
    expect(summary.eligibleForNewLoan).toBe(true);
    expect(summary.nextBand?.minimumScore).toBe(545);
    expect(summary.totalBorrowingLimit).toBe(20_000_000);
    expect(summary.maxConcurrentLoans).toBe(2);
  });

  it('resolves current limits from the admin score-band configuration', async () => {
    const configuredBands = P2P_CREDIT_BANDS.map((band) =>
      band.rating === 'FAIR'
        ? {
            ...band,
            maxLoanAmount: 25_000_000,
            totalBorrowingLimit: 35_000_000,
            maxConcurrentLoans: 3,
          }
        : band,
    );
    model.findOne.mockReturnValue({
      select: () => ({
        lean: () => ({
          exec: async () => ({ creditScore: 500, debtGroup: 1 }),
        }),
      }),
    });
    const settings = {
      findOne: () => ({
        lean: () => ({
          exec: async () => ({ value: { bands: configuredBands } }),
        }),
      }),
    } as any;
    const configuredService = new CreditScoreService(
      model,
      undefined,
      settings,
    );
    const result = await configuredService.getCreditProfile('u1');
    expect(result.maxLoanAmount).toBe(25_000_000);
    expect(result.band?.totalBorrowingLimit).toBe(35_000_000);
    expect(result.band?.maxConcurrentLoans).toBe(3);
  });
  it('treats missing debtGroup as clean baseline when no current debt is recorded', async () => {
    model.findOne.mockReturnValue({
      select: () => ({
        lean: () => ({
          exec: async () => ({ creditScore: 500, debtGroup: null }),
        }),
      }),
    });
    const summary = await service.getCreditSummary('new-user');
    expect(summary.eligibleForNewLoan).toBe(true);
  });
  it.each([1, 4, null])(
    'never presents a pending group %s as verified',
    async (debtGroup) => {
      model.findOne.mockReturnValue({
        select: () => ({
          lean: () => ({
            exec: async () => ({
              creditScore: 600,
              debtGroup,
              debtGroupVerificationPending: true,
            }),
          }),
        }),
      });
      await expect(service.getCreditProfile('u1')).resolves.toMatchObject({
        debtGroup: null,
        riskDataAvailable: false,
      });
      await expect(service.getCreditSummary('u1')).resolves.toMatchObject({
        debtGroup: null,
        eligibleForNewLoan: false,
      });
    },
  );

  it('does not offer a new loan while an open loan is DEFAULTED', async () => {
    const loans = {
      countDocuments: jest.fn((filter: Record<string, unknown>) => ({
        exec: async () => ('repaymentStatus' in filter ? 1 : 1),
      })),
    } as any;
    const serviceWithLoans = new CreditScoreService(model, loans);
    model.findOne.mockReturnValue({
      select: () => ({
        lean: () => ({
          exec: async () => ({ creditScore: 600, debtGroup: 1 }),
        }),
      }),
    });

    const summary = await serviceWithLoans.getCreditSummary('borrower-1');

    expect(summary.hasDefaultedLoan).toBe(true);
    expect(summary.eligibleForNewLoan).toBe(false);
    expect(loans.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({ repaymentStatus: 'DEFAULTED' }),
    );
  });
});
