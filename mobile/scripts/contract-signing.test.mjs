import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signingProgress, matchesSigning, needsApplicationConfirmation, hasSigningAgreement, notificationSigningRoute } from '../src/features/finance/utils/contract-signing.ts';
import { isNoReplayPath } from '../src/services/api/no-replay.ts';

const now = Date.parse('2026-12-22T00:00Z');
const agreement = {
  contractId: 'contract', version: 1, documentHash: 'hash', status: 'PENDING', signingStatus: 'PENDING',
  deadlineAt: '2026-12-24T00:00Z', mySignerId: 'self', signers: [{id: 'self', status: 'PENDING'}],
};

test('application confirmation precedes the common signing invitation', () => {
  const loan = { contractFlowVersion: 2, status: 'APPLICATION', applicationStep: 'CONFIRMATION' };
  assert.equal(needsApplicationConfirmation(loan), true);
  assert.equal(needsApplicationConfirmation({...loan, applicationConsentAt: 'now'}), false);
  assert.equal(hasSigningAgreement({...loan, status: 'FUNDED'}), false);
  assert.equal(hasSigningAgreement({...loan, status: 'FUNDED', signingStatus: 'PENDING'}), true);
  assert.equal(hasSigningAgreement({...loan, contractFlowVersion: 1, status: 'ACTIVE'}), false);
});

test('only my open invitation is actionable before the deadline', () => {
  assert.equal(signingProgress(agreement, now).countdown, '48:00:00');
  assert.equal(signingProgress(agreement, now).canSign, true);
  assert.equal(signingProgress(agreement, Date.parse(agreement.deadlineAt)).canSign, false);
  for (const change of [{mySignerId: 'stranger'}, {status: 'CANCELLED'}, {signers: [{id: 'self', status: 'SIGNED'}]}]) {
    assert.equal(signingProgress({...agreement, ...change}, now).canSign, false);
  }
});

test('SmartCA completion is bound to the selected document and mutations cannot replay', () => {
  const tx = { transactionId: 'tx', contractId: 'contract', contractVersion: 1, contractHash: 'hash' };
  assert.ok(matchesSigning(agreement, tx));
  for (const change of [{contractId: 'other'}, {contractVersion: 2}, {contractHash: 'other'}, {transactionId: ''}]) {
    assert.equal(matchesSigning(agreement, {...tx, ...change}), false);
  }
  assert.ok(isNoReplayPath('/contracts/loan/signing/decline'));
  assert.ok(isNoReplayPath('/loans/loan/confirm-application'));
  assert.equal(notificationSigningRoute({type:'LOAN_FUNDING',data:{type:'CONTRACT_SIGNING',loanId:'loan'}}).params.loanId, 'loan');
});
