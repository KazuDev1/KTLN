'use strict';

const { Contract } = require('fabric-contract-api');
const { LedgerRepository, keys } = require('./repository/ledger-repository');
const { RuleEngine } = require('./rule/rule-engine');
const {
  assertAuditor,
  emit,
  getInvoker,
  putJson,
  readJson,
  requireBoolean,
  requireDecimal,
  requireHash,
  requireInteger,
  requirePositiveInteger,
  requireTimestamp,
  requireValue,
  transactionDate,
  transactionTimestamp,
} = require('./utils/fabric');

const LOAN_PREFIX = 'LOAN:';
const RISK_TIERS = new Set(['A', 'B', 'C', 'D', 'E']);
const CURRENCIES = new Set(['VND']);
const LEGACY_TRANSITIONS = {
  CREATED: new Set(['APPROVED', 'REJECTED', 'CANCELLED']),
  APPROVED: new Set(['FUNDING', 'CANCELLED']),
  FUNDING: new Set(['FUNDED', 'CANCELLED']),
  FUNDED: new Set(['DISBURSED', 'CANCELLED']),
  DISBURSED: new Set(['REPAYING', 'DEFAULTED']),
  REPAYING: new Set(['SETTLED', 'DEFAULTED']),
  REJECTED: new Set(),
  CANCELLED: new Set(),
  DEFAULTED: new Set(),
  SETTLED: new Set(),
};

function loanKey(loanId) { return `${LOAN_PREFIX}${loanId}`; }

function validateLoanFields({
  annualInterestRate, creditScore, currency, documentHash, loanId,
  principalAmount, purposeCode, riskTier, termMonths,
}) {
  const normalizedLoanId = requireValue('loanId', loanId);
  const normalizedPrincipal = requirePositiveInteger('principalAmount', principalAmount);
  const normalizedCurrency = requireValue('currency', currency).toUpperCase();
  if (!CURRENCIES.has(normalizedCurrency)) throw new Error(`currency ${normalizedCurrency} is not allowed`);
  const normalizedTermMonths = requireInteger('termMonths', termMonths, 1, 60);
  const normalizedRate = requireDecimal('annualInterestRate', annualInterestRate);
  const normalizedPurpose = requireValue('purposeCode', purposeCode);
  const normalizedTier = requireValue('riskTier', riskTier).toUpperCase();
  if (!RISK_TIERS.has(normalizedTier)) throw new Error('riskTier must be one of A, B, C, D, E');
  const normalizedScore = requireInteger('creditScore', creditScore, 0, 1000);
  return {
    annualInterestRate: normalizedRate,
    creditScore: normalizedScore,
    currency: normalizedCurrency,
    documentHash: requireHash('documentHash', documentHash),
    loanId: normalizedLoanId,
    principalAmount: normalizedPrincipal,
    purposeCode: normalizedPurpose,
    riskTier: normalizedTier,
    termMonths: normalizedTermMonths,
  };
}

function decode(buffer) { return JSON.parse(buffer.toString('utf8')); }

class LoanContract extends Contract {
  constructor() {
    super('LoanContract');
    this.repository = new LedgerRepository();
    this.rules = new RuleEngine(this.repository);
  }

  // -------------------------------------------------------------------------
  // Legacy public API. These methods retain their exact arguments and state
  // format so current gateway scripts and already committed loans keep working.
  // New applications should call the V2 methods below.
  // -------------------------------------------------------------------------
  async LoanExists(ctx, loanId) {
    requireValue('loanId', loanId);
    const value = await ctx.stub.getState(loanKey(loanId));
    return Boolean(value && value.length > 0);
  }

