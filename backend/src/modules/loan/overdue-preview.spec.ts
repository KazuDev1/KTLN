import { DEFAULT_OVERDUE_CONFIGURATION as policy } from '@modules/system-settings/overdue-policy.types';
import { buildOverduePreview } from './overdue-preview';

const preview = {
  principal: 20_000_000,
  annualInterestRate: 6,
  installments: [100_000, 91_667].map((interest, i) => ({
    installmentNumber: i + 1,
    dueDate: new Date(Date.UTC(2027, i, 20)),
    principal: 1_666_667,
    interest,
    total: 1_666_667 + interest,
  })),
};

describe('buildOverduePreview', () => {
  it('shows both interest components without adding a separate flat fee', () => {
    const { installments } = buildOverduePreview(preview, policy);
    expect(installments[0].charges.find((c) => c.daysLate === 7)).toEqual({
      daysLate: 7,
      overduePrincipalInterest: 2876,
      lateInterestOnUnpaidInterest: 192,
      capped: false,
    });
    expect(
      installments[1].charges.find((c) => c.daysLate === 7)
        ?.lateInterestOnUnpaidInterest,
    ).toBe(176);
  });

  it('respects grace, the first billable day, the cap and the default boundary', () => {
    const { installments } = buildOverduePreview(preview, {
      ...policy,
      gracePeriodDays: 3,
      defaultAfterDays: 5,
      maxOverdueChargeAmount: 100,
    });
    const { charges } = installments[0];
    expect(charges.map((c) => c.daysLate)).toEqual([1, 3, 4, 7]);
    expect(charges[1]).toMatchObject({
      overduePrincipalInterest: 0,
      lateInterestOnUnpaidInterest: 0,
    });
    expect(charges[2]).toMatchObject({
      overduePrincipalInterest: 100,
      lateInterestOnUnpaidInterest: 0,
      capped: true,
    });
  });

  it('uses the outstanding principal after earlier installments when required', () => {
    const { installments } = buildOverduePreview(preview, {
      ...policy,
      penaltyBase: 'LOAN_PRINCIPAL_OUTSTANDING',
    });
    expect(installments[0].charges.map((c) => c.daysLate)).toEqual([
      1, 3, 7, 15, 30,
    ]);
    expect(installments[1].charges[0].overduePrincipalInterest).toBe(
      Math.floor(((20_000_000 - 1_666_667) * 0.09) / 365),
    );
  });

  it('shows no extra interest when charges are disabled', () => {
    const result = buildOverduePreview(preview, {
      ...policy,
      penaltyEnabled: false,
    });
    expect(result.penaltyEnabled).toBe(false);
    for (const period of result.installments) {
      for (const c of period.charges) {
        expect(
          c.overduePrincipalInterest + c.lateInterestOnUnpaidInterest,
        ).toBe(0);
      }
    }
  });
});
