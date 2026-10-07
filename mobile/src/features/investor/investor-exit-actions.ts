export function canSubmitSellerExit(input: {
  eligibilityStatus: string | null;
  working: boolean;
  acceptedTerms: boolean;
  acceptedAccruedInterestWaiver: boolean;
  pinLength: number;
  otpLength: number;
}) {
  return input.eligibilityStatus === 'ELIGIBLE' && !input.working && input.acceptedTerms && input.acceptedAccruedInterestWaiver && input.pinLength >= 4 && input.otpLength >= 6;
}

export function canOpenSellerExitAuth(input: {
  eligibilityStatus: string | null;
  working: boolean;
  acceptedTerms: boolean;
  acceptedAccruedInterestWaiver: boolean;
}) {
  return input.eligibilityStatus === 'ELIGIBLE' && !input.working && input.acceptedTerms && input.acceptedAccruedInterestWaiver;
}


export function isHistoricalInvestment(status: string) {
  return ['COMPLETED', 'REPAID', 'SETTLED', 'REFUNDED', 'TRANSFERRED'].includes(status.toUpperCase());
}

export const TRANSFERRED_INVESTMENT_LABEL = 'Đã chuyển nhượng';

export function canAcceptBuyerExit(input: {
  hasSelectedListing: boolean;
  working: boolean;
  acceptedTerms: boolean;
  pinLength: number;
  otpLength: number;
}) {
  return input.hasSelectedListing && !input.working && input.acceptedTerms && input.pinLength >= 4 && input.otpLength >= 6;
}

export function sellerCanCancelExit(status: string) {
  return status === 'LISTED';
}

export function buyerCanRetryExit(status: string) {
  return ['MATCHED', 'PAYMENT_PENDING', 'TRANSFER_PENDING'].includes(status);
}