  async CreateLoan(ctx, loanId, borrowerRef, principalAmount, currency, termMonths, annualInterestRate, purposeCode, riskTier, creditScore, documentHash, createdAt) {
    const fields = validateLoanFields({ annualInterestRate, creditScore, currency, documentHash, loanId, principalAmount, purposeCode, riskTier, termMonths });
    if (await this.LoanExists(ctx, fields.loanId)) throw new Error(`Loan ${fields.loanId} already exists`);
    const loan = {
      docType: 'loan',
      ...fields,
      borrowerRef: requireValue('borrowerRef', borrowerRef),
      createdAt: requireTimestamp('createdAt', createdAt),
      status: 'CREATED',
      totalFundedAmount: '0',
      updatedAt: requireTimestamp('createdAt', createdAt),
    };
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanCreated', { loanId: loan.loanId, timestamp: loan.createdAt });
    return JSON.stringify(loan);
  }

  async ReadLoan(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    const loan = await this.repository.getLoan(ctx, loanId);
    if (!loan) throw new Error(`Loan ${loanId} does not exist`);
    return JSON.stringify(loan);
  }

  async UpdateLoanStatus(ctx, loanId, newStatus, eventHash, updatedAt) {
    const loan = await this.getLoan(ctx, loanId);
    newStatus = requireValue('newStatus', newStatus).toUpperCase();
    eventHash = requireHash('eventHash', eventHash);
    updatedAt = requireTimestamp('updatedAt', updatedAt);
    if (!LEGACY_TRANSITIONS[loan.status] || !LEGACY_TRANSITIONS[loan.status].has(newStatus)) {
      throw new Error(`Invalid status transition ${loan.status} -> ${newStatus}`);
    }
    loan.status = newStatus;
    loan.updatedAt = updatedAt;
    loan.lastEventHash = eventHash;
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanStatusUpdated', { loanId: loan.loanId, timestamp: updatedAt });
    return JSON.stringify(loan);
  }

  async RecordFunding(ctx, loanId, fundingId, amount, fundingHash, fundedAt) {
    const loan = await this.getLoan(ctx, loanId);
    fundingId = requireValue('fundingId', fundingId);
    amount = requirePositiveInteger('amount', amount);
    fundingHash = requireHash('fundingHash', fundingHash);
    fundedAt = requireTimestamp('fundedAt', fundedAt);
    if (!['FUNDING', 'FUNDED'].includes(loan.status)) throw new Error('Funding can only be recorded in FUNDING or FUNDED status');
    const key = ctx.stub.createCompositeKey('LOAN_FUNDING', [loanId, fundingId]);
    if ((await ctx.stub.getState(key)).length > 0) throw new Error(`Funding ${fundingId} already exists`);
    const funding = { docType: 'loanFunding', fundingHash, fundingId, fundedAt, loanId, amount };
    loan.totalFundedAmount = (BigInt(loan.totalFundedAmount) + BigInt(amount)).toString();
    loan.updatedAt = fundedAt;
    await putJson(ctx, key, funding);
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanFundingRecorded', { loanId, timestamp: fundedAt });
    return JSON.stringify(funding);
  }

  async RecordDisbursement(ctx, loanId, disbursementId, disbursementHash, disbursedAt) {
    const loan = await this.getLoan(ctx, loanId);
    if (loan.status !== 'DISBURSED') throw new Error('Loan must be DISBURSED before recording disbursement');
    disbursementId = requireValue('disbursementId', disbursementId);
    disbursementHash = requireHash('disbursementHash', disbursementHash);
    disbursedAt = requireTimestamp('disbursedAt', disbursedAt);
    const key = ctx.stub.createCompositeKey('LOAN_DISBURSEMENT', [loanId, disbursementId]);
    if ((await ctx.stub.getState(key)).length > 0) throw new Error(`Disbursement ${disbursementId} already exists`);
    const value = { disbursementHash, disbursementId, disbursedAt, docType: 'loanDisbursement', loanId };
    loan.updatedAt = disbursedAt;
    await putJson(ctx, key, value);
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanDisbursed', { loanId, timestamp: disbursedAt });
    return JSON.stringify(value);
  }

