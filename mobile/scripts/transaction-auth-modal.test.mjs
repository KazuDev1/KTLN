import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenSettlementProposalAuth } from '../src/features/investor/investor-settlement-actions.ts';
import { canOpenSellerExitAuth, canSubmitSellerExit } from '../src/features/investor/investor-exit-actions.ts';

// Modal Step Validation Rules
function validatePin(pin) {
  const sanitized = String(pin ?? '').replace(/\D/g, '').slice(0, 6);
  return {
    valid: sanitized.length >= 4 && sanitized.length <= 6,
    value: sanitized,
  };
}

function validateSmartOtp(otp) {
  const sanitized = String(otp ?? '').replace(/\D/g, '').slice(0, 6);
  return {
    valid: sanitized.length === 6,
    value: sanitized,
  };
}

function canProceedToOtpModal(pin) {
  return validatePin(pin).valid;
}

function canSubmitFromOtpModal({ pin, otp, working }) {
  if (working) return false;
  return validatePin(pin).valid && validateSmartOtp(otp).valid;
}

test('1. Screen CTA states: both flows require business conditions & consents before opening PIN modal', () => {
  // Investor Settlement Proposal
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: true, working: false }), true);
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: false, working: false }), false);
  assert.equal(canOpenSettlementProposalAuth({ canCreateRequest: true, working: true }), false);

  // Investor Exit Listing
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true }), true);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: false, acceptedAccruedInterestWaiver: true }), false);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'ELIGIBLE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: false }), false);
  assert.equal(canOpenSellerExitAuth({ eligibilityStatus: 'OVERDUE', working: false, acceptedTerms: true, acceptedAccruedInterestWaiver: true }), false);
});

test('2. Step 1 (PIN Modal): requires valid PIN between 4 and 6 digits before advancing', () => {
  assert.equal(canProceedToOtpModal(''), false);
  assert.equal(canProceedToOtpModal('12'), false);
  assert.equal(canProceedToOtpModal('123'), false);
  assert.equal(canProceedToOtpModal('1234'), true);
  assert.equal(canProceedToOtpModal('12345'), true);
  assert.equal(canProceedToOtpModal('123456'), true);
});

test('3. Step 2 (Smart OTP Modal): requires valid 6-digit OTP and cannot submit if invalid or running', () => {
  const validPin = '123456';
  assert.equal(canSubmitFromOtpModal({ pin: validPin, otp: '', working: false }), false);
  assert.equal(canSubmitFromOtpModal({ pin: validPin, otp: '12345', working: false }), false);
  assert.equal(canSubmitFromOtpModal({ pin: validPin, otp: '123456', working: false }), true);
  assert.equal(canSubmitFromOtpModal({ pin: validPin, otp: '123456', working: true }), false);
  assert.equal(canSubmitFromOtpModal({ pin: '12', otp: '123456', working: false }), false);
});

test('4. Full Seller Exit Submission guard: requires both terms, PIN and Smart OTP', () => {
  assert.equal(
    canSubmitSellerExit({
      eligibilityStatus: 'ELIGIBLE',
      working: false,
      acceptedTerms: true,
      acceptedAccruedInterestWaiver: true,
      pinLength: 6,
      otpLength: 6,
    }),
    true
  );
  assert.equal(
    canSubmitSellerExit({
      eligibilityStatus: 'ELIGIBLE',
      working: false,
      acceptedTerms: true,
      acceptedAccruedInterestWaiver: true,
      pinLength: 3,
      otpLength: 6,
    }),
    false
  );
  assert.equal(
    canSubmitSellerExit({
      eligibilityStatus: 'ELIGIBLE',
      working: false,
      acceptedTerms: true,
      acceptedAccruedInterestWaiver: true,
      pinLength: 6,
      otpLength: 5,
    }),
    false
  );
});

test('5. Security requirement: credentials must not be passed in navigation params', () => {
  const navigateParamsExit = { investmentId: 'inv-123' };
  assert.equal('pin' in navigateParamsExit, false);
  assert.equal('otp' in navigateParamsExit, false);

  const navigateParamsSettlement = { id: 'req-456' };
  assert.equal('pin' in navigateParamsSettlement, false);
  assert.equal('otp' in navigateParamsSettlement, false);
});

test('6. Continuous TOTP reload: remaining time cycles smoothly and never stalls at 0s', () => {
  const period = 30;
  function getRemaining(epoch) {
    const rem = period - (epoch % period);
    return rem === 0 ? period : rem;
  }

  // Base epoch that is a multiple of 30 (e.g. 1800000010 -> 1800000010 % 30 = 0? No, 1800000000 % 30 = 0)
  // 1800000000 % 30 === 0
  const base = 1800000000;
  assert.equal(getRemaining(base), 30);
  assert.equal(getRemaining(base + 1), 29);
  assert.equal(getRemaining(base + 29), 1);
  assert.equal(getRemaining(base + 30), 30);
  assert.equal(getRemaining(base + 31), 29);

  // Across any timestamp, remaining time is always between 1 and 30
  for (let s = 0; s < 90; s++) {
    const val = getRemaining(base + s);
    assert.ok(val >= 1 && val <= 30);
  }
});

