export function settlementVoteProgress(voters: Array<{ decision: string; outstandingOwnershipCents?: string }>) {
  const total = voters.reduce((sum, voter) => sum + BigInt(voter.outstandingOwnershipCents ?? '0'), 0n);
  const approved = voters.reduce((sum, voter) => sum + (voter.decision === 'APPROVED' ? BigInt(voter.outstandingOwnershipCents ?? '0') : 0n), 0n);
  return {
    approvedOwnership: Number(approved) / 100,
    totalOwnership: Number(total) / 100,
    approvedPercent: total > 0n ? Number(approved * 1_000_000n / total) / 10_000 : 0,
  };
}

export function canInvestorVote(status: string, myVote: string | null | undefined) {
  return status === 'INVESTOR_VOTING' && myVote === 'PENDING';
}

export function canBorrowerDecide(status: string) {
  return status === 'WAITING_BORROWER';
}

export function canBorrowerResume(status: string) {
  return status === 'SETTLING' || status === 'RECONCILIATION_REQUIRED';
}

export function settlementNotificationRoute(type: string, data?: Record<string, unknown> | null, currentRole?: string | null) {
  if (!type.startsWith('INVESTOR_SETTLEMENT_')) return null;
  const requestId = String(data?.settlementRequestId ?? '');
  if (!requestId) return null;
  const targetRole = String(data?.targetRole ?? '').toUpperCase();
  const borrowerTarget = targetRole === 'BORROWER' ||
    (targetRole !== 'INVESTOR' && (type === 'INVESTOR_SETTLEMENT_BORROWER_PROPOSAL' || currentRole?.toLowerCase() === 'borrower'));
  return borrowerTarget
    ? { kind: 'borrower' as const, requestId }
    : { kind: 'investor' as const, requestId };
}

export function canOpenSettlementProposalAuth(input: {
  canCreateRequest: boolean;
  working: boolean;
}) {
  return input.canCreateRequest && !input.working;
}

export function canOpenBorrowerSettlementAuth(input: {
  canDecide: boolean;
  canResume: boolean;
  working: boolean;
}) {
  return (input.canDecide || input.canResume) && !input.working;
}

export function formatShortLoanCode(loanId?: string | null): string {
  if (!loanId) return '—';
  const clean = loanId.replace(/^#?loan_/i, '').replace(/^#/, '');
  if (clean.length <= 10) return `#${clean.toUpperCase()}`;
  return `#${clean.slice(-8).toUpperCase()}`;
}

export function formatShortUserId(userId?: string | null, isSelf = false): string {
  if (!userId) return '—';
  const clean = userId.replace(/^#?usr_/i, '').replace(/^#/, '');
  const code = clean.length > 8 ? clean.slice(-6).toUpperCase() : clean.toUpperCase();
  const label = `NĐT #${code}`;
  return isSelf ? `Bạn (${label})` : label;
}

