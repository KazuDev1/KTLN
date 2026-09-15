/** Server-owned planning date policy; never the actual disbursement date. */
export const DEFAULT_EXPECTED_DISBURSEMENT_OFFSET_DAYS = 1;

/**
 * Operational disbursement policy. The value is only a fallback/default for
 * SystemSettings; individual loans always snapshot the effective threshold
 * before an automatic or manual approval is recorded.
 */
export const DEFAULT_AUTO_DISBURSEMENT_THRESHOLD = 30_000_000;

export const DISBURSEMENT_DECISION_MODES = ['AUTO', 'MANUAL'] as const;
export type DisbursementDecisionMode =
  (typeof DISBURSEMENT_DECISION_MODES)[number];

export const DISBURSEMENT_APPROVAL_STATUSES = [
  'PENDING',
  'AUTO_APPROVED',
  'MANUALLY_APPROVED',
] as const;
export type DisbursementApprovalStatus =
  (typeof DISBURSEMENT_APPROVAL_STATUSES)[number];

export const DISBURSEMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
] as const;
export type DisbursementStatus = (typeof DISBURSEMENT_STATUSES)[number];

export function shouldAutoDisburse(
  amount: number,
  threshold: number,
  enabled = true,
): boolean {
  return (
    enabled &&
    Number.isFinite(amount) &&
    Number.isFinite(threshold) &&
    amount >= 0 &&
    threshold > 0 &&
    amount < threshold
  );
}

export function deriveExpectedDisbursementDate(
  businessDate = new Date(),
): Date {
  const date = new Date(businessDate);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + DEFAULT_EXPECTED_DISBURSEMENT_OFFSET_DAYS);
  return date;
}
