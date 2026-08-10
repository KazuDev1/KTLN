'use strict';

const {
  decimalToScaled,
  requirePositiveInteger,
  transactionDate,
} = require('../utils/fabric');

async function validateBorrowerExists(repository, ctx, borrowerRef) {
  const borrower = await repository.getBorrower(ctx, borrowerRef);
  if (!borrower) throw new Error('BORROWER_NOT_FOUND');
  return borrower;
}

function validateBorrowerKyc(borrower, config) {
  if (borrower.kycStatus !== config.requiredKycStatus) {
    throw new Error('BORROWER_KYC_NOT_APPROVED');
  }
}

function validateBorrowerNotBlacklisted(borrower) {
  if (borrower.blacklisted) throw new Error('BORROWER_BLACKLISTED');
  if (borrower.borrowingFrozen) throw new Error('BORROWER_BORROWING_FROZEN');
}

function validateAmount(amount, config) {
  const normalized = requirePositiveInteger('amount', amount);
  if (BigInt(normalized) > BigInt(config.maxLoanAmount)) {
    throw new Error('AMOUNT_EXCEEDS_SYSTEM_MAXIMUM');
  }
  return normalized;
}

function validateInterestRate(annualInterestRate, config) {
  const rate = decimalToScaled('annualInterestRate', annualInterestRate);
  if (rate < decimalToScaled('minInterestRate', config.minInterestRate)
    || rate > decimalToScaled('maxInterestRate', config.maxInterestRate)) {
    throw new Error('INTEREST_RATE_OUT_OF_POLICY');
  }
}

function validateDueDate(ctx, dueDate) {
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime()) || due <= transactionDate(ctx)) {
    throw new Error('DUE_DATE_MUST_BE_IN_FUTURE');
  }
}

function validateLenderDifferent(borrowerRef, lenderRef) {
  if (borrowerRef === lenderRef) throw new Error('LENDER_MUST_DIFFER_FROM_BORROWER');
}

async function validateBorrowerNoDefaultLoan(repository, ctx, borrowerRef) {
  const loans = await repository.listLoans(ctx);
  if (loans.some((loan) => loan.borrowerRef === borrowerRef && loan.status === 'DEFAULTED')) {
    throw new Error('BORROWER_HAS_DEFAULTED_LOAN');
  }
}

function validateLoanStatus(loan, allowedStatuses) {
  if (!allowedStatuses.includes(loan.status)) {
    throw new Error(`LOAN_STATUS_INVALID:${loan.status}`);
  }
}

function validateLoanOwnership(loan, borrowerRef) {
  if (loan.borrowerRef !== borrowerRef) throw new Error('LOAN_DOES_NOT_BELONG_TO_BORROWER');
}

module.exports = {
  validateAmount,
  validateBorrowerExists,
  validateBorrowerKyc,
  validateBorrowerNoDefaultLoan,
  validateBorrowerNotBlacklisted,
  validateDueDate,
  validateInterestRate,
  validateLenderDifferent,
  validateLoanOwnership,
  validateLoanStatus,
};
