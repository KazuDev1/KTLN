import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canRemind } from '../src/features/oversight/signing.ts';
import { hasApplicationConsent, canRetryDisbursement, loanSigningState } from '../src/features/loans/loan-signing.ts';
import { signingForm, parseSigningPolicy } from '../src/features/settings/sections/contract-signing-form.ts';

test('signing reminders must be distinct and inside the deadline', () => {
  const policy = {signingDurationHours: 48, signingReminderHours: [24, 6]};
  const form = signingForm(policy);
  assert.deepEqual(parseSigningPolicy(form), policy);
  for (const value of ['24','48','0','-1','6.5']) {
    assert.equal(parseSigningPolicy({...form, lastReminder: value}), 'invalidReminder');
  }
  assert.equal(parseSigningPolicy({...form, duration: '0'}), 'invalidDuration');
});

test('consent, reminder and disbursement depend on distinct states', () => {
  const loan = {contractFlowVersion: 2, applicationConsentAt: 'now', status: 'FUNDED', signingStatus: 'PENDING', disbursement: {canRetry: true}};
  assert.ok(hasApplicationConsent(loan));
  assert.equal(loanSigningState(loan), 'AWAITING_SIGNATURE');
  assert.equal(canRetryDisbursement(loan), false);
  assert.ok(canRetryDisbursement({...loan, signingStatus: 'SIGNED'}));
  assert.equal(loanSigningState({...loan, status: 'STOPPED', signingStatus: 'DECLINED'}), 'SIGNING_DECLINED');
  const signing = {status: 'PENDING', signingStatus: 'PENDING', signedCount: 1, totalCount: 2, deadlineAt: '2026-12-22T00:00Z', signers: [{status: 'SIGNING'}]};
  const end = Date.parse(signing.deadlineAt);
  assert.ok(canRemind(signing, end - 1));
  assert.equal(canRemind(signing, end), false);
  assert.equal(canRemind({...signing, signedCount: 2}, end - 1), false);
});
