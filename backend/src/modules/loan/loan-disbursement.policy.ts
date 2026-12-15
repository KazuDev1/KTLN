/** Server-owned planning date policy; never the actual disbursement date. */
export const DEFAULT_EXPECTED_DISBURSEMENT_OFFSET_DAYS = 1;

/**
 * Operational disbursement policy. The value is only a fallback/default for
 * SystemSettings; individual loans always snapshot the effective threshold
 * before an automatic or manual approval is recorded.
 */
export const DEFAULT_AUTO_DISBURSEMENT_THRESHOLD = 30_000_000;

/**
 * Legacy fields are kept on Loan for backwards-compatible reads, but the
 * active flow is always automatic once the funded-loan guards pass.
 */
export const AUTOMATIC_DISBURSEMENT_POLICY_VERSION =
  'automatic-disbursement-v2';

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

/**
 * Fineract has returned multiple identifiers for the same semantic term over
 * time (for example periodMonths and periodFrequencyType.months). Compare
 * meaning, not provider-specific message-key prefixes.
 */
export function canonicalizeCoreTerm(
  value: string | null | undefined,
): string | null {
  if (value == null || String(value).trim() === '') return null;
  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

  if (normalized.includes('month')) return 'MONTHS';
  if (normalized.includes('week')) return 'WEEKS';
  if (normalized.includes('day')) return 'DAYS';
  if (normalized.includes('year')) return 'YEARS';

  if (normalized.includes('equalprincipal')) return 'EQUAL_PRINCIPAL';
  if (
    normalized.includes('equalinstallment') ||
    normalized === 'amortizationequal'
  ) {
    return 'EQUAL_INSTALLMENTS';
  }
  if (normalized.includes('decliningbalance')) return 'DECLINING_BALANCE';
  if (normalized.includes('flat')) return 'FLAT';

  return normalized;
}

export function coreTermsEquivalent(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return canonicalizeCoreTerm(left) === canonicalizeCoreTerm(right);
}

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