  async RecordRepayment(ctx, loanId, repaymentId, repaymentHash, repaidAt) {
    const loan = await this.getLoan(ctx, loanId);
    if (!['REPAYING', 'SETTLED'].includes(loan.status)) throw new Error('Loan must be REPAYING or SETTLED before recording repayment');
    repaymentId = requireValue('repaymentId', repaymentId);
    repaymentHash = requireHash('repaymentHash', repaymentHash);
    repaidAt = requireTimestamp('repaidAt', repaidAt);
    const key = ctx.stub.createCompositeKey('LOAN_REPAYMENT', [loanId, repaymentId]);
    if ((await ctx.stub.getState(key)).length > 0) throw new Error(`Repayment ${repaymentId} already exists`);
    const value = { docType: 'loanRepayment', loanId, repaymentHash, repaymentId, repaidAt };
    loan.updatedAt = repaidAt;
    await putJson(ctx, key, value);
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanRepaymentRecorded', { loanId, timestamp: repaidAt });
    return JSON.stringify(value);
  }

  async SettleLoan(ctx, loanId, settlementHash, settledAt) {
    const loan = await this.getLoan(ctx, loanId);
    if (loan.status !== 'REPAYING') throw new Error('Only REPAYING loans can be settled');
    loan.status = 'SETTLED';
    loan.settlementHash = requireHash('settlementHash', settlementHash);
    loan.updatedAt = requireTimestamp('settledAt', settledAt);
    await this.repository.putLoan(ctx, loan);
    emit(ctx, 'LoanSettled', { loanId: loan.loanId, timestamp: loan.updatedAt });
    return JSON.stringify(loan);
  }

  async GetLoanHistory(ctx, loanId) { return this.historyForKey(ctx, loanKey(requireValue('loanId', loanId))); }

  async VerifyLoanHash(ctx, loanId, expectedDocumentHash) {
    const loan = await this.getLoan(ctx, loanId);
    return JSON.stringify({ loanId: loan.loanId, matches: loan.documentHash === requireHash('expectedDocumentHash', expectedDocumentHash) });
  }

