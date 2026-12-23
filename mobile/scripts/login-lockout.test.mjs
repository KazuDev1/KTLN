import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLockoutCountdown,
  getRemainingLockoutSeconds,
  INITIAL_LOGIN_LOCKOUT,
  LOGIN_LOCKOUT_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  parseLoginLockout,
  recordFailedLoginAttempt,
  shouldCountLoginFailure,
} from '../src/features/auth/utils/login-lockout.ts';

test('locks only after 5 failed attempts for 15 minutes and keeps lock until expiry', () => {
  const start = 1_700_000_000_000;
  let state = INITIAL_LOGIN_LOCKOUT;

  for (let i = 1; i < MAX_FAILED_LOGIN_ATTEMPTS; i += 1) {
    state = recordFailedLoginAttempt(state, start + i * 1000);
    assert.equal(state.failedAttempts, i);
    assert.equal(state.lockedUntil, null);
    assert.equal(getRemainingLockoutSeconds(state, start + i * 1000), 0);
  }

  const lockedAt = start + 10_000;
  state = recordFailedLoginAttempt(state, lockedAt);
  assert.equal(state.failedAttempts, 5);
  assert.equal(state.lockedUntil, lockedAt + LOGIN_LOCKOUT_DURATION_MS);
  assert.equal(getRemainingLockoutSeconds(state, lockedAt), 900);

  // Additional failure call while already locked does not overwrite original lockedUntil.
  const whileLocked = recordFailedLoginAttempt(state, lockedAt + 30_000);
  assert.deepEqual(whileLocked, state);
});

test('parseLoginLockout restores active lock, resets expired lock, and ignores malformed JSON', () => {
  const now = 1_700_000_000_000;
  const activeRaw = JSON.stringify({ failedAttempts: 5, lockedUntil: now + 61_000 });
  const active = parseLoginLockout(activeRaw, now);
  assert.equal(active.failedAttempts, 5);
  assert.equal(getRemainingLockoutSeconds(active, now), 61);

  const expiredRaw = JSON.stringify({ failedAttempts: 5, lockedUntil: now - 1 });
  assert.deepEqual(parseLoginLockout(expiredRaw, now), INITIAL_LOGIN_LOCKOUT);
  assert.deepEqual(parseLoginLockout('{not-json', now), INITIAL_LOGIN_LOCKOUT);
  assert.deepEqual(parseLoginLockout(null, now), INITIAL_LOGIN_LOCKOUT);

  // After lockout expiry, recording a failure starts counting fresh from 1.
  const nextAfterExpiry = recordFailedLoginAttempt(
    { failedAttempts: 5, lockedUntil: now - 1 },
    now,
  );
  assert.deepEqual(nextAfterExpiry, { failedAttempts: 1, lockedUntil: null });
});

test('formats countdown MM:SS and excludes network/timeout errors from failure count', () => {
  assert.equal(formatLockoutCountdown(900), '15:00');
  assert.equal(formatLockoutCountdown(65), '01:05');
  assert.equal(formatLockoutCountdown(0), '00:00');

  assert.equal(shouldCountLoginFailure('INVALID_CREDENTIALS'), true);
  assert.equal(shouldCountLoginFailure(undefined), true);
  assert.equal(shouldCountLoginFailure('NETWORK_ERROR'), false);
  assert.equal(shouldCountLoginFailure('REQUEST_TIMEOUT'), false);
});
