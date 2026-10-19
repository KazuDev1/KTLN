'use strict';

const { Contract } = require('fabric-contract-api');
const { LedgerRepository, keys } = require('./repository/ledger-repository');
const { PenaltyEngine } = require('./penalty/penalty-engine');
const { RuleEngine } = require('./rule/rule-engine');
const {
  assertAuditor,
  assertPlatform,
  assertPlatformOrAuditor,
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
    this.penalties = new PenaltyEngine(this.repository, this.rules);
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
    assertPlatform(ctx);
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

  /**
   * Records the first immutable proof for a Mongo loan application.  This is
   * deliberately separate from CreateLoanV2: submission happens before AI,
   * admin approval and lender assignment, so it must not create a financial
   * loan account or require rule-governance state that belongs to a later
   * lifecycle phase.
   *
   * The key is deterministic and retries return the original evidence rather
   * than creating a second ledger record. borrowerRef is a pseudonymous hash;
   * no borrower PII is accepted by this transaction.
   */
  async RecordLoanApplicationSubmitted(ctx, loanId, borrowerRef, principalAmount, currency, termMonths, applicationHash, submittedAt) {
    assertPlatform(ctx);
    loanId = requireValue('loanId', loanId);
    borrowerRef = requireHash('borrowerRef', borrowerRef);
    principalAmount = requirePositiveInteger('principalAmount', principalAmount);
    currency = requireValue('currency', currency).toUpperCase();
    if (!CURRENCIES.has(currency)) throw new Error(`currency ${currency} is not allowed`);
    termMonths = requireInteger('termMonths', termMonths, 1, 60);
    applicationHash = requireHash('applicationHash', applicationHash);
    submittedAt = requireTimestamp('submittedAt', submittedAt);

    const key = ctx.stub.createCompositeKey('LOAN_APPLICATION_SUBMITTED', [loanId]);
    const existing = await readJson(ctx, key);
    if (existing) {
      const sameApplication = existing.loanId === loanId
        && existing.borrowerRef === borrowerRef
        && existing.applicationHash === applicationHash
        && existing.principalAmount === principalAmount
        && existing.currency === currency
        && existing.termMonths === termMonths;
      if (!sameApplication) throw new Error(`Loan application ${loanId} already exists with different evidence`);
      return JSON.stringify({ ...existing, idempotentReplay: true });
    }

    const evidence = {
      applicationHash,
      borrowerRef,
      currency,
      docType: 'loanApplicationEvidence',
      eventType: 'LOAN_APPLICATION_SUBMITTED',
      loanId,
      principalAmount,
      recordedAt: transactionTimestamp(ctx),
      submittedAt,
      termMonths,
      txId: ctx.stub.getTxID(),
    };
    await putJson(ctx, key, evidence);
    emit(ctx, 'LoanApplicationSubmitted', {
      eventType: evidence.eventType,
      loanId,
      timestamp: evidence.recordedAt,
    });
    return JSON.stringify(evidence);
  }

  async GetLoanApplicationSubmitted(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    const key = ctx.stub.createCompositeKey('LOAN_APPLICATION_SUBMITTED', [loanId]);
    return JSON.stringify(await readJson(ctx, key));
  }

  async UpdateLoanStatus(ctx, loanId, newStatus, eventHash, updatedAt) {
    // The checked-in legacy CLI uses Platform identity for the APPROVED
    // transition. Keep both consortium MSPs until a transition-level role
    // policy is explicitly approved; all other MSPs are rejected.
    assertPlatformOrAuditor(ctx);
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
    assertPlatformOrAuditor(ctx);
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
    assertPlatformOrAuditor(ctx);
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
    assertPlatformOrAuditor(ctx);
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
    assertPlatformOrAuditor(ctx);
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
    assertPlatform(ctx);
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
    assertAuditor(ctx);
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
    assertAuditor(ctx);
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
    assertPlatform(ctx);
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
    assertPlatform(ctx);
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
    assertAuditor(ctx);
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

  async PutPenaltyPolicy(ctx, policyId, penaltyType, fixedAmount, rateBps, creditScoreReduce, blacklist, freezeBorrowing, markLoanDefault, requiresLatePayment) {
    return this.penalties.putPolicy(ctx, policyId, penaltyType, fixedAmount, rateBps, creditScoreReduce,
      blacklist, freezeBorrowing, markLoanDefault, requiresLatePayment);
  }

  async DisablePenaltyPolicy(ctx, policyId) {
    return this.penalties.disablePolicy(ctx, policyId);
  }

  async CalculatePenalty(ctx, loanId, policyId) {
    return this.penalties.calculate(ctx, loanId, policyId);
  }

  async ApplyPenalty(ctx, penaltyId, loanId, policyId, reason) {
    return this.penalties.apply(ctx, penaltyId, loanId, policyId, reason);
  }

  async GetPenalties(ctx) { return JSON.stringify(await this.penalties.list(ctx)); }

  async GetLoanPenalties(ctx, loanId) {
    return JSON.stringify(await this.penalties.listByLoan(ctx, loanId));
  }

  async GetBorrowerPenalties(ctx, borrowerRef) {
    return JSON.stringify(await this.penalties.listByBorrower(ctx, borrowerRef));
  }

  async GetPenaltyHistory(ctx, penaltyId) { return this.penalties.history(ctx, penaltyId); }

  async getLoan(ctx, loanId) {
    const loan = await this.repository.getLoan(ctx, requireValue('loanId', loanId));
    if (!loan) throw new Error(`Loan ${loanId} does not exist`);
    return loan;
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
