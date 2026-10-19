/** Additive API terminology. Never reinterprets an unclassified provider charge. */
export interface OverdueChargeEvidence {
  overduePrincipalInterest: number;
  lateInterestOnUnpaidInterest: number;
}

export function overdueChargeSemantics(
  total: number,
  evidence?: OverdueChargeEvidence,
) {
  const classified =
    total === 0 ||
    Boolean(
      evidence &&
      evidence.overduePrincipalInterest >= 0 &&
      evidence.lateInterestOnUnpaidInterest >= 0 &&
      evidence.overduePrincipalInterest +
        evidence.lateInterestOnUnpaidInterest ===
        total,
    );
  return {
    overduePrincipalInterest: classified
      ? total === 0
        ? 0
        : evidence!.overduePrincipalInterest
      : null,
    lateInterestOnUnpaidInterest: classified
      ? total === 0
        ? 0
        : evidence!.lateInterestOnUnpaidInterest
      : null,
    // There is no distinct contract-violation charge in the current overdue domain.
    // An external/historical aggregate cannot establish that its amount is zero.
    violationPenalty: classified ? 0 : null,
    unclassifiedOverdueCharges: classified ? 0 : total,
    overdueChargeTotal: total,
    overdueComponentStatus: classified
      ? ('CLASSIFIED' as const)
      : ('UNCLASSIFIED' as const),
    componentBasis: 'OUTSTANDING' as const,
  };
}

export function overdueObligationSemantics(input: {
  normalInterest: number;
  overduePrincipal: number | null;
  unpaidDueInterest: number;
  overdueChargeTotal: number;
  evidence?: OverdueChargeEvidence;
}) {
  return {
    ...overdueChargeSemantics(input.overdueChargeTotal, input.evidence),
    normalInterest: input.normalInterest,
    overduePrincipal: input.overduePrincipal,
    unpaidDueInterest: input.unpaidDueInterest,
    totalOverdueObligation:
      input.overduePrincipal === null
        ? null
        : input.overduePrincipal +
          input.unpaidDueInterest +
          input.overdueChargeTotal,
  };
}
