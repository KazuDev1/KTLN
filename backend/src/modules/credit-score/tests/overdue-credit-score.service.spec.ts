import { OverdueCreditScoreService } from '../overdue-credit-score.service';

function setup(initialScore: number) {
  let score = initialScore;
  const records = new Map<string, any>();
  const session = {
    withTransaction: jest.fn(async (callback: () => Promise<void>) =>
      callback(),
    ),
    endSession: jest.fn(async () => undefined),
  };
  const connection = { startSession: jest.fn(async () => session) };
  const profiles = {
    findOne: jest.fn(() => ({
      select: () => ({
        session: () => ({ exec: async () => ({ creditScore: score }) }),
      }),
    })),
    updateOne: jest.fn((_filter: unknown, update: any) => ({
      exec: async () => {
        score = update.$set.creditScore;
        return { matchedCount: 1 };
      },
    })),
  };
  const history = {
    findOne: jest.fn((key: { loanId: string; tierId: string }) => {
      const read = async () =>
        records.get(`${key.loanId}:${key.tierId}`) ?? null;
      return { session: () => ({ exec: read }), exec: read };
    }),
    create: jest.fn(async ([entry]: any[]) => {
      const record = { ...entry, id: `history-${records.size + 1}` };
      records.set(`${record.loanId}:${record.tierId}`, record);
      return [record];
    }),
  };
  const service = new OverdueCreditScoreService(
    connection as any,
    profiles as any,
    history as any,
  );
  return { service, getScore: () => score, records, profiles, connection };
}

describe('OverdueCreditScoreService', () => {
  const transition = {
    borrowerId: 'borrower-1',
    loanId: 'loan-1',
    installmentId: 'installment-1',
    tierId: 'OVERDUE',
    delta: -5,
    ruleVersion: 'v1',
    appliedAt: new Date('2026-09-26T00:00:00.000Z'),
  };

  it('applies a threshold deduction once and records the score change', async () => {
    const { service, getScore, records } = setup(500);

    const first = await service.applyTierTransition(transition);
    const repeated = await service.applyTierTransition(transition);

    expect(first.applied).toBe(true);
    expect(repeated.applied).toBe(false);
    expect(getScore()).toBe(495);
    expect(records.size).toBe(1);
    expect(first.history).toMatchObject({
      borrowerId: 'borrower-1',
      loanId: 'loan-1',
      installmentId: 'installment-1',
      tierId: 'OVERDUE',
      reason: 'OVERDUE_TIER_CROSSED',
      previousScore: 500,
      delta: -5,
      requestedDelta: -5,
      newScore: 495,
      ruleVersion: 'v1',
    });
  });

  it('keeps the P2P credit score within its existing minimum', async () => {
    const { service, getScore } = setup(405);
    const result = await service.applyTierTransition({
      ...transition,
      tierId: 'DEFAULTED',
      delta: -100,
    });

    expect(getScore()).toBe(403);
    expect(result.history).toMatchObject({
      previousScore: 405,
      requestedDelta: -100,
      delta: -2,
      newScore: 403,
    });
  });

  it('rejects a positive score change through the overdue path', async () => {
    const { service, connection } = setup(500);

    await expect(
      service.applyTierTransition({ ...transition, delta: 5 }),
    ).rejects.toThrow('non-positive integer');
    expect(connection.startSession).not.toHaveBeenCalled();
  });
});
