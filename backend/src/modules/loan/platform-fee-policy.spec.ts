import {
  normalizePlatformFeePolicy,
  quotePlatformFee,
  snapshotFromRecord,
  type PlatformFeePolicy,
} from './platform-fee-policy';

const tier = (overrides: Record<string, unknown> = {}) => ({
  id: 'tier-a',
  minLoanAmount: 0,
  maxLoanAmount: null,
  percentageRate: 0.013,
  fixedAmount: 200_000,
  minFee: null,
  maxFee: null,
  enabled: true,
  priority: 1,
  version: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('Platform fee policy', () => {
  it('calculates the 100M example with the configured 1.3% + 200K tier', () => {
    const policy: PlatformFeePolicy = {
      policyVersion: 7,
      tiers: [tier()],
    };
    const quote = quotePlatformFee(100_000_000, policy);
    expect(quote.platformFee).toBe(1_500_000);
    expect(quote.grossPrincipal).toBe(100_000_000);
    expect(quote.netDisbursementAmount).toBe(98_500_000);
    expect(quote.policyVersion).toBe(7);
  });

  it('uses inclusive integer-VND range endpoints without overlap', () => {
    const policy: PlatformFeePolicy = {
      policyVersion: 1,
      tiers: [
        tier({
          id: 'first',
          minLoanAmount: 0,
          maxLoanAmount: 5_000_000,
          percentageRate: 0,
          fixedAmount: 10,
        }),
        tier({
          id: 'second',
          minLoanAmount: 5_000_001,
          maxLoanAmount: 20_000_000,
          percentageRate: 0,
          fixedAmount: 20,
        }),
        tier({
          id: 'third',
          minLoanAmount: 20_000_001,
          maxLoanAmount: null,
          percentageRate: 0,
          fixedAmount: 30,
        }),
      ],
    };
    expect(quotePlatformFee(5_000_000, policy).platformFee).toBe(10);
    expect(quotePlatformFee(5_000_001, policy).platformFee).toBe(20);
    expect(quotePlatformFee(20_000_000, policy).platformFee).toBe(20);
    expect(quotePlatformFee(20_000_001, policy).platformFee).toBe(30);
  });

  it('applies fixed, percentage, minimum and maximum fee values', () => {
    const base = {
      policyVersion: 1,
      tiers: [tier({ percentageRate: 0.01, fixedAmount: 100 })],
    };
    expect(quotePlatformFee(10_000, base).platformFee).toBe(200);
    expect(
      quotePlatformFee(10_000, {
        ...base,
        tiers: [tier({ percentageRate: 0, fixedAmount: 10, minFee: 500 })],
      }).platformFee,
    ).toBe(500);
    expect(
      quotePlatformFee(10_000, {
        ...base,
        tiers: [tier({ percentageRate: 0.1, fixedAmount: 10, maxFee: 500 })],
      }).platformFee,
    ).toBe(500);
  });

  it('rejects enabled overlaps and versions changed tiers', () => {
    expect(() =>
      normalizePlatformFeePolicy({
        tiers: [
          tier({ maxLoanAmount: 5_000_000 }),
          tier({ id: 'overlap', minLoanAmount: 5_000_000 }),
        ],
      }),
    ).toThrow('must not overlap');
    const previous = { policyVersion: 3, tiers: [tier()] };
    const updated = normalizePlatformFeePolicy(
      { tiers: [tier({ fixedAmount: 250_000 })] },
      previous,
    );
    expect(updated.policyVersion).toBe(4);
    expect(updated.tiers[0].version).toBe(2);
  });

  it('keeps a signed snapshot stable after a later policy edit', () => {
    const signed = quotePlatformFee(100_000_000, {
      policyVersion: 2,
      tiers: [tier()],
    });
    const edited = quotePlatformFee(100_000_000, {
      policyVersion: 3,
      tiers: [tier({ percentageRate: 0.02 })],
    });
    expect(edited.platformFee).not.toBe(signed.platformFee);
    expect(
      snapshotFromRecord({ platformFeeSnapshot: signed }, 100_000_000),
    ).toEqual(signed);
  });
});
