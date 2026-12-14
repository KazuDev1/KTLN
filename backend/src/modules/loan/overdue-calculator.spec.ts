import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { calculateOverdueInstallment } from './overdue-calculator';

const dueDate = new Date('2026-01-01T00:00:00.000Z');
const config = () => ({
  ...DEFAULT_OVERDUE_CONFIGURATION,
  tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
});
const basic = (overrides: Record<string, unknown> = {}) => ({
  installmentNumber: 1,
  dueDate,
  principalDue: 1_000_000,
  interestDue: 100_000,
  principalPaid: 0,
  interestPaid: 0,
  ...overrides,
});

describe('calculateOverdueInstallment', () => {
  it('risk tier changes do not change either overdue interest rate or component', () => {
    const first = config();
    const changed = config();
    changed.tiers = [{ ...changed.tiers[4], minOverdueDays: 1 }];
    const asOf = new Date('2026-01-07T00:00:00Z');
    const a = calculateOverdueInstallment(basic(), 12, first, asOf);
    const b = calculateOverdueInstallment(basic(), 12, changed, asOf);
    expect(a.tier?.id).not.toBe(b.tier?.id);
    for (const key of [
      'annualOverduePrincipalRate',
      'annualLateInterestRate',
      'overduePrincipalInterest',
      'lateInterestOnUnpaidInterest',
      'accruedAmount',
    ] as const) {
      expect(a[key]).toBe(b[key]);
    }
  });
  it('does not accrue on the due date', () => {
    const result = calculateOverdueInstallment(
      basic(),
      12,
      config(),
      new Date('2026-01-01T22:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(0);
    expect(result.tier).toBeNull();
    expect(result.accruedAmount).toBe(0);
  });

  it('applies the configured grace period before starting penalty accrual', () => {
    const policy = { ...config(), gracePeriodDays: 3 };
    const withinGrace = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2026-01-04T00:00:00.000Z'),
    );
    const afterGrace = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2026-01-05T00:00:00.000Z'),
    );
    expect(withinGrace.overdueDays).toBe(0);
    expect(withinGrace.accruedAmount).toBe(0);
    expect(afterGrace.overdueDays).toBe(1);
    expect(afterGrace.tier?.id).toBe('tier-1');
    expect(afterGrace.accruedAmount).toBeGreaterThan(0);
  });

  it('uses configured tier boundaries instead of default day ranges', () => {
    const policy = config();
    policy.tiers = [
      { ...policy.tiers[0], minOverdueDays: 1, maxOverdueDays: 2 },
      { ...policy.tiers[1], minOverdueDays: 3, maxOverdueDays: 8 },
      { ...policy.tiers[2], minOverdueDays: 9, maxOverdueDays: 12 },
      { ...policy.tiers[3], minOverdueDays: 13, maxOverdueDays: 16 },
      { ...policy.tiers[4], minOverdueDays: 17, maxOverdueDays: null },
    ];
    const result = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2026-01-04T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(3);
    expect(result.tier?.id).toBe('tier-2');
  });

  it('does not apply overdue statuses when overdue processing is disabled', () => {
    const policy = { ...config(), enabled: false };
    const result = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2026-04-02T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(91);
    expect(result.tier).toBeNull();
  });

  it('does not accrue or post new penalty when penalty policy is disabled', () => {
    const policy = { ...config(), penaltyEnabled: false };
    const result = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2026-01-31T00:00:00.000Z'),
    );
    expect(result.tier?.id).toBe('tier-2');
    expect(result.accruedAmount).toBe(0);
    expect(result.overduePrincipalInterest).toBe(0);
    expect(result.lateInterestOnUnpaidInterest).toBe(0);
    expect(result.overduePrincipalInterestExact).toBe(0);
    expect(result.lateInterestOnUnpaidInterestExact).toBe(0);
  });

  it('enters tier 1 on the first overdue day and caps the annual rate at 18%', () => {
    const result = calculateOverdueInstallment(
      basic(),
      12,
      config(),
      new Date('2026-01-02T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(1);
    expect(result.tier?.id).toBe('tier-1');
    expect(result.annualOverduePrincipalRate).toBe(0.18);
    expect(result.overduePrincipalInterest).toBe(
      Math.floor((1_000_000 * 0.18) / 365),
    );
  });

  it('crosses to tier 2 on day 6', () => {
    const result = calculateOverdueInstallment(
      basic(),
      12,
      config(),
      new Date('2026-01-07T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(6);
    expect(result.tier?.id).toBe('tier-2');
  });

  it('reduces the overdue base immediately after a partial payment', () => {
    const result = calculateOverdueInstallment(
      basic({ principalPaid: 600_000, interestPaid: 100_000 }),
      12,
      config(),
      new Date('2026-01-02T00:00:00.000Z'),
    );
    expect(result.principalRemaining).toBe(400_000);
    expect(result.interestRemaining).toBe(0);
    expect(result.remainingBase).toBe(400_000);
    expect(result.overduePrincipalInterest).toBe(
      Math.floor((400_000 * 0.18) / 365),
    );
  });

  it('uses the remaining interval base after an earlier checkpoint', () => {
    const result = calculateOverdueInstallment(
      basic({
        principalPaid: 600_000,
        interestPaid: 100_000,
        previouslyAccrued: 1_000,
        previouslyAccruedPrincipalInterest: 1_000,
        previouslyAccrualDays: 10,
        accrualDays: 20,
      }),
      12,
      config(),
      new Date('2026-01-22T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(21);
    expect(result.accrualDays).toBe(20);
    expect(result.accruedAmount).toBe(
      1_000 + Math.floor((400_000 * 0.18 * 10) / 365),
    );
  });

  it('stops monetary accrual at the configured cap while days continue', () => {
    const policy = { ...config(), maxOverdueChargePercent: 1 };
    const capped = calculateOverdueInstallment(
      basic(),
      12,
      policy,
      new Date('2027-01-01T00:00:00.000Z'),
    );
    const later = calculateOverdueInstallment(
      basic({
        previouslyAccrued: capped.accruedAmount,
        previouslyAccruedPrincipalInterest: capped.overduePrincipalInterest,
        previouslyAccruedLateInterest: capped.lateInterestOnUnpaidInterest,
        previouslyAccrualDays: capped.accrualDays,
        accrualDays: 400,
      }),
      12,
      policy,
      new Date('2027-02-05T00:00:00.000Z'),
    );
    expect(capped.accruedAmount).toBe(11_000);
    expect(capped.capped).toBe(true);
    expect(later.overdueDays).toBeGreaterThan(capped.overdueDays);
    expect(later.accruedAmount).toBe(capped.accruedAmount);
  });

  it('uses at most 10% annual rate on unpaid interest', () => {
    const policy = { ...config(), lateInterestAnnualRate: 0.1 };
    const result = calculateOverdueInstallment(
      basic({
        principalDue: 0,
        interestDue: 100_000,
        principalPaid: 0,
        interestPaid: 0,
      }),
      12,
      policy,
      new Date('2026-01-02T00:00:00.000Z'),
    );
    expect(result.annualLateInterestRate).toBe(0.1);
    expect(result.lateInterestOnUnpaidInterest).toBe(27);
  });

  it('carries fractional daily accrual forward instead of losing it to rounding', () => {
    const firstDay = calculateOverdueInstallment(
      basic({ principalDue: 1_000, interestDue: 0 }),
      12,
      config(),
      new Date('2026-01-02T00:00:00.000Z'),
    );
    const secondDay = calculateOverdueInstallment(
      basic({
        principalDue: 1_000,
        interestDue: 0,
        previouslyAccrued: firstDay.accruedAmount,
        previouslyAccruedPrincipalInterestExact:
          firstDay.overduePrincipalInterestExact,
        previouslyAccruedLateInterestExact:
          firstDay.lateInterestOnUnpaidInterestExact,
        previouslyAccrualDays: firstDay.accrualDays,
        accrualDays: 2,
      }),
      12,
      config(),
      new Date('2026-01-03T00:00:00.000Z'),
    );
    const thirdDay = calculateOverdueInstallment(
      basic({
        principalDue: 1_000,
        interestDue: 0,
        previouslyAccrued: secondDay.accruedAmount,
        previouslyAccruedPrincipalInterestExact:
          secondDay.overduePrincipalInterestExact,
        previouslyAccruedLateInterestExact:
          secondDay.lateInterestOnUnpaidInterestExact,
        previouslyAccrualDays: secondDay.accrualDays,
        accrualDays: 3,
      }),
      12,
      config(),
      new Date('2026-01-04T00:00:00.000Z'),
    );

    expect(firstDay.accruedAmount).toBe(0);
    expect(secondDay.accruedAmount).toBe(0);
    expect(thirdDay.accruedAmount).toBe(1);
  });

  it('defaults at day 91 and keeps monetary accrual under its cap', () => {
    const result = calculateOverdueInstallment(
      basic(),
      12,
      config(),
      new Date('2026-04-02T00:00:00.000Z'),
    );
    expect(result.overdueDays).toBe(91);
    expect(result.tier?.resultingStatus).toBe('DEFAULTED');
    expect(result.accruedAmount).toBeLessThanOrEqual(result.configuredCap ?? 0);
  });

  it('calculates the DEMO-OVERDUE first projection without changing the policy', () => {
    const result = calculateOverdueInstallment(
      basic({
        principalDue: 779_754,
        interestDue: 120_000,
      }),
      14.4,
      config(),
      new Date('2026-01-04T00:00:00.000Z'),
    );

    expect(result.overdueDays).toBe(3);
    expect(result.overduePrincipalInterest).toBe(1_384);
    expect(result.lateInterestOnUnpaidInterest).toBe(98);
    expect(result.accruedAmount).toBe(1_482);
  });

  it('does not double accrue when the same day is projected again', () => {
    const first = calculateOverdueInstallment(
      basic({ principalDue: 779_754, interestDue: 120_000 }),
      14.4,
      config(),
      new Date('2026-01-04T00:00:00.000Z'),
    );
    const sameDay = calculateOverdueInstallment(
      basic({
        principalDue: 779_754,
        interestDue: 120_000,
        previouslyAccrued: first.accruedAmount,
        previouslyAccruedPrincipalInterest: first.overduePrincipalInterest,
        previouslyAccruedLateInterest: first.lateInterestOnUnpaidInterest,
        previouslyAccruedPrincipalInterestExact:
          first.overduePrincipalInterestExact,
        previouslyAccruedLateInterestExact:
          first.lateInterestOnUnpaidInterestExact,
        previouslyAccrualDays: 3,
        accrualDays: 3,
      }),
      14.4,
      config(),
      new Date('2026-01-04T12:00:00.000Z'),
    );

    expect(sameDay.accruedAmount).toBe(first.accruedAmount);
    expect(sameDay.overduePrincipalInterestExact).toBe(
      first.overduePrincipalInterestExact,
    );
    expect(sameDay.lateInterestOnUnpaidInterestExact).toBe(
      first.lateInterestOnUnpaidInterestExact,
    );
  });

  it('accrues only the next interval on the following day', () => {
    const first = calculateOverdueInstallment(
      basic({ principalDue: 779_754, interestDue: 120_000 }),
      14.4,
      config(),
      new Date('2026-01-04T00:00:00.000Z'),
    );
    const nextDay = calculateOverdueInstallment(
      basic({
        principalDue: 779_754,
        interestDue: 120_000,
        previouslyAccrued: first.accruedAmount,
        previouslyAccruedPrincipalInterest: first.overduePrincipalInterest,
        previouslyAccruedLateInterest: first.lateInterestOnUnpaidInterest,
        previouslyAccruedPrincipalInterestExact:
          first.overduePrincipalInterestExact,
        previouslyAccruedLateInterestExact:
          first.lateInterestOnUnpaidInterestExact,
        previouslyAccrualDays: 3,
        accrualDays: 4,
      }),
      14.4,
      config(),
      new Date('2026-01-05T00:00:00.000Z'),
    );

    expect(nextDay.accruedAmount).toBe(1_977);
    expect(nextDay.accruedAmount - first.accruedAmount).toBe(495);
  });

  it('derives the penalty start day from grace and keeps it independent of the default tier', () => {
    const tiers = config().tiers.map((tier) => ({ ...tier }));
    tiers[3].maxOverdueDays = 119;
    tiers[4].minOverdueDays = 120;
    const policy = {
      ...config(),
      gracePeriodDays: 89,
      // Deliberately stale/conflicting derived fields must not control start.
      penaltyStartAfterDays: 1,
      defaultAfterDays: 120,
      tiers,
    };
    const beforeStart = calculateOverdueInstallment(
      basic(),
      14.4,
      policy,
      new Date('2026-03-31T00:00:00.000Z'),
    );
    const starts = calculateOverdueInstallment(
      basic(),
      14.4,
      policy,
      new Date('2026-04-01T00:00:00.000Z'),
    );
    expect(beforeStart.overdueDays).toBe(0);
    expect(beforeStart.accruedAmount).toBe(0);
    expect(starts.overdueDays).toBe(1);
    expect(starts.accruedAmount).toBeGreaterThan(0);
  });

  it('uses actual loan principal when the policy explicitly selects that base', () => {
    const policy = {
      ...config(),
      penaltyBase: 'LOAN_PRINCIPAL_OUTSTANDING' as const,
    };
    const result = calculateOverdueInstallment(
      basic({
        principalDue: 1_000_000,
        interestDue: 0,
        loanPrincipalOutstanding: 10_000_000,
      }),
      14.4,
      policy,
      new Date('2026-01-02T00:00:00.000Z'),
    );
    expect(result.principalRemaining).toBe(1_000_000);
    expect(result.penaltyBaseAmount).toBe(10_000_000);
    expect(result.overduePrincipalInterest).toBe(
      Math.floor((10_000_000 * 0.216) / 365),
    );
  });

  it('freezes penalty accrual after default when stopPenaltyAtDefault is enabled', () => {
    const policy = { ...config(), stopPenaltyAtDefault: true };
    const result = calculateOverdueInstallment(
      basic({
        previouslyAccrued: 1_482,
        previouslyAccruedPrincipalInterest: 1_384,
        previouslyAccruedLateInterest: 98,
        previouslyAccrualDays: 3,
        accrualDays: 120,
        defaulted: true,
      }),
      14.4,
      policy,
      new Date('2026-05-01T00:00:00.000Z'),
    );
    expect(result.accruedAmount).toBe(1_482);
    expect(result.overduePrincipalInterestExact).toBe(1_384);
    expect(result.lateInterestOnUnpaidInterestExact).toBe(98);
  });
});
