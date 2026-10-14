import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canBorrowerDecide,
  canBorrowerResume,
  canInvestorVote,
  canOpenBorrowerSettlementAuth,
  canOpenSettlementProposalAuth,
  formatShortLoanCode,
  formatShortUserId,
  settlementNotificationRoute,
  settlementVoteProgress,
} from '../src/features/investor/investor-settlement-actions.ts';

test('vote progress uses outstanding ownership, not investor counts', () => {
  assert.deepEqual(settlementVoteProgress([
    { decision: 'APPROVED', outstandingOwnershipCents: '7000000000' }, { decision: 'APPROVED', outstandingOwnershipCents: '2000000000' }, { decision: 'PENDING', outstandingOwnershipCents: '1000000000' },
  ]), { approvedOwnership: 90000000, totalOwnership: 100000000, approvedPercent: 90 });
});

test('investor vote is available only to an eligible pending voter', () => {
  assert.equal(canInvestorVote('INVESTOR_VOTING', 'PENDING'), true);
  assert.equal(canInvestorVote('INVESTOR_VOTING', 'APPROVED'), false);
  assert.equal(canInvestorVote('WAITING_BORROWER', 'PENDING'), false);
});

test('borrower decision controls are available only after unanimous approval', () => {
  assert.equal(canBorrowerDecide('WAITING_BORROWER'), true);
  assert.equal(canBorrowerDecide('INVESTOR_VOTING'), false);
  assert.equal(canBorrowerDecide('REJECTED_BY_INVESTORS'), false);
});

test('borrower can resume the same accepted idempotent settlement', () => {
  assert.equal(canBorrowerResume('SETTLING'), true);
  assert.equal(canBorrowerResume('RECONCILIATION_REQUIRED'), true);
  assert.equal(canBorrowerResume('WAITING_BORROWER'), false);
});

test('notifications route to borrower or investor detail without carrying credentials', () => {
  assert.deepEqual(settlementNotificationRoute('INVESTOR_SETTLEMENT_BORROWER_PROPOSAL', { settlementRequestId: 'isr-1' }), {
    kind: 'borrower', requestId: 'isr-1',
  });
  assert.deepEqual(settlementNotificationRoute('INVESTOR_SETTLEMENT_VOTE_REQUEST', { settlementRequestId: 'isr-2', otp: '123456' }), {
    kind: 'investor', requestId: 'isr-2',
  });
  assert.equal(settlementNotificationRoute('SYSTEM', { settlementRequestId: 'isr-3' }), null);
  assert.deepEqual(settlementNotificationRoute('INVESTOR_SETTLEMENT_COMPLETED', { settlementRequestId: 'isr-borrower', loanId: 'loan-1', targetRole: 'BORROWER' }), {
    kind: 'borrower', requestId: 'isr-borrower',
  });
  assert.deepEqual(settlementNotificationRoute('INVESTOR_SETTLEMENT_COMPLETED', { settlementRequestId: 'isr-investor', loanId: 'loan-1', targetRole: 'INVESTOR' }), {
    kind: 'investor', requestId: 'isr-investor',
  });
  assert.deepEqual(settlementNotificationRoute('INVESTOR_SETTLEMENT_COMPLETED', { settlementRequestId: 'isr-legacy' }, 'borrower'), {
    kind: 'borrower', requestId: 'isr-legacy',
  });
});

test('settlement proposal CTA is enabled only when eligible and idle, before PIN/OTP modal flow', () => {
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: true, working: false }), true);
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: false, working: false }), false);
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: true, working: true }), false);
});

test('borrower settlement decision CTA is enabled when actionable and idle', () => {
  assert.equal(canOpenBorrowerSettlementAuth({ canDecide: true, canResume: false, working: false }), true);
  assert.equal(canOpenBorrowerSettlementAuth({ canDecide: false, canResume: true, working: false }), true);
  assert.equal(canOpenBorrowerSettlementAuth({ canDecide: false, canResume: false, working: false }), false);
  assert.equal(canOpenBorrowerSettlementAuth({ canDecide: true, canResume: false, working: true }), false);
  assert.equal(canOpenBorrowerSettlementAuth({ canDecide: false, canResume: false, working: false }), false);
  assert.equal(canBorrowerDecide('COMPLETED'), false);
  assert.equal(canBorrowerResume('COMPLETED'), false);
});

test('formatShortLoanCode shortens long prefixed ids while keeping short codes intact', () => {
  assert.equal(formatShortLoanCode('loan_01m43d1gh9m272r8490wset5t2'), '#0WSET5T2');
  assert.equal(formatShortLoanCode('#loan_01m43d1gh9m272r8490wset5t2'), '#0WSET5T2');
  assert.equal(formatShortLoanCode('loan_01m43d1gh9m272r8490wset'), '#8490WSET');
  assert.equal(formatShortLoanCode('LOAN-001'), '#LOAN-001');
  assert.equal(formatShortLoanCode(null), '—');
});

test('formatShortUserId formats investor ids concisely with self badge support', () => {
  assert.equal(formatShortUserId('usr_01m1v61h0q8sc64zz3h69e145q', false), 'NĐT #9E145Q');
  assert.equal(formatShortUserId('#usr_01m1v61h0q8sc64zz3h69e145q', false), 'NĐT #9E145Q');
  assert.equal(formatShortUserId('usr_01m1v61h0q8sc64zz3h69e145q', true), 'Bạn (NĐT #9E145Q)');
  assert.equal(formatShortUserId('usr_123', false), 'NĐT #123');
  assert.equal(formatShortUserId(null, false), '—');
});

