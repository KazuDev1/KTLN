const DAY_MS = 86_400_000;

export const DEFAULT_SERVICING_SYNC_INTERVAL_MS = 5 * 60 * 1000;
export const SERVICING_SNAPSHOT_MAX_AGE_CYCLES = 3;
export const UPCOMING_DUE_WINDOW_DAYS = 3;

export const LOAN_SERVICING_STATUSES = [
  'ACTIVE',
  'RESCHEDULED',
  'OVERDUE',
] as const;

export const LOAN_DUE_SERVICING_STATUSES = ['ACTIVE', 'RESCHEDULED'] as const;

export function servicingSnapshotFreshnessCutoff(now = new Date()) {
  const configuredInterval = Number(
    process.env.FINERACT_SERVICING_SYNC_INTERVAL_MS,
  );
  const syncInterval =
    Number.isSafeInteger(configuredInterval) && configuredInterval >= 60_000
      ? configuredInterval
      : DEFAULT_SERVICING_SYNC_INTERVAL_MS;

  return new Date(
    now.getTime() - syncInterval * SERVICING_SNAPSHOT_MAX_AGE_CYCLES,
  );
}

/** The existing Fineract reminder rules use calendar-day differences. */
export function upcomingDueWindow(now = new Date()) {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  return {
    start,
    endExclusive: new Date(
      start.getTime() + (UPCOMING_DUE_WINDOW_DAYS + 1) * DAY_MS,
    ),
  };
}
