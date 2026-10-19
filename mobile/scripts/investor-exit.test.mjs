import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buyerCanRetryExit,
  canAcceptBuyerExit,
  canOpenSellerExitAuth,
  canSubmitSellerExit,
  sellerCanCancelExit,
  isHistoricalInvestment,
  TRANSFERRED_INVESTMENT_LABEL,
} from '../src/features/investor/investor-exit-actions.ts';

test('seller can submit only an eligible full-exit quote after agreeing and authenticating', () => {
  assert.equal(canSubmitSellerExit({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true, pinLength: 6, otpLength: 6 }), true);
  assert.equal(canSubmitSellerExit({ eligibilityStatus: 'OVERDUE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true, pinLength: 6, otpLength: 6 }), false);
  assert.equal(canSubmitSellerExit({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: false, acceptedAccruedInterestWaiver: false, pinLength: 6, otpLength: 6 }), false);
});

test('seller exit CTA is enabled only when eligible and both consents are accepted, before PIN/OTP modal flow', () => {
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true }), true);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: false, acceptedAccruedInterestWaiver: true }), false);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: false }), false);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'INELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true }), false);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: true, acceptedTerms: true, acceptedAccruedInterestWaiver: true }), false);
});

test('seller must explicitly accept accrued interest waiver separately from terms', () => {
  assert.equal(canSubmitSellerExit({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true,
    acceptedAccruedInterestWaiver: false, pinLength: 6, otpLength: 6 }), false);
});

test('transferred position belongs to history and has the correct Vietnamese label', () => {
  assert.equal(isHistoricalInvestment('TRANSFERRED'), true);
  assert.equal(isHistoricalInvestment('ACTIVE'), false);
  assert.equal(TRANSFERRED_INVESTMENT_LABEL, 'Đã chuyển nhượng');
});

test('seller submission guard prevents duplicate taps while a request is running', () => {
  assert.equal(canSubmitSellerExit({ eligibilityStatus: 'ELIGIBLE', working: true, acceptedTerms: true, acceptedAccruedInterestWaiver: true, pinLength: 6, otpLength: 6 }), false);
});

test('buyer confirmation needs a selected listing, accepted terms, PIN and Smart OTP', () => {
  const complete = { hasSelectedListing: true, working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true, pinLength: 6, otpLength: 6 };
  assert.equal(canAcceptBuyerExit(complete), true);
  assert.equal(canAcceptBuyerExit({ ...complete, hasSelectedListing: false }), false);
  assert.equal(canAcceptBuyerExit({ ...complete, acceptedTerms: false }), false);
  assert.equal(canAcceptBuyerExit({ ...complete, otpLength: 0 }), false);
});

test('seller can cancel only an unmatched listing', () => {
  assert.equal(sellerCanCancelExit('LISTED'), true);
  for (const status of ['MATCHED', 'PAYMENT_PENDING', 'TRANSFER_PENDING', 'COMPLETED', 'FAILED']) {
    assert.equal(sellerCanCancelExit(status), false);
  }
});

test('buyer can resume an idempotent confirmation after a pending transfer', () => {
  for (const status of ['MATCHED', 'PAYMENT_PENDING', 'TRANSFER_PENDING']) assert.equal(buyerCanRetryExit(status), true);
  for (const status of ['LISTED', 'COMPLETED', 'FAILED', 'CANCELLED']) assert.equal(buyerCanRetryExit(status), false);
});
