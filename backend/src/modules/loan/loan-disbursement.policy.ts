/** Server-owned planning date policy; never the actual disbursement date. */
export const DEFAULT_EXPECTED_DISBURSEMENT_OFFSET_DAYS = 1;
export function deriveExpectedDisbursementDate(
  businessDate = new Date(),
): Date {
  const date = new Date(businessDate);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + DEFAULT_EXPECTED_DISBURSEMENT_OFFSET_DAYS);
  return date;
}