  async GetAllLoans(ctx) {
    const iterator = await ctx.stub.getStateByRange(LOAN_PREFIX, 'LOAN;');
    const loans = [];
    try {
      for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
        const value = decode(item.value.value);
        if (value.docType === 'loan') loans.push(value);
      }
    } finally { await iterator.close(); }
    return JSON.stringify(loans);
  }

  // -------------------------------------------------------------------------
  // Governance and RuleConfig. Values are supplied and versioned on-ledger;
  // the contract contains no business-limit defaults.
  // -------------------------------------------------------------------------
  async PutRuleConfig(ctx, maxLoanAmount, minInterestRate, maxInterestRate, lateDays, maxPenaltyAmount, requiredKycStatus) {
    assertAuditor(ctx);
    const minRate = requireDecimal('minInterestRate', minInterestRate);
    const maxRate = requireDecimal('maxInterestRate', maxInterestRate);
    if (Number(minRate) > Number(maxRate)) throw new Error('MIN_INTEREST_RATE_EXCEEDS_MAXIMUM');
    const now = transactionTimestamp(ctx);
    const existing = await this.repository.getConfig(ctx);
    const config = {
      docType: 'ruleConfig',
      version: (existing?.version ?? 0) + 1,
      maxLoanAmount: requirePositiveInteger('maxLoanAmount', maxLoanAmount),
      minInterestRate: minRate,
      maxInterestRate: maxRate,
      lateDays: requireInteger('lateDays', lateDays, 0, 3650),
      maxPenaltyAmount: requirePositiveInteger('maxPenaltyAmount', maxPenaltyAmount),
      requiredKycStatus: requireValue('requiredKycStatus', requiredKycStatus),
      updatedAt: now,
      updatedBy: getInvoker(ctx),
    };
    await this.repository.putConfig(ctx, config);
    emit(ctx, 'RuleConfigUpdated', { version: config.version });
    return JSON.stringify(config);
  }

  async GetRules(ctx) {
    return JSON.stringify({ config: await this.repository.getConfig(ctx), penaltyPolicies: await this.repository.listPolicies(ctx) });
  }

  async RegisterBorrower(ctx, borrowerRef, kycStatus, creditScore, blacklisted, borrowingFrozen) {
    assertAuditor(ctx);
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    const now = transactionTimestamp(ctx);
    const existing = await this.repository.getBorrower(ctx, borrowerRef);
    const borrower = {
      docType: 'borrower',
      borrowerRef,
      kycStatus: requireValue('kycStatus', kycStatus),
      creditScore: requireInteger('creditScore', creditScore, 0, 1000),
      blacklisted: requireBoolean('blacklisted', blacklisted),
      borrowingFrozen: requireBoolean('borrowingFrozen', borrowingFrozen),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      updatedBy: getInvoker(ctx),
    };
    await this.repository.putBorrower(ctx, borrower);
    emit(ctx, 'BorrowerRegistered', { borrowerRef });
    return JSON.stringify(borrower);
  }

  async GetBorrower(ctx, borrowerRef) {
    const borrower = await this.repository.getBorrower(ctx, requireValue('borrowerRef', borrowerRef));
    if (!borrower) throw new Error('BORROWER_NOT_FOUND');
    return JSON.stringify(borrower);
  }

  // -------------------------------------------------------------------------
  // Rule-engine protected transactions. They use the Fabric transaction time,
  // not the caller clock, and execute during proposal simulation/endorsement.
  // -------------------------------------------------------------------------
  async CreateLoanV2(ctx, loanId, borrowerRef, lenderRef, principalAmount, currency, termMonths, annualInterestRate, purposeCode, riskTier, creditScore, documentHash, dueDate) {
    const fields = validateLoanFields({ annualInterestRate, creditScore, currency, documentHash, loanId, principalAmount, purposeCode, riskTier, termMonths });
    if (await this.LoanExists(ctx, fields.loanId)) throw new Error(`Loan ${fields.loanId} already exists`);
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    lenderRef = requireValue('lenderRef', lenderRef);
    dueDate = requireTimestamp('dueDate', dueDate);
    await this.rules.validateCreateLoan(ctx, { ...fields, borrowerRef, dueDate, lenderRef });
    const createdAt = transactionTimestamp(ctx);
    const loan = {
      docType: 'loan', ...fields, borrowerRef, lenderRef, dueDate,
      createdAt, updatedAt: createdAt, status: 'PENDING', totalFundedAmount: '0',
      totalPenaltyAmount: '0', totalRepaidAmount: '0', outstandingPrincipal: fields.principalAmount,
    };
    await this.repository.putLoan(ctx, loan);
    return JSON.stringify(loan);
  }

  async ApproveLoan(ctx, loanId, approvalHash) {
    const loan = await this.getLoan(ctx, loanId);
    await this.rules.validateApproveLoan(ctx, loan);
    loan.status = 'APPROVED';
    loan.approvalHash = requireHash('approvalHash', approvalHash);
    loan.approvedAt = transactionTimestamp(ctx);
    loan.updatedAt = loan.approvedAt;
    await this.repository.putLoan(ctx, loan);
    return JSON.stringify(loan);
  }

  async RejectLoan(ctx, loanId, rejectionHash) {
    const loan = await this.getLoan(ctx, loanId);
    await this.rules.validateRejectLoan(ctx, loan);
    loan.status = 'REJECTED';
    loan.rejectionHash = requireHash('rejectionHash', rejectionHash);
    loan.rejectedAt = transactionTimestamp(ctx);
    loan.updatedAt = loan.rejectedAt;
    await this.repository.putLoan(ctx, loan);
    return JSON.stringify(loan);
  }

  async Transfer(ctx, transferId, senderRef, receiverRef, amount, transferHash) {
    transferId = requireValue('transferId', transferId);
    const key = keys.transfer(transferId);
    if (await this.repository.exists(ctx, key)) throw new Error(`Transfer ${transferId} already exists`);
    senderRef = requireValue('senderRef', senderRef);
    receiverRef = requireValue('receiverRef', receiverRef);
    amount = requirePositiveInteger('amount', amount);
    await this.rules.validateTransfer(ctx, { amount, receiverRef, senderRef, transferId });
    const transfer = {
      docType: 'transfer', transferId, senderRef, receiverRef, amount,
      transferHash: requireHash('transferHash', transferHash), createdAt: transactionTimestamp(ctx),
    };
    await this.repository.put(ctx, key, transfer);
    return JSON.stringify(transfer);
  }

  async RepayLoan(ctx, repaymentId, loanId, borrowerRef, amount, repaymentHash) {
    repaymentId = requireValue('repaymentId', repaymentId);
    if (await this.repository.exists(ctx, keys.repayment(repaymentId))) throw new Error(`Repayment ${repaymentId} already exists`);
    const loan = await this.getLoan(ctx, loanId);
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    amount = requirePositiveInteger('amount', amount);
    await this.rules.validateRepayment(ctx, loan, borrowerRef, amount);
    if (BigInt(amount) > BigInt(loan.outstandingPrincipal ?? loan.principalAmount)) throw new Error('REPAYMENT_EXCEEDS_OUTSTANDING_PRINCIPAL');
    const repaidAt = transactionTimestamp(ctx);
    const outstandingPrincipal = (BigInt(loan.outstandingPrincipal ?? loan.principalAmount) - BigInt(amount)).toString();
    const repayment = {
      docType: 'repayment', repaymentId, loanId: loan.loanId, borrowerRef, amount,
      repaymentHash: requireHash('repaymentHash', repaymentHash), repaidAt, txId: ctx.stub.getTxID(),
    };
    loan.outstandingPrincipal = outstandingPrincipal;
    loan.totalRepaidAmount = (BigInt(loan.totalRepaidAmount ?? '0') + BigInt(amount)).toString();
    loan.status = outstandingPrincipal === '0' ? 'SETTLED' : 'REPAYING';
    loan.updatedAt = repaidAt;
    await this.repository.put(ctx, keys.repayment(repaymentId), repayment);
    await this.repository.putLoan(ctx, loan);
    return JSON.stringify(repayment);
  }

  async AuditTransaction(ctx, auditId, targetType, targetId, action, evidenceHash) {
    auditId = requireValue('auditId', auditId);
    if (await this.repository.exists(ctx, keys.audit(auditId))) throw new Error(`Audit ${auditId} already exists`);
    targetId = requireValue('targetId', targetId);
    this.rules.validateAuditTransaction(ctx, targetId);
    const audit = {
      docType: 'audit', auditId, targetType: requireValue('targetType', targetType), targetId,
      action: requireValue('action', action), evidenceHash: requireHash('evidenceHash', evidenceHash),
      recordedAt: transactionTimestamp(ctx), recordedBy: getInvoker(ctx), txId: ctx.stub.getTxID(),
    };
    await this.repository.put(ctx, keys.audit(auditId), audit);
    return JSON.stringify(audit);
  }

  // -------------------------------------------------------------------------
  // Configurable penalty engine. Each policy supplies its own amount, score
  // and restriction effects. Penalty records are create-only immutable facts.
  // -------------------------------------------------------------------------
  async PutPenaltyPolicy(ctx, policyId, penaltyType, fixedAmount, rateBps, creditScoreReduce, blacklist, freezeBorrowing, markLoanDefault, requiresLatePayment) {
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

  async DisablePenaltyPolicy(ctx, policyId) {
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

  async CalculatePenalty(ctx, loanId, policyId) {
    const loan = await this.getLoan(ctx, loanId);
    const policy = await this.requiredPolicy(ctx, policyId);
    const config = await this.rules.requiredConfig(ctx);
    this.validatePenaltyTiming(ctx, loan, policy, config);
    return JSON.stringify({ loanId: loan.loanId, policyId: policy.policyId, penaltyAmount: this.calculatePenaltyAmount(loan, policy, config) });
  }

  async ApplyPenalty(ctx, penaltyId, loanId, policyId, reason) {
    assertAuditor(ctx);
    penaltyId = requireValue('penaltyId', penaltyId);
    if (await this.repository.getPenalty(ctx, penaltyId)) throw new Error(`Penalty ${penaltyId} already exists`);
    const loan = await this.getLoan(ctx, loanId);
    const policy = await this.requiredPolicy(ctx, policyId);
    const config = await this.rules.requiredConfig(ctx);
    this.validatePenaltyTiming(ctx, loan, policy, config);
    const borrower = await this.repository.getBorrower(ctx, loan.borrowerRef);
    if (!borrower) throw new Error('BORROWER_NOT_FOUND');
    const createdAt = transactionTimestamp(ctx);
    const penaltyAmount = this.calculatePenaltyAmount(loan, policy, config);
    const invoker = getInvoker(ctx);
    const penalty = {
      docType: 'penalty', penaltyId, loanId: loan.loanId, borrowerId: loan.borrowerRef,
      reason: requireValue('reason', reason), penaltyType: policy.penaltyType,
      penaltyAmount, createdAt, status: 'RECORDED', recordedBy: invoker,
      txId: ctx.stub.getTxID(), policyId: policy.policyId,
    };
    loan.totalPenaltyAmount = (BigInt(loan.totalPenaltyAmount ?? '0') + BigInt(penaltyAmount)).toString();
    loan.updatedAt = createdAt;
    if (policy.markLoanDefault) { loan.status = 'DEFAULTED'; loan.defaultedAt = createdAt; }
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

  async GetPenalties(ctx) { return JSON.stringify(await this.repository.listPenalties(ctx)); }

  async GetLoanPenalties(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    return JSON.stringify((await this.repository.listPenalties(ctx)).filter((penalty) => penalty.loanId === loanId));
  }

  async GetBorrowerPenalties(ctx, borrowerRef) {
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    return JSON.stringify((await this.repository.listPenalties(ctx)).filter((penalty) => penalty.borrowerId === borrowerRef));
  }

  async GetPenaltyHistory(ctx, penaltyId) { return this.historyForKey(ctx, keys.penalty(requireValue('penaltyId', penaltyId))); }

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

  validatePenaltyTiming(ctx, loan, policy, config) {
    if (['SETTLED', 'REJECTED', 'CANCELLED'].includes(loan.status)) throw new Error('LOAN_CLOSED_FOR_PENALTY');
    if (!policy.requiresLatePayment) return;
    if (!loan.dueDate) throw new Error('LOAN_HAS_NO_DUE_DATE');
    const graceEndsAt = new Date(loan.dueDate);
    graceEndsAt.setUTCDate(graceEndsAt.getUTCDate() + config.lateDays);
    if (transactionDate(ctx) < graceEndsAt) throw new Error('LOAN_NOT_LATE');
  }

  calculatePenaltyAmount(loan, policy, config) {
    const proportional = (BigInt(loan.outstandingPrincipal ?? loan.principalAmount) * BigInt(policy.rateBps)) / 10000n;
    const amount = BigInt(policy.fixedAmount) + proportional;
    if (amount > BigInt(config.maxPenaltyAmount)) throw new Error('PENALTY_EXCEEDS_SYSTEM_MAXIMUM');
    return amount.toString();
  }

  async historyForKey(ctx, key) {
    const iterator = await ctx.stub.getHistoryForKey(key);
    const history = [];
    try {
      for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
        const entry = item.value;
        history.push({
          txId: entry.txId,
          timestamp: entry.timestamp ? { nanos: entry.timestamp.nanos, seconds: String(entry.timestamp.seconds) } : null,
          isDelete: entry.isDelete,
          value: entry.isDelete ? null : decode(entry.value),
        });
      }
    } finally { await iterator.close(); }
    return JSON.stringify(history);
  }
}

module.exports = LoanContract;
