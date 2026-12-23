import type { ApiLoan, ApiNotification, ApiSmartCaSigningTransaction, Signing } from '../api/finance.api';

type LoanLifecycle = Pick<
  ApiLoan,
  | 'status'
  | 'contractFlowVersion'
  | 'applicationStep'
  | 'applicationConsentAt'
  | 'signingStatus'
  | 'fundedContractStatus'
>;

export function needsApplicationConfirmation(loan: LoanLifecycle) {
  return (
    loan.contractFlowVersion === 2 &&
    loan.status === 'APPLICATION' &&
    !loan.applicationConsentAt &&
    ['DRAFT', 'CONFIRMATION'].includes(loan.applicationStep ?? '')
  );
}

export function hasSigningAgreement(loan?: LoanLifecycle | null) {
  return (
    loan?.contractFlowVersion === 2 &&
    Boolean(
      loan.signingStatus || loan.fundedContractStatus || ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status),
    )
  );
}

export function signingRoute(loanId: string) {
  return { pathname: '/(app)/loans/signing' as const, params: { loanId } };
}

export function notificationSigningRoute({ data, type }: Pick<ApiNotification, 'type' | 'data'>) {
  return (data?.type === 'CONTRACT_SIGNING' || type === 'CONTRACT_SIGNING') &&
    typeof data?.loanId === 'string' &&
    data.loanId.trim()
    ? signingRoute(data.loanId)
    : null;
}

export function signingProgress(agreement: Signing, now: number) {
  const me = agreement.signers.find((party) => party.id === agreement.mySignerId);
  const pending = agreement.status === 'PENDING' && agreement.signingStatus === 'PENDING';
  const deadline = Date.parse(agreement.deadlineAt);
  const remaining = Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  const canSign = pending && remaining > 0 && (me?.status === 'PENDING' || me?.status === 'SIGNING');
  const countdown = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  return { me, pending, canSign, countdown, expired: pending && remaining === 0 };
}

export function matchesSigning(agreement: Signing, transaction: ApiSmartCaSigningTransaction) {
  return (
    transaction.contractId === agreement.contractId &&
    transaction.contractVersion === agreement.version &&
    transaction.contractHash === agreement.documentHash &&
    Boolean(transaction.transactionId)
  );
}
