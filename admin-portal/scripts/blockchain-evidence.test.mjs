import assert from 'node:assert/strict';
import test from 'node:test';
import { getBlockchainEvidenceView } from '../src/features/loans/blockchain-evidence.ts';

test('missing or unknown status stays unverified and never invents transaction data', () => {
  assert.deepEqual(getBlockchainEvidenceView(null), {
    status: 'unknown',
    eventId: null,
    transactionId: null,
    blockNumber: null,
    recordedAt: null,
    evidenceType: null,
  });
  assert.equal(
    getBlockchainEvidenceView({ status: 'FUTURE_STATUS' }).status,
    'unknown',
  );
});

test('explicitly not recorded is distinct from an unknown API status', () => {
  assert.equal(
    getBlockchainEvidenceView({ status: 'NOT_RECORDED' }).status,
    'notRecorded',
  );
});

test('maps all supported lifecycle states without treating stored data as live verification', () => {
  for (const [status, expected] of [
    ['PENDING', 'pending'],
    ['CONFIRMED', 'confirmed'],
    ['FAILED', 'failed'],
    ['SKIPPED', 'skipped'],
  ]) {
    assert.equal(getBlockchainEvidenceView({ status }).status, expected);
  }
});

test('uses only supplied Fabric references and identifies only the supported submission evidence', () => {
  const view = getBlockchainEvidenceView({
    status: 'CONFIRMED',
    eventId: 'LOAN_SUBMITTED:loan-42',
    transactionId: 'a'.repeat(64),
    blockNumber: '18',
    recordedAt: '2026-10-18T12:00:00.000Z',
  });

  assert.equal(view.evidenceType, 'loanApplicationSnapshot');
  assert.equal(view.transactionId, 'a'.repeat(64));
  assert.equal(view.eventId, 'LOAN_SUBMITTED:loan-42');
  assert.equal(view.blockNumber, '18');
  assert.equal(view.recordedAt, '2026-10-18T12:00:00.000Z');
  assert.equal(getBlockchainEvidenceView({ eventId: 'OTHER:42' }).evidenceType, 'unknown');
  assert.equal(getBlockchainEvidenceView({ status: 'CONFIRMED' }).transactionId, null);
});
