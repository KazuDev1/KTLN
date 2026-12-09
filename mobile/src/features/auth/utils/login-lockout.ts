export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_DURATION_MS = 15 * 60 * 1000;
export const LOGIN_LOCKOUT_STORAGE_KEY = 'p2p_login_lockout';

export type LoginLockoutState = {
  failedAttempts: number;
  lockedUntil: number | null;
};

export const INITIAL_LOGIN_LOCKOUT: LoginLockoutState = {
  failedAttempts: 0,
  lockedUntil: null,
};

/** Parses persisted lockout state and clears expired lockouts automatically. */
export function parseLoginLockout(raw: string | null, now = Date.now()): LoginLockoutState {
  if (!raw) return INITIAL_LOGIN_LOCKOUT;

  try {
    const parsed = JSON.parse(raw) as Partial<LoginLockoutState> | null;
    if (!parsed || typeof parsed !== 'object') return INITIAL_LOGIN_LOCKOUT;

    const failedAttempts =
      typeof parsed.failedAttempts === 'number' &&
      Number.isFinite(parsed.failedAttempts) &&
      parsed.failedAttempts >= 0
        ? Math.floor(parsed.failedAttempts)
        : 0;
    const lockedUntil =
      typeof parsed.lockedUntil === 'number' && Number.isFinite(parsed.lockedUntil)
        ? parsed.lockedUntil
        : null;

    if (lockedUntil !== null && lockedUntil <= now) {
      return INITIAL_LOGIN_LOCKOUT;
    }

    return { failedAttempts, lockedUntil };
  } catch {
    return INITIAL_LOGIN_LOCKOUT;
  }
}

/** Records a failed login attempt and locks the UI for 15 minutes on the 5th failure. */
export function recordFailedLoginAttempt(
  current: LoginLockoutState,
  now = Date.now(),
): LoginLockoutState {
  if (current.lockedUntil !== null && current.lockedUntil > now) {
    return current;
  }

  const baseAttempts = current.lockedUntil !== null ? 0 : current.failedAttempts;
  const failedAttempts = baseAttempts + 1;

  if (failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    return {
      failedAttempts,
      lockedUntil: now + LOGIN_LOCKOUT_DURATION_MS,
    };
  }

  return {
    failedAttempts,
    lockedUntil: null,
  };
}

/** Returns remaining lockout seconds, or 0 if not locked / expired. */
export function getRemainingLockoutSeconds(
  state: LoginLockoutState,
  now = Date.now(),
): number {
  if (state.lockedUntil === null || state.lockedUntil <= now) return 0;
  return Math.max(0, Math.ceil((state.lockedUntil - now) / 1000));
}

/** Formats remaining seconds as MM:SS. */
export function formatLockoutCountdown(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Network timeouts and connectivity errors should not count toward password lockout. */
export function shouldCountLoginFailure(errorCode?: string): boolean {
  return errorCode !== 'NETWORK_ERROR' && errorCode !== 'REQUEST_TIMEOUT';
}
