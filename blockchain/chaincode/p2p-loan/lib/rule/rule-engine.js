'use strict';

const { assertAuditor, emit, requirePositiveInteger } = require('../utils/fabric');
const {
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
} = require('../validators/loan-validators');

class RuleEngine {
  constructor(repository) { this.repository = repository; }

  async requiredConfig(ctx) {
    const config = await this.repository.getConfig(ctx);
    if (!config) throw new Error('RULE_CONFIG_NOT_FOUND');
    return config;
  }

  async validateCreateLoan(ctx, input) {
    const config = await this.requiredConfig(ctx);
    const borrower = await validateBorrowerExists(this.repository, ctx, input.borrowerRef);
    validateBorrowerKyc(borrower, config);
    validateBorrowerNotBlacklisted(borrower);
    validateAmount(input.principalAmount, config);
    validateInterestRate(input.annualInterestRate, config);
    validateDueDate(ctx, input.dueDate);
    validateLenderDifferent(input.borrowerRef, input.lenderRef);
    await validateBorrowerNoDefaultLoan(this.repository, ctx, input.borrowerRef);
    this.validated(ctx, 'CreateLoanV2', input.loanId);
    return { borrower, config };
  }

  async validateTransfer(ctx, input) {
    await this.requiredConfig(ctx);
    const sender = await validateBorrowerExists(this.repository, ctx, input.senderRef);
    const receiver = await validateBorrowerExists(this.repository, ctx, input.receiverRef);
    validateBorrowerNotBlacklisted(sender);
    validateBorrowerNotBlacklisted(receiver);
    validateLenderDifferent(input.senderRef, input.receiverRef);
    requirePositiveInteger('amount', input.amount);
    this.validated(ctx, 'Transfer', input.transferId);
  }

  async validateRepayment(ctx, loan, borrowerRef, amount) {
    await this.requiredConfig(ctx);
    validateLoanOwnership(loan, borrowerRef);
    validateLoanStatus(loan, ['DISBURSED', 'REPAYING']);
    requirePositiveInteger('amount', amount);
    this.validated(ctx, 'RepayLoan', loan.loanId);
  }

  async validateApproveLoan(ctx, loan) {
    assertAuditor(ctx);
    validateLoanStatus(loan, ['PENDING']);
    this.validated(ctx, 'ApproveLoan', loan.loanId);
  }

  async validateRejectLoan(ctx, loan) {
    assertAuditor(ctx);
    validateLoanStatus(loan, ['PENDING']);
    this.validated(ctx, 'RejectLoan', loan.loanId);
  }

  validateAuditTransaction(ctx, targetId) {
    assertAuditor(ctx);
    this.validated(ctx, 'AuditTransaction', targetId);
  }

  validated(ctx, operation, subjectId) {
    console.info(JSON.stringify({ event: 'RuleValidated', operation, subjectId, txId: ctx.stub.getTxID() }));
    emit(ctx, 'RuleValidated', { operation, subjectId });
  }
}

module.exports = { RuleEngine };
