/** Payment evidence only: a closed status never fabricates paid schedule rows. */
export function repaymentDate(value: any): string | null {
  if (!value) return null;
  const d = Array.isArray(value)
    ? new Date(Date.UTC(value[0], value[1] - 1, value[2]))
    : new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

export function deriveLoanCompletionType(
  core: any,
  payments: any[] = [],
  charges: any[] = [],
  now = new Date(),
) {
  const transactions = (core?.transactions ?? []).filter(
    (t: any) =>
      !t.manuallyReversed &&
      !t.reversed &&
      (t.type?.repayment || t.type?.foreclosure),
  );
  const history = (core?.repaymentSchedule?.periods ?? [])
    .filter((p: any) => p.period > 0)
    .map((p: any) => {
      const n = (v: any) => Number(v?.toString?.() ?? v ?? 0);
      const dueDate = repaymentDate(p.dueDate);
      const principalDue = n(p.principalDue),
        interestDue = n(p.interestDue);
      const principalPaid = n(p.principalPaid),
        interestPaid = n(p.interestPaid);
      const totalPaid =
        principalPaid +
        interestPaid +
        n(p.feeChargesPaid) +
        n(p.penaltyChargesPaid);
      const paid =
        principalPaid >= principalDue &&
        interestPaid >= interestDue &&
        totalPaid >= n(p.totalDueForPeriod);
      // obligationsMetOnDate is provider allocation evidence; corroborate it
      // with a live repayment, excluding waivers, writeoffs and reversed payments.
      const met = repaymentDate(p.obligationsMetOnDate);
      const actualPaidAt =
        paid &&
        met &&
        transactions.some((t: any) => repaymentDate(t.date) === met)
          ? met
          : null;
      const daysLate =
        actualPaidAt && dueDate
          ? Math.max(
              0,
              Math.round(
                (Date.parse(actualPaidAt) - Date.parse(dueDate)) / 86400000,
              ),
            )
          : null;
      const charge = charges.find((c: any) => c.installmentNumber === p.period);
      // A cured projection may be zero although provider charges were paid.
      // Do not present the current zero balance as a historical zero charge.
      const splitKnown =
        n(p.penaltyChargesDue) === 0 ||
        n(charge?.overduePrincipalInterest) +
          n(charge?.lateInterestOnUnpaidInterest) >
          0;
      return {
        installmentNumber: p.period,
        dueDate,
        actualPaidAt,
        principalDue,
        principalPaid,
        interestDue,
        interestPaid,
        totalPaid,
        paid,
        daysLate,
        overduePrincipalInterest: splitKnown
          ? (charge?.overduePrincipalInterest ?? 0)
          : null,
        lateInterestOnUnpaidInterest: splitKnown
          ? (charge?.lateInterestOnUnpaidInterest ?? 0)
          : null,
        status: paid
          ? daysLate === null
            ? 'PAID_DATE_UNKNOWN'
            : daysLate > 0
              ? 'PAID_LATE'
              : 'PAID_ON_TIME'
          : totalPaid > 0
            ? 'PARTIAL'
            : dueDate && dueDate < repaymentDate(now)!
              ? 'OVERDUE'
              : 'UNPAID',
      };
    });
  const maturity =
    history
      .map((p: any) => p.dueDate)
      .filter(Boolean)
      .sort()
      .at(-1) ?? null;
  const livePayments = payments.filter(
    (p) =>
      p.type === 'REPAYMENT' &&
      p.status === 'COMPLETED' &&
      !p.repaymentRefunded,
  );
  const payoff = livePayments.find(
    (p) =>
      p.repaymentMode === 'FULL_PAYOFF' &&
      transactions.some(
        (t: any) =>
          String(t.id) ===
          String(p.fineractRepaymentTransactionId ?? p.providerTransactionId),
      ),
  );
  const payoffTx =
    payoff &&
    transactions.find(
      (t: any) =>
        String(t.id) ===
        String(
          payoff.fineractRepaymentTransactionId ?? payoff.providerTransactionId,
        ),
    );
  const foreclosure = transactions.find((t: any) => t.type?.foreclosure);
  const payoffDate = repaymentDate(payoffTx?.date ?? foreclosure?.date);
  const allPaid =
    history.length > 0 && history.every((p: any) => p.paid && p.actualPaidAt);
  const completedAt =
    payoffDate ??
    (allPaid
      ? history
          .map((p: any) => p.actualPaidAt)
          .sort()
          .at(-1)
      : null);
  let type:
    | 'UNKNOWN'
    | 'EARLY_SETTLEMENT'
    | 'MATURITY_FULL_PAYMENT'
    | 'SCHEDULE_COMPLETED' = 'UNKNOWN';
  if (payoffDate && maturity && payoffDate < maturity)
    type = 'EARLY_SETTLEMENT';
  else if (allPaid && transactions.length === 1 && completedAt === maturity)
    type = 'MATURITY_FULL_PAYMENT';
  else if (
    allPaid &&
    !payoff &&
    !foreclosure &&
    transactions.length > 1 &&
    new Set(history.map((p: any) => p.actualPaidAt)).size > 1
  )
    type = 'SCHEDULE_COMPLETED';
  return {
    maturityDate: maturity,
    repaymentHistory: history,
    completion: {
      type,
      completedAt,
      paidInstallments: history.filter((p: any) => p.paid).length,
      totalInstallments: history.length,
      installmentsPaidBeforeSettlement: payoffDate
        ? history.filter(
            (p: any) => p.actualPaidAt && p.actualPaidAt < payoffDate,
          ).length
        : null,
      principalAtSettlement:
        payoff?.payoffSnapshot?.outstandingPrincipal ?? null,
      earlySettlementFee:
        payoff?.earlySettlementFeeAmount != null
          ? Number(payoff.earlySettlementFeeAmount.toString())
          : null,
    },
  };
}
