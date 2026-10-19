import {
  overdueChargeSemantics,
  overdueObligationSemantics,
} from './borrower-obligation-semantics';

describe('borrower obligation terminology', () => {
  it('separates the two overdue interest components without changing the total', () => {
    expect(
      overdueObligationSemantics({
        normalInterest: 120000,
        overduePrincipal: 10000000,
        unpaidDueInterest: 120000,
        overdueChargeTotal: 49644,
        evidence: {
          overduePrincipalInterest: 49315,
          lateInterestOnUnpaidInterest: 329,
        },
      }),
    ).toMatchObject({
      overduePrincipalInterest: 49315,
      lateInterestOnUnpaidInterest: 329,
      violationPenalty: 0,
      totalOverdueObligation: 10169644,
      overdueComponentStatus: 'CLASSIFIED',
    });
  });
  it('retains historical/provider totals without guessing a split or a violation penalty', () => {
    expect(overdueChargeSemantics(123)).toMatchObject({
      overduePrincipalInterest: null,
      lateInterestOnUnpaidInterest: null,
      violationPenalty: null,
      unclassifiedOverdueCharges: 123,
    });
  });
  it('does not present accrued components as remaining after a partial payment', () => {
    expect(
      overdueChargeSemantics(60, {
        overduePrincipalInterest: 90,
        lateInterestOnUnpaidInterest: 10,
      }),
    ).toMatchObject({
      overdueComponentStatus: 'UNCLASSIFIED',
      unclassifiedOverdueCharges: 60,
    });
  });
  it('classifies a fully paid aggregate as zero even when accrual evidence is historical', () => {
    expect(
      overdueChargeSemantics(0, {
        overduePrincipalInterest: 90,
        lateInterestOnUnpaidInterest: 10,
      }),
    ).toMatchObject({
      overduePrincipalInterest: 0,
      lateInterestOnUnpaidInterest: 0,
      violationPenalty: 0,
    });
  });
});
