import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canReconcileInvestorExit, isInvestorExitRecoverable } from '../src/features/oversight/components/investor-exits-actions.ts';

test('only in-progress investor transfers are eligible for staff reconciliation', () => {
  for (const status of ['MATCHED', 'PAYMENT_PENDING', 'TRANSFER_PENDING']) assert.equal(isInvestorExitRecoverable(status), true);
  for (const status of ['LISTED', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED']) assert.equal(isInvestorExitRecoverable(status), false);
});

test('reconciliation requires a reason and cannot be submitted while busy', () => {
  assert.equal(canReconcileInvestorExit('TRANSFER_PENDING', 'Provider status checked', false), true);
  assert.equal(canReconcileInvestorExit('TRANSFER_PENDING', 'abc', false), false);
  assert.equal(canReconcileInvestorExit('TRANSFER_PENDING', 'Provider status checked', true), false);
  assert.equal(canReconcileInvestorExit('LISTED', 'Provider status checked', false), false);
});
