/**
 * Product definitions for Fineract bootstrap.
 *
 * DEV_ONLY_FINANCIAL_CONFIGURATION
 *
 * These values are for development/testing only.
 * Production financial parameters must be reviewed and approved by business.
 */

// ============================================================
// SAVINGS PRODUCT: P2P Wallet
// ============================================================
// Single wallet product for both Borrower and Investor.
// Role-specific behavior is handled by the P2P Backend, not Fineract.
// ============================================================

export const P2P_WALLET_SAVINGS_PRODUCT = {
  name: 'P2P Wallet',
  shortName: 'P2PW',
  description:
    'P2P platform transactional wallet for Borrowers and Investors (DEV)',
  currencyCode: 'VND',
  digitsAfterDecimal: 0,
  inMultiplesOf: 1,

  // 0% interest — this is a transactional wallet, not a savings account
  nominalAnnualInterestRate: 0.0,
  interestCompoundingPeriodType: 1, // Monthly
  interestPostingPeriodType: 4, // Monthly
  interestCalculationType: 1, // Daily Balance
  interestCalculationDaysInYearType: 365,

  // No overdraft — P2P wallet should not go negative
  allowOverdraft: false,

  // No minimum balance requirements for dev
  withdrawalFeeForTransfers: false,
  enforceMinRequiredBalance: false,

  // NONE accounting for development
  accountingRule: 1,

  locale: 'en',
} as const;

