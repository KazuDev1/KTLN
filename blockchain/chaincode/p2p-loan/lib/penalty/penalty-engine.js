'use strict';

const {
  assertAuditor,
  emit,
  getInvoker,
  requireBoolean,
  requireInteger,
  requireValue,
  transactionDate,
  transactionTimestamp,
} = require('../utils/fabric');

/**
 * Penalty Engine owns penalty policy configuration, deterministic calculation,
 * immutable penalty records and the borrower/loan effects of a penalty.
 *
 * The contract remains the Fabric transaction boundary; this class contains
 * the penalty domain so it can be tested and evolved independently.
 */
class PenaltyEngine {
  constructor(repository, rules) {
    this.repository = repository;
    this.rules = rules;
  }

  async putPolicy(ctx, policyId, penaltyType, fixedAmount, rateBps, creditScoreReduce,
    blacklist, freezeBorrowing, markLoanDefault, requiresLatePayment) {
    assertAuditor(ctx);
    policyId = requireValue('policyId', policyId);
    const existing = await this.repository.getPolicy(ctx, policyId);
    const policy = {
      docType: 'penaltyPolicy', policyId, penaltyType: requireValue('penaltyType', penaltyType),
      fixedAmount: String(requireInteger('fixedAmount', fixedAmount, 0)),
      rateBps: String(requireInteger('rateBps', rateBps, 0, 100000)),
      creditScoreReduce: requireInteger('creditScoreReduce', creditScoreReduce, 0, 1000),
      blacklist: requireBoolean('blacklist', blacklist),
      freezeBorrowing: requireBoolean('freezeBorrowing', freezeBorrowing),
      markLoanDefault: requireBoolean('markLoanDefault', markLoanDefault),
      requiresLatePayment: requireBoolean('requiresLatePayment', requiresLatePayment),
      enabled: true, createdAt: existing?.createdAt ?? transactionTimestamp(ctx),
      updatedAt: transactionTimestamp(ctx), updatedBy: getInvoker(ctx),
    };
    await this.repository.putPolicy(ctx, policy);
    emit(ctx, 'PenaltyPolicyUpdated', { policyId, penaltyType: policy.penaltyType });
    return JSON.stringify(policy);
  }

  async disablePolicy(ctx, policyId) {
    assertAuditor(ctx);
    const policy = await this.repository.getPolicy(ctx, requireValue('policyId', policyId));
    if (!policy) throw new Error('PENALTY_POLICY_NOT_FOUND');
    policy.enabled = false;
    policy.updatedAt = transactionTimestamp(ctx);
    policy.updatedBy = getInvoker(ctx);
    await this.repository.putPolicy(ctx, policy);
    emit(ctx, 'PenaltyPolicyDisabled', { policyId: policy.policyId });
    return JSON.stringify(policy);
  }

  async calculate(ctx, loanId, policyId) {
    const loan = await this.getLoan(ctx, loanId);
    const policy = await this.requiredPolicy(ctx, policyId);
    const config = await this.rules.requiredConfig(ctx);
    this.validateTiming(ctx, loan, policy, config);
    return JSON.stringify({
      loanId: loan.loanId,
      policyId: policy.policyId,
      penaltyAmount: this.calculateAmount(loan, policy, config),
    });
  }

