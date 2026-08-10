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

// ============================================================
// LOAN PRODUCT: P2P Consumer Loan
// ============================================================
// Single loan product for all consumer loan purposes.
// Purpose (EDUCATION, MEDICAL, SHOPPING, PERSONAL, OTHER)
// is stored in the P2P Backend Loan.purpose field,
// NOT as separate Fineract products.
//
// Compatible with:
// - Phase 03: repaymentFrequencyType=MONTHS, repaymentEvery=1
//   → termMonths / 1 = numberOfRepayments
// - Phase 04: calculateLoanSchedule with flat interest
// ============================================================

export const P2P_CONSUMER_LOAN_PRODUCT = {
  name: 'P2P Consumer Loan',
  shortName: 'P2PC',
  description:
    'Personal consumer loan via P2P platform — all purposes (DEV)',
  currencyCode: 'VND',
  digitsAfterDecimal: 0,
  inMultiplesOf: 1,

  // Principal bounds
  principal: 10_000_000,
  minPrincipal: 5_000_000,
  maxPrincipal: 100_000_000,

  // Repayment configuration — monthly, 3-36 months
  numberOfRepayments: 12,
  minNumberOfRepayments: 3,
  maxNumberOfRepayments: 36,
  repaymentEvery: 1,
  repaymentFrequencyType: 2, // MONTHS

  // Interest — per month, flat
  interestRatePerPeriod: 1.5,
  minInterestRatePerPeriod: 1.0,
  maxInterestRatePerPeriod: 3.0,
  interestRateFrequencyType: 2, // PER MONTH
  interestType: 0, // FLAT
  interestCalculationPeriodType: 1, // SAME AS REPAYMENT PERIOD

  // Amortization
  amortizationType: 1, // EQUAL INSTALLMENTS

  // Transaction processing
  transactionProcessingStrategyCode: 'mifos-standard-strategy',

  // No multi-disbursement for consumer loans
  multiDisburseLoan: false,
  isInterestRecalculationEnabled: false,

  // Arrears / NPA
  graceOnArrearsAgeing: 0,
  overdueDaysForNPA: 90,

  // Calendar
  daysInYearType: 365,
  daysInMonthType: 30,

  // NONE accounting for development
  accountingRule: 1,

  locale: 'en',
  dateFormat: 'dd MMMM yyyy',
} as const;
