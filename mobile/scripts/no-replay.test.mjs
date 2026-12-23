import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildRequestKey,
  createInFlightGuard,
  isMutatingMethod,
  isNoReplayPath,
} from '../src/services/api/no-replay.ts';

test('isMutatingMethod identifies POST/PUT/PATCH/DELETE only', () => {
  assert.equal(isMutatingMethod('POST'), true);
  assert.equal(isMutatingMethod('post'), true);
  assert.equal(isMutatingMethod('PUT'), true);
  assert.equal(isMutatingMethod('PATCH'), true);
  assert.equal(isMutatingMethod('DELETE'), true);
  assert.equal(isMutatingMethod('GET'), false);
  assert.equal(isMutatingMethod(undefined), false);
});

test('isNoReplayPath matches critical financial transaction paths', () => {
  assert.equal(isNoReplayPath('/api/v1/investor/loans/123/invest'), true);
  assert.equal(isNoReplayPath('/api/v1/borrower/loans/123/repay'), true);
  assert.equal(isNoReplayPath('/api/v1/wallet/withdraw'), true);
  assert.equal(isNoReplayPath('/api/v1/loans/123/disburse'), true);
  assert.equal(isNoReplayPath('/api/v1/contracts/sign/smart-ca'), true);
  assert.equal(isNoReplayPath('/api/v1/investor/loans?status=FUNDING'), false);
  assert.equal(isNoReplayPath('/api/v1/auth/me'), false);
});

test('buildRequestKey builds deterministic request keys', () => {
  assert.equal(
    buildRequestKey('post', '/api/v1/wallet/withdraw', '{"amount":100000}'),
    'POST:/api/v1/wallet/withdraw:{"amount":100000}',
  );
  assert.equal(
    buildRequestKey('POST', '/api/v1/wallet/withdraw', { amount: 100000 }),
    'POST:/api/v1/wallet/withdraw:{"amount":100000}',
  );
});

test('createInFlightGuard blocks concurrent duplicate keys and allows retry after completion', async () => {
  const guard = createInFlightGuard();
  let releaseFirst;
  const firstPending = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const key = buildRequestKey('POST', '/api/v1/investor/loans/l1/invest', '{"amount":500000}');
  const firstCall = guard.run(key, async () => {
    await firstPending;
    return 'ok';
  });

  assert.equal(guard.isInFlight(key), true);

  await assert.rejects(
    () => guard.run(key, async () => 'duplicate'),
    /DUPLICATE_REQUEST_IN_FLIGHT/,
  );

  // Distinct key executes cleanly while the first is still in flight
  const otherKey = buildRequestKey('POST', '/api/v1/investor/loans/l2/invest', '{"amount":500000}');
  const otherResult = await guard.run(otherKey, async () => 'other-ok');
  assert.equal(otherResult, 'other-ok');

  releaseFirst();
  assert.equal(await firstCall, 'ok');
  assert.equal(guard.isInFlight(key), false);

  // Allowed again after previous request settled
  assert.equal(await guard.run(key, async () => 'retried'), 'retried');

  // Releases key even if task rejects
  await assert.rejects(
    () => guard.run(key, async () => { throw new Error('network error'); }),
    /network error/,
  );
  assert.equal(guard.isInFlight(key), false);
});
