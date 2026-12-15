import { outstandingOwnershipCents } from '@modules/investment/investment-ownership';

export type CurrentOwnershipSnapshotRow = {
  investmentId: string;
  investorId: string;
  status: string;
  outstandingOwnershipCents: string;
  snapshotAt?: string;
};

const compareIds = (left: string, right: string) =>
  left < right ? -1 : left > right ? 1 : 0;

type OwnershipSource = Parameters<typeof outstandingOwnershipCents>[0] & {
  id: string;
  investorId: string;
  status: string;
};

/** Build the eligible position snapshot. A transferred position's remaining ownership is zero. */
export function buildCurrentOwnershipSnapshot(
  positions: OwnershipSource[],
): CurrentOwnershipSnapshotRow[] {
  return positions
    .flatMap((position) => {
      if (!['CONFIRMED', 'ACTIVE'].includes(String(position.status))) return [];
      const cents = outstandingOwnershipCents(position);
      if (cents <= 0n) return [];
      return [
        {
          investmentId: String(position.id),
          investorId: String(position.investorId),
          status: String(position.status),
          outstandingOwnershipCents: cents.toString(),
        },
      ];
    })
    .sort(
      (left, right) =>
        compareIds(left.investorId, right.investorId) ||
        compareIds(left.investmentId, right.investmentId),
    );
}

/** Each investor votes once even if they own multiple active positions. */
export function uniqueEligibleInvestorIds(
  snapshot: CurrentOwnershipSnapshotRow[],
) {
  return [...new Set(snapshot.map((row) => row.investorId))].sort(compareIds);
}

export function votingSummary(
  snapshot: CurrentOwnershipSnapshotRow[],
  voters: Array<{ investorId: string; decision: string }>,
) {
  const aggregated = new Map<
    string,
    { investorId: string; investmentIds: string[]; cents: bigint }
  >();
  for (const row of snapshot) {
    const cents = BigInt(row.outstandingOwnershipCents);
    if (cents <= 0n) throw new Error('Invalid voting ownership');
    const item = aggregated.get(row.investorId) ?? {
      investorId: row.investorId,
      investmentIds: [],
      cents: 0n,
    };
    item.cents += cents;
    item.investmentIds.push(row.investmentId);
    aggregated.set(row.investorId, item);
  }
  const total = [...aggregated.values()].reduce(
    (sum, row) => sum + row.cents,
    0n,
  );
  const decisions = new Map(
    voters.map((voter) => [voter.investorId, voter.decision]),
  );
  const approved = [...aggregated.values()].reduce(
    (sum, row) =>
      sum + (decisions.get(row.investorId) === 'APPROVED' ? row.cents : 0n),
    0n,
  );
  const percent = (cents: bigint) =>
    total > 0n ? Number((cents * 1_000_000n) / total) / 10_000 : 0;
  return {
    totalOutstandingOwnershipCents: total.toString(),
    approvedOutstandingOwnershipCents: approved.toString(),
    approvedVotingPowerPercent: percent(approved),
    unanimouslyApproved: total > 0n && approved === total,
    investors: [...aggregated.values()].map((row) => ({
      investorId: row.investorId,
      investmentIds: row.investmentIds,
      outstandingOwnershipCents: row.cents.toString(),
      votingPowerPercent: percent(row.cents),
      decision: decisions.get(row.investorId) ?? 'PENDING',
    })),
  };
}

export function resolveInvestorVoteState(
  voters: Array<{ investorId: string; decision: string }>,
  snapshot: CurrentOwnershipSnapshotRow[],
) {
  if (voters.some((voter) => voter.decision === 'REJECTED'))
    return 'REJECTED_BY_INVESTORS' as const;
  if (votingSummary(snapshot, voters).unanimouslyApproved)
    return 'WAITING_BORROWER' as const;
  return 'INVESTOR_VOTING' as const;
}

/** Ignore the request timestamp when comparing its frozen ownership to the live ledger. */
export function ownershipSnapshotMatches(
  current: CurrentOwnershipSnapshotRow[],
  frozen: CurrentOwnershipSnapshotRow[],
) {
  const stable = (rows: CurrentOwnershipSnapshotRow[]) =>
    rows
      .map((row) => ({
        investmentId: row.investmentId,
        investorId: row.investorId,
        status: row.status,
        outstandingOwnershipCents: row.outstandingOwnershipCents,
      }))
      .sort(
        (left, right) =>
          compareIds(left.investorId, right.investorId) ||
          compareIds(left.investmentId, right.investmentId),
      );
  return JSON.stringify(stable(current)) === JSON.stringify(stable(frozen));
}

export function investorSettlementCreateWindow(loan: any, now = new Date()) {
  const snapshot = loan.originalTermSnapshot;
  const start = snapshot?.actualDisbursementAt
    ? new Date(snapshot.actualDisbursementAt).getTime()
    : NaN;
  const maturity = snapshot?.originalMaturityAt
    ? new Date(snapshot.originalMaturityAt).getTime()
    : NaN;
  const canonicalStart = loan.actualDisbursementDate
    ? new Date(loan.actualDisbursementDate).getTime()
    : NaN;
  const valid =
    Number.isFinite(start) &&
    Number.isFinite(maturity) &&
    maturity > start &&
    start === canonicalStart;
  const cutoff = valid ? start + (maturity - start) / 2 : NaN;
  const elapsed = valid
    ? ((now.getTime() - start) / (maturity - start)) * 100
    : null;
  const reasonCode = !valid
    ? 'INVESTOR_SETTLEMENT_ORIGINAL_TERM_UNAVAILABLE'
    : now.getTime() < start
      ? 'INVESTOR_SETTLEMENT_NOT_DISBURSED'
      : now.getTime() >= cutoff
        ? 'INVESTOR_SETTLEMENT_CREATE_WINDOW_EXPIRED'
        : loan.status !== 'ACTIVE' ||
            loan.defaultedAt ||
            loan.repaymentStatus ||
            loan.overdueType
          ? 'INVESTOR_SETTLEMENT_LOAN_NOT_ELIGIBLE'
          : null;
  return {
    actualDisbursementAt: valid ? new Date(start).toISOString() : null,
    originalMaturityAt: valid ? new Date(maturity).toISOString() : null,
    requestCutoffAt: valid ? new Date(cutoff).toISOString() : null,
    elapsedTermPercent: elapsed,
    remainingCreateWindowPercent:
      elapsed === null ? null : Math.max(0, 50 - elapsed),
    canCreateRequest: reasonCode === null,
    reasonCode,
    ineligibleReason:
      reasonCode === 'INVESTOR_SETTLEMENT_CREATE_WINDOW_EXPIRED'
        ? 'Đã quá 50% thời hạn khoản vay. Bạn không thể tạo đề nghị tất toán sớm mới.'
        : reasonCode === 'INVESTOR_SETTLEMENT_ORIGINAL_TERM_UNAVAILABLE'
          ? 'Chưa có snapshot kỳ hạn gốc đã xác minh để xác định hạn gửi đề nghị.'
          : reasonCode
            ? 'Chỉ khoản vay đã giải ngân, đang trả nợ và không quá hạn mới được tạo đề nghị.'
            : null,
  };
}
