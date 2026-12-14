import { safeMoney } from './repayment-schedule';

/** Actual principal changes only when a principal payment is recorded. */
export function calculateActualOutstandingPrincipal(
  originalPrincipal: number,
  principalActuallyPaid: number,
): number {
  return Math.max(
    0,
    safeMoney(originalPrincipal) - safeMoney(principalActuallyPaid),
  );
}
