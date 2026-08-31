import { CreditScoreService } from '../credit-score.service';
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
});
