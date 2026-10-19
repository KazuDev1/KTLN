export type BlockchainEvidenceStatus =
  | 'notRecorded'
  | 'pending'
  | 'confirmed'
  | 'failed'
  | 'skipped'
  | 'unknown';

export type BlockchainEvidenceType =
  | 'loanApplicationSnapshot'
  | 'unknown'
  | null;

export type BlockchainEvidenceView = {
  status: BlockchainEvidenceStatus;
  eventId: string | null;
  transactionId: string | null;
  blockNumber: string | null;
  recordedAt: string | null;
  evidenceType: BlockchainEvidenceType;
};

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

export function getBlockchainEvidenceView(
  value:
    | {
        status?: unknown;
        eventId?: unknown;
        transactionId?: unknown;
        blockNumber?: unknown;
        recordedAt?: unknown;
      }
    | null
    | undefined,
): BlockchainEvidenceView {
  const statusValue = nonEmptyString(value?.status)?.toUpperCase();
  const statusByValue: Record<string, BlockchainEvidenceStatus> = {
    NOT_RECORDED: 'notRecorded',
    PENDING: 'pending',
    CONFIRMED: 'confirmed',
    FAILED: 'failed',
    SKIPPED: 'skipped',
  };
  const eventId = nonEmptyString(value?.eventId);

  return {
    status: statusValue ? statusByValue[statusValue] ?? 'unknown' : 'unknown',
    eventId,
    transactionId: nonEmptyString(value?.transactionId),
    blockNumber: nonEmptyString(value?.blockNumber),
    recordedAt: nonEmptyString(value?.recordedAt),
    evidenceType: eventId
      ? eventId.startsWith('LOAN_SUBMITTED:')
        ? 'loanApplicationSnapshot'
        : 'unknown'
      : null,
  };
}
