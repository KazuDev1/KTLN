export const MAX_RESCHEDULE_OVERDUE_DAYS = 7;
export const MIN_RESCHEDULE_LEAD_DAYS = 3;
export const MAX_ADDITIONAL_PERIODS = 3;
export const MAX_LOAN_TERM_MONTHS_AFTER_RESCHEDULE = 24;

export type RescheduleInstallmentCandidate = {
  dueDate: Date;
  installmentNumber: number;
  status: 'PENDING' | 'DUE' | 'OVERDUE' | 'PAID';
};

export type RescheduleEligibility =
  | { eligible: true; startInstallment: RescheduleInstallmentCandidate }
  | {
      eligible: false;
      reason: 'NO_UNPAID_INSTALLMENT' | 'OVERDUE_LIMIT_EXCEEDED';
      startInstallment: RescheduleInstallmentCandidate | null;
    };

function utcDateOnly(value: Date): number {
  return Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
  );
}

export function calendarDaysBetween(earlier: Date, later: Date): number {
  return Math.floor((utcDateOnly(later) - utcDateOnly(earlier)) / 86_400_000);
}

export function addUtcMonthsClamped(value: Date, months: number): Date {
  const year = value.getUTCFullYear();
  const month = value.getUTCMonth() + months;
  const day = value.getUTCDate();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

export function selectRescheduleStartInstallment(
  installments: RescheduleInstallmentCandidate[],
  requestedAt: Date,
): RescheduleEligibility {
  const unpaid = installments.filter((item) => item.status !== 'PAID');
  const overdue = unpaid
    .filter((item) => item.status === 'OVERDUE')
    .sort((a, b) => b.dueDate.getTime() - a.dueDate.getTime());
  const startInstallment =
    overdue[0] ??
    unpaid.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0] ??
    null;

  if (!startInstallment) {
    return {
      eligible: false,
      reason: 'NO_UNPAID_INSTALLMENT',
      startInstallment: null,
    };
  }
  if (
    startInstallment.status === 'OVERDUE' &&
    calendarDaysBetween(startInstallment.dueDate, requestedAt) >
      MAX_RESCHEDULE_OVERDUE_DAYS
  ) {
    return {
      eligible: false,
      reason: 'OVERDUE_LIMIT_EXCEEDED',
      startInstallment,
    };
  }
  return { eligible: true, startInstallment };
}

export function isValidAdditionalPeriods(value: number): boolean {
  return (
    Number.isInteger(value) && value >= 0 && value <= MAX_ADDITIONAL_PERIODS
  );
}

export function earliestProposedDueDate(
  requestedAt: Date,
  originalDueDate?: Date,
): Date {
  const date = new Date(utcDateOnly(requestedAt));
  date.setUTCDate(date.getUTCDate() + MIN_RESCHEDULE_LEAD_DAYS);
  if (!originalDueDate) return date;
  const afterOriginalDueDate = new Date(utcDateOnly(originalDueDate));
  afterOriginalDueDate.setUTCDate(afterOriginalDueDate.getUTCDate() + 1);
  return afterOriginalDueDate.getTime() > date.getTime()
    ? afterOriginalDueDate
    : date;
}

export function isValidProposedDueDate(
  requestedAt: Date,
  proposedDueDate: Date,
  originalDueDate?: Date,
): boolean {
  return (
    utcDateOnly(proposedDueDate) >=
    earliestProposedDueDate(requestedAt, originalDueDate).getTime()
  );
}

export function proposedMaturityDate(
  proposedFirstDueDate: Date,
  resultingPeriodCount: number,
): Date | null {
  if (!Number.isInteger(resultingPeriodCount) || resultingPeriodCount <= 0)
    return null;
  return addUtcMonthsClamped(proposedFirstDueDate, resultingPeriodCount - 1);
}

export function isWithinMaximumLoanTerm(
  disbursementDate: Date,
  proposedFirstDueDate: Date,
  resultingPeriodCount: number,
): boolean {
  const maturity = proposedMaturityDate(
    proposedFirstDueDate,
    resultingPeriodCount,
  );
  if (!maturity) return false;
  return (
    maturity.getTime() <=
    addUtcMonthsClamped(
      disbursementDate,
      MAX_LOAN_TERM_MONTHS_AFTER_RESCHEDULE,
    ).getTime()
  );
}
