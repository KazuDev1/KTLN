const DEV_DEBT_GROUP_THRESHOLDS = [9, 90, 180, 360];

function determineDebtGroup(dpd: number): number {
  const index = DEV_DEBT_GROUP_THRESHOLDS.findIndex(
    (threshold) => dpd <= threshold,
  );
  return index === -1 ? 5 : index + 1;
}

export function isValidDebtGroup(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
  );
}

export function verifiedDebtGroup(
  profile:
    | { debtGroup?: unknown; debtGroupVerificationPending?: unknown }
    | null
    | undefined,
  hasCurrentDebt = true,
): number | null {
  if (!profile || profile.debtGroupVerificationPending) return null;
  // A missing group is a clean baseline only after confirming there is no debt.
  if (profile.debtGroup == null && !hasCurrentDebt) return 1;
  return isValidDebtGroup(profile.debtGroup) ? profile.debtGroup : null;
}

export function debtGroupFor(coreLoan: any): number | null {
  const days = coreLoan?.summary?.daysInArrears;
  if (days != null) {
    return Number.isSafeInteger(days) && days >= 0
      ? determineDebtGroup(days)
      : null;
  }

  const periods = coreLoan?.repaymentSchedule?.periods;
  if (!Array.isArray(periods)) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let earliest = today;
  let hasInstallment = false;
  for (const period of periods) {
    if (period?.disbursement === true || period?.period === 0) continue;
    hasInstallment = true;
    const outstanding = period?.totalOutstandingForPeriod;
    if (outstanding == null && period?.complete === true) continue;
    if (!Number.isFinite(outstanding) || outstanding < 0) return null;
    if (outstanding === 0) continue;
    if (!Array.isArray(period.dueDate)) return null;
    const [year, month, day] = period.dueDate;
    if (![year, month, day].every(Number.isInteger)) return null;
    const due = new Date(Date.UTC(year, month - 1, day));
    if (
      due.getUTCFullYear() !== year ||
      due.getUTCMonth() !== month - 1 ||
      due.getUTCDate() !== day
    )
      return null;
    earliest = Math.min(earliest, due.getTime());
  }
  return hasInstallment
    ? determineDebtGroup((today - earliest) / 86_400_000)
    : null;
}