  async apply(ctx, penaltyId, loanId, policyId, reason) {
    assertAuditor(ctx);
    penaltyId = requireValue('penaltyId', penaltyId);
    if (await this.repository.getPenalty(ctx, penaltyId)) {
      throw new Error(`Penalty ${penaltyId} already exists`);
    }
    const loan = await this.getLoan(ctx, loanId);
    const policy = await this.requiredPolicy(ctx, policyId);
    const config = await this.rules.requiredConfig(ctx);
    this.validateTiming(ctx, loan, policy, config);
    const borrower = await this.repository.getBorrower(ctx, loan.borrowerRef);
    if (!borrower) throw new Error('BORROWER_NOT_FOUND');

    const createdAt = transactionTimestamp(ctx);
    const penaltyAmount = this.calculateAmount(loan, policy, config);
    const invoker = getInvoker(ctx);
    const penalty = {
      docType: 'penalty', penaltyId, loanId: loan.loanId, borrowerId: loan.borrowerRef,
      reason: requireValue('reason', reason), penaltyType: policy.penaltyType,
      penaltyAmount, createdAt, status: 'RECORDED', recordedBy: invoker,
      txId: ctx.stub.getTxID(), policyId: policy.policyId,
    };

    loan.totalPenaltyAmount = (BigInt(loan.totalPenaltyAmount ?? '0') + BigInt(penaltyAmount)).toString();
    loan.updatedAt = createdAt;
    if (policy.markLoanDefault) {
      loan.status = 'DEFAULTED';
      loan.defaultedAt = createdAt;
    }
    borrower.creditScore = Math.max(0, borrower.creditScore - policy.creditScoreReduce);
    borrower.blacklisted = borrower.blacklisted || policy.blacklist;
    borrower.borrowingFrozen = borrower.borrowingFrozen || policy.freezeBorrowing;
    borrower.updatedAt = createdAt;
    borrower.updatedBy = invoker;

    await this.repository.putPenalty(ctx, penalty);
    await this.repository.putLoan(ctx, loan);
    await this.repository.putBorrower(ctx, borrower);

    const domainEvents = ['PenaltyApplied', 'PenaltyRecorded'];
    if (policy.requiresLatePayment) domainEvents.push('LatePayment');
    if (policy.markLoanDefault) domainEvents.push('LoanDefault');
    console.info(JSON.stringify({ event: 'PenaltyApplied', penaltyAmount, penaltyId, txId: penalty.txId }));
    emit(ctx, 'PenaltyApplied', { domainEvents, loanId: loan.loanId, penaltyId, penaltyAmount });
    return JSON.stringify(penalty);
  }

  async list(ctx) {
    return this.repository.listPenalties(ctx);
  }

  async listByLoan(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    return (await this.list(ctx)).filter((penalty) => penalty.loanId === loanId);
  }

  async listByBorrower(ctx, borrowerRef) {
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    return (await this.list(ctx)).filter((penalty) => penalty.borrowerId === borrowerRef);
  }

  async history(ctx, penaltyId) {
    const key = `PENALTY:${requireValue('penaltyId', penaltyId)}`;
    const iterator = await ctx.stub.getHistoryForKey(key);
    const history = [];
    try {
      for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
        const entry = item.value;
        history.push({
          txId: entry.txId,
          timestamp: entry.timestamp ? { nanos: entry.timestamp.nanos, seconds: String(entry.timestamp.seconds) } : null,
          isDelete: entry.isDelete,
          value: entry.isDelete ? null : JSON.parse(entry.value.toString('utf8')),
        });
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify(history);
  }

  async getLoan(ctx, loanId) {
    const loan = await this.repository.getLoan(ctx, requireValue('loanId', loanId));
    if (!loan) throw new Error(`Loan ${loanId} does not exist`);
    return loan;
  }

  async requiredPolicy(ctx, policyId) {
    const policy = await this.repository.getPolicy(ctx, requireValue('policyId', policyId));
    if (!policy || !policy.enabled) throw new Error('PENALTY_POLICY_NOT_AVAILABLE');
    return policy;
  }

  validateTiming(ctx, loan, policy, config) {
    if (['SETTLED', 'REJECTED', 'CANCELLED'].includes(loan.status)) {
      throw new Error('LOAN_CLOSED_FOR_PENALTY');
    }
    if (!policy.requiresLatePayment) return;
    if (!loan.dueDate) throw new Error('LOAN_HAS_NO_DUE_DATE');
    const graceEndsAt = new Date(loan.dueDate);
    graceEndsAt.setUTCDate(graceEndsAt.getUTCDate() + config.lateDays);
    if (transactionDate(ctx) < graceEndsAt) throw new Error('LOAN_NOT_LATE');
  }

  calculateAmount(loan, policy, config) {
    const proportional = (BigInt(loan.outstandingPrincipal ?? loan.principalAmount) * BigInt(policy.rateBps)) / 10000n;
    const amount = BigInt(policy.fixedAmount) + proportional;
    if (amount > BigInt(config.maxPenaltyAmount)) throw new Error('PENALTY_EXCEEDS_SYSTEM_MAXIMUM');
    return amount.toString();
  }
}

module.exports = { PenaltyEngine };
