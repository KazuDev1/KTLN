'use strict';

const { listByRange, putJson, readJson } = require('../utils/fabric');

const keys = Object.freeze({
  audit: (id) => `AUDIT:${id}`,
  borrower: (ref) => `BORROWER:${ref}`,
  config: () => 'RULE_CONFIG:ACTIVE',
  loan: (id) => `LOAN:${id}`,
  penalty: (id) => `PENALTY:${id}`,
  penaltyPolicy: (id) => `PENALTY_POLICY:${id}`,
  repayment: (id) => `REPAYMENT:${id}`,
  transfer: (id) => `TRANSFER:${id}`,
});

class LedgerRepository {
  async get(ctx, key) { return readJson(ctx, key); }
  async put(ctx, key, value) { return putJson(ctx, key, value); }
  async exists(ctx, key) { return Boolean(await this.get(ctx, key)); }
  async list(ctx, prefix) { return listByRange(ctx, prefix, `${prefix}\uffff`); }

  async getBorrower(ctx, borrowerRef) { return this.get(ctx, keys.borrower(borrowerRef)); }
  async putBorrower(ctx, borrower) { return this.put(ctx, keys.borrower(borrower.borrowerRef), borrower); }
  async getConfig(ctx) { return this.get(ctx, keys.config()); }
  async putConfig(ctx, config) { return this.put(ctx, keys.config(), config); }
  async getLoan(ctx, loanId) { return this.get(ctx, keys.loan(loanId)); }
  async putLoan(ctx, loan) { return this.put(ctx, keys.loan(loan.loanId), loan); }
  async listLoans(ctx) { return this.list(ctx, 'LOAN:'); }
  async getPolicy(ctx, policyId) { return this.get(ctx, keys.penaltyPolicy(policyId)); }
  async putPolicy(ctx, policy) { return this.put(ctx, keys.penaltyPolicy(policy.policyId), policy); }
  async listPolicies(ctx) { return this.list(ctx, 'PENALTY_POLICY:'); }
  async getPenalty(ctx, penaltyId) { return this.get(ctx, keys.penalty(penaltyId)); }
  async putPenalty(ctx, penalty) { return this.put(ctx, keys.penalty(penalty.penaltyId), penalty); }
  async listPenalties(ctx) { return this.list(ctx, 'PENALTY:'); }
}

module.exports = { LedgerRepository, keys };
