const RECOVERABLE_EXIT_STATUSES = ['MATCHED', 'PAYMENT_PENDING', 'TRANSFER_PENDING'];

export function isInvestorExitRecoverable(status: string) {
  return RECOVERABLE_EXIT_STATUSES.includes(status);
}

export function canReconcileInvestorExit(status: string, reason: string, busy: boolean) {
  return isInvestorExitRecoverable(status) && !busy && reason.trim().length >= 5;
}
