import {
  allocateEarlySettlementPool,
  DEFAULT_EARLY_SETTLEMENT_POLICY,
  normalizeEarlySettlementPolicy,
  quoteEarlySettlementFee,
} from './early-settlement.policy';

const start = new Date('2026-01-01T00:00:00Z');
const maturity = new Date('2027-01-01T00:00:00Z');
const snapshot = () => ({
  ...structuredClone(DEFAULT_EARLY_SETTLEMENT_POLICY),
  snapshotAt: start.toISOString(),
});
const atRemainingDays = (days: number) =>
  new Date(maturity.getTime() - days * 86_400_000);

describe('early settlement policy', () => {
  it.each([
    [0.9, 0.05],
    [0.750001, 0.05],
    [0.75, 0.03],
    [0.500001, 0.03],
    [0.5, 0.02],
    [0.250001, 0.02],
    [0.25, 0.01],
    [0.01, 0.01],
    [0, 0],
  ])('remaining ratio %s has rate %s', (ratio, expected) => {
    // Exact calendar-day boundaries: a 1000000-day term makes all tested ratios integral days.
    const end = new Date(start.getTime() + 1000000 * 86_400_000);
    const cutoff = new Date(end.getTime() - ratio * 1000000 * 86_400_000);
    expect(
      quoteEarlySettlementFee(100_000_000, start, end, cutoff, snapshot())
        .earlySettlementRate,
    ).toBe(expected);
  });
  it('day one pays 5M compensation and provider interest is added once', () => {
    const quote = quoteEarlySettlementFee(
      100_000_000,
      start,
      maturity,
      new Date('2026-01-02'),
      snapshot(),
    );
    expect(quote.earlySettlementFee).toBe(5_000_000);
    expect(100_000_000 + 32_877 + quote.earlySettlementFee).toBe(105_032_877);
  });
  it('partial repayment uses remaining 60M, not original 100M', () => {
    expect(
      quoteEarlySettlementFee(
        60_000_000,
        start,
        maturity,
        atRemainingDays(200),
        snapshot(),
      ).earlySettlementFee,
    ).toBe(1_800_000);
  });
  it.each([
    [100_000_000, 0.8, 5_000_000],
    [75_000_000, 0.75, 2_250_000],
    [60_000_000, 0.5, 1_200_000],
    [30_000_000, 0.25, 300_000],
    [100_000_000, 0, 0],
  ])('outstanding %s at ratio %s costs %s VND', (principal, ratio, fee) => {
    const end = new Date(start.getTime() + 100 * 86_400_000);
    const cutoff = new Date(end.getTime() - ratio * 100 * 86_400_000);
    expect(
      quoteEarlySettlementFee(principal, start, end, cutoff, snapshot())
        .earlySettlementFee,
    ).toBe(fee);
  });
  it('disabled policy keeps fee zero', () => {
    expect(
      quoteEarlySettlementFee(100_000_000, start, maturity, start, {
        ...snapshot(),
        enabled: false,
      }).earlySettlementFee,
    ).toBe(0);
  });
  it.each([0, -1, -30])('at or after maturity (%s days) has no fee', (days) => {
    expect(
      quoteEarlySettlementFee(
        100_000_000,
        start,
        maturity,
        atRemainingDays(days),
        snapshot(),
      ).earlySettlementFee,
    ).toBe(0);
  });
  it('legacy missing snapshot has zero fee even without dates', () => {
    expect(
      quoteEarlySettlementFee(100_000_000, null, null, start),
    ).toMatchObject({
      earlySettlementFee: 0,
      policySource: 'LEGACY_NO_SNAPSHOT',
    });
  });
  it('a configured loan cannot silently use zero fee when provider dates are missing', () => {
    expect(() =>
      quoteEarlySettlementFee(100, null, null, start, snapshot()),
    ).toThrow();
  });
  it('saved snapshot is unaffected by later administrator changes', () => {
    const old = snapshot();
    const edited = normalizeEarlySettlementPolicy(
      {
        ...snapshot(),
        tiers: [
          { minRatio: 0, maxRatio: 0.25, rate: 0 },
          { minRatio: 0.25, maxRatio: 0.5, rate: 0.01 },
          { minRatio: 0.5, maxRatio: 0.75, rate: 0.02 },
          { minRatio: 0.75, maxRatio: 1, rate: 0.04 },
        ],
      },
      1,
    );
    expect(edited.policyVersion).toBe(2);
    expect(
      quoteEarlySettlementFee(100_000_000, start, maturity, start, old)
        .earlySettlementFee,
    ).toBe(5_000_000);
    const newer = { ...edited, snapshotAt: start.toISOString() };
    expect(old.tiers.map((tier) => tier.rate)).toEqual([
      0.01, 0.02, 0.03, 0.05,
    ]);
    expect(newer.tiers.map((tier) => tier.rate)).toEqual([0, 0.01, 0.02, 0.04]);
    expect(
      quoteEarlySettlementFee(100_000_000, start, maturity, start, newer)
        .earlySettlementFee,
    ).toBe(4_000_000);
  });
  it.each([
    { enabled: 'true' },
    { investorSharePercent: -1 },
    { platformSharePercent: 5 },
    {
      tiers: [
        { minRatio: 0, maxRatio: 0.5, rate: 0.03 },
        { minRatio: 0.4, maxRatio: 1, rate: 0.02 },
      ],
    },
    {
      tiers: [
        { minRatio: 0, maxRatio: 0.4, rate: 0.03 },
        { minRatio: 0.5, maxRatio: 1, rate: 0.02 },
      ],
    },
    { tiers: [{ minRatio: 0, maxRatio: 1, rate: -1 }] },
    { tiers: [{ minRatio: 0, maxRatio: 1, rate: 3 }] },
  ])('rejects invalid administrative values %j', (invalid) => {
    expect(() =>
      normalizeEarlySettlementPolicy({ ...snapshot(), ...invalid }),
    ).toThrow();
  });
  it('supports fractional rates and configurable platform allocation', () => {
    const policy = normalizeEarlySettlementPolicy({
      ...snapshot(),
      investorSharePercent: 80,
      platformSharePercent: 20,
    });
    const quote = quoteEarlySettlementFee(100_000_000, start, maturity, start, {
      ...policy,
      snapshotAt: start.toISOString(),
    });
    expect(quote).toMatchObject({
      earlySettlementFee: 5_000_000,
      investorEarlySettlementPool: 4_000_000,
      platformEarlySettlementShare: 1_000_000,
    });
  });
  it('allocates 50/30/20 outstanding ownership', () => {
    expect([
      ...allocateEarlySettlementPool(5_000_000n, [
        { id: 'A', outstanding: 50_000_000n },
        { id: 'B', outstanding: 30_000_000n },
        { id: 'C', outstanding: 20_000_000n },
      ]).values(),
    ]).toEqual([2_500_000n, 1_500_000n, 1_000_000n]);
  });
  it('allocates rounding residual deterministically and conserves every VND', () => {
    const owners = ['C', 'B', 'A'].map((id) => ({ id, outstanding: 1n }));
    const shares = allocateEarlySettlementPool(2n, owners);
    expect([...shares.values()].reduce((a, b) => a + b, 0n)).toBe(2n);
    expect(shares.get('A')).toBe(1n);
    expect(shares.get('B')).toBe(1n);
    expect(shares.get('C')).toBe(0n);
  });
});
