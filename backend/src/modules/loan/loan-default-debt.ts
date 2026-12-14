import type { FineractLoanSchedulePeriod } from '@integrations/integration.types';
import { safeMoney } from './repayment-schedule';
import type { DefaultDebtSnapshot } from './schemas/loan.schema';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';

export function buildDefaultDebtSnapshot(
  coreLoan: {
    summary?: { principalOutstanding?: number };
    repaymentSchedule?: { periods?: FineractLoanSchedulePeriod[] };
  },
  overdue: {
    config?: { defaultAfterDays?: number; revision?: number };
    installments?: { lateInterestOnUnpaidInterest?: number }[];
    remainingOverdueCharges?: number;
  },
  defaultedAt: Date,
  cutoffAt = defaultedAt,
): DefaultDebtSnapshot {
  const periods = coreLoan.repaymentSchedule?.periods ?? [];
  const cutoffDay = Date.UTC(
    cutoffAt.getUTCFullYear(),
    cutoffAt.getUTCMonth(),
    cutoffAt.getUTCDate(),
  );
  const dueOnOrBeforeCutoff = (period: FineractLoanSchedulePeriod) => {
    if (!Array.isArray(period.dueDate) || period.dueDate.length < 3)
      return true;
    const [year, month, day] = period.dueDate.map(Number);
    if (![year, month, day].every(Number.isInteger)) return false;
    return Date.UTC(year, month - 1, day) <= cutoffDay;
  };
  const principalOutstanding = safeMoney(
    coreLoan.summary?.principalOutstanding,
  );
  const normalInterestOutstanding = periods.reduce(
    (total, period) =>
      dueOnOrBeforeCutoff(period)
        ? total +
          Math.max(
            0,
            safeMoney(period.interestDue) - safeMoney(period.interestPaid),
          )
        : total,
    0,
  );
  const unpaidFees = periods.reduce(
    (total, period) =>
      dueOnOrBeforeCutoff(period)
        ? total +
          Math.max(
            0,
            safeMoney(period.feeChargesDue) - safeMoney(period.feeChargesPaid),
          )
        : total,
    0,
  );
  const localOverdueInterest = (overdue.installments ?? []).reduce(
    (total, installment) =>
      total + safeMoney(installment.lateInterestOnUnpaidInterest),
    0,
  );
  const providerPenalty = periods.reduce(
    (total, period) =>
      dueOnOrBeforeCutoff(period)
        ? total +
          Math.max(
            0,
            safeMoney(period.penaltyChargesDue) -
              safeMoney(period.penaltyChargesPaid),
          )
        : total,
    0,
  );
  const projectedPenalty = safeMoney(overdue.remainingOverdueCharges);
  // Fineract's penalty charge is authoritative whenever it is present. The
  // local component is retained only as the reconciliation fallback.
  const overdueInterestOutstanding =
    providerPenalty > 0
      ? Math.min(localOverdueInterest, providerPenalty)
      : localOverdueInterest;
  const penaltyOutstanding =
    providerPenalty > 0
      ? Math.max(0, providerPenalty - overdueInterestOutstanding)
      : Math.max(0, projectedPenalty - overdueInterestOutstanding);
  const accumulatedPenaltyUntilDefault =
    overdueInterestOutstanding + penaltyOutstanding;
  const totalOutstanding =
    principalOutstanding +
    normalInterestOutstanding +
    accumulatedPenaltyUntilDefault +
    unpaidFees;
  return {
    defaultedAt,
    principalOutstanding,
    normalInterestOutstanding,
    overdueInterestOutstanding,
    penaltyOutstanding,
    unpaidFees,
    // Canonical names for the borrower/API contract. The legacy component
    // fields above remain persisted for compatibility with existing records.
    dpdAtDefault: Number(
      overdue.config?.defaultAfterDays ??
        DEFAULT_OVERDUE_CONFIGURATION.defaultAfterDays,
    ),
    interestOutstanding: normalInterestOutstanding,
    accumulatedPenaltyUntilDefault,
    feeOutstanding: unpaidFees,
    totalOutstanding,
    totalDebtAtDefault: totalOutstanding,
    policyRevision: Number.isSafeInteger(overdue.config?.revision)
      ? overdue.config?.revision
      : undefined,
  };
}
