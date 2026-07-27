'use strict';

const { Contract } = require('fabric-contract-api');

const LOAN_PREFIX = 'LOAN:';
const SHA256 = /^[a-fA-F0-9]{64}$/;
const POSITIVE_INTEGER = /^[1-9][0-9]*$/;
const DECIMAL = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;
const RISK_TIERS = new Set(['A', 'B', 'C', 'D', 'E']);
const CURRENCIES = new Set(['VND']);
const TRANSITIONS = {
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

function requireValue(name, value) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${name} must not be empty`);
  return value.trim();
}

function requireHash(name, value) {
  const normalized = requireValue(name, value);
  if (!SHA256.test(normalized)) throw new Error(`${name} must be a 64-character SHA-256 hexadecimal value`);
  return normalized.toLowerCase();
}

function requirePositiveAmount(name, value) {
  const normalized = requireValue(name, value);
  if (!POSITIVE_INTEGER.test(normalized)) throw new Error(`${name} must be a positive integer string`);
  return normalized;
}

function requireTimestamp(name, value) {
  const normalized = requireValue(name, value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(normalized) || Number.isNaN(Date.parse(normalized))) {
    throw new Error(`${name} must be an ISO-8601 UTC timestamp`);
  }
  return normalized;
}

function parseInteger(name, value, min, max) {
  const normalized = requireValue(name, value);
  if (!/^[0-9]+$/.test(normalized)) throw new Error(`${name} must be an integer`);
  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`${name} must be between ${min} and ${max}`);
  return parsed;
}

function decode(buffer) {
  return JSON.parse(buffer.toString('utf8'));
}

class LoanContract extends Contract {
  loanKey(loanId) {
    return `${LOAN_PREFIX}${loanId}`;
  }

  async LoanExists(ctx, loanId) {
    requireValue('loanId', loanId);
    const value = await ctx.stub.getState(this.loanKey(loanId));
    return Boolean(value && value.length > 0);
  }

  async CreateLoan(ctx, loanId, borrowerRef, principalAmount, currency, termMonths, annualInterestRate, purposeCode, riskTier, creditScore, documentHash, createdAt) {
    loanId = requireValue('loanId', loanId);
    if (await this.LoanExists(ctx, loanId)) throw new Error(`Loan ${loanId} already exists`);
    borrowerRef = requireValue('borrowerRef', borrowerRef);
    principalAmount = requirePositiveAmount('principalAmount', principalAmount);
    currency = requireValue('currency', currency).toUpperCase();
    if (!CURRENCIES.has(currency)) throw new Error(`currency ${currency} is not allowed`);
    const parsedTermMonths = parseInteger('termMonths', termMonths, 1, 60);
    annualInterestRate = requireValue('annualInterestRate', annualInterestRate);
    if (!DECIMAL.test(annualInterestRate)) throw new Error('annualInterestRate must be a decimal string');
    purposeCode = requireValue('purposeCode', purposeCode);
    riskTier = requireValue('riskTier', riskTier).toUpperCase();
    if (!RISK_TIERS.has(riskTier)) throw new Error('riskTier must be one of A, B, C, D, E');
    const parsedCreditScore = parseInteger('creditScore', creditScore, 0, 1000);
    documentHash = requireHash('documentHash', documentHash);
    createdAt = requireTimestamp('createdAt', createdAt);

    const loan = { docType: 'loan', loanId, borrowerRef, principalAmount, currency, termMonths: parsedTermMonths, annualInterestRate, purposeCode, riskTier, creditScore: parsedCreditScore, documentHash, status: 'CREATED', totalFundedAmount: '0', createdAt, updatedAt: createdAt };
    await ctx.stub.putState(this.loanKey(loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanCreated', loanId, createdAt);
    return JSON.stringify(loan);
  }

  async ReadLoan(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    const value = await ctx.stub.getState(this.loanKey(loanId));
    if (!value || value.length === 0) throw new Error(`Loan ${loanId} does not exist`);
    return value.toString('utf8');
  }

  async UpdateLoanStatus(ctx, loanId, newStatus, eventHash, updatedAt) {
    const loan = await this.getLoan(ctx, loanId);
    newStatus = requireValue('newStatus', newStatus).toUpperCase();
    eventHash = requireHash('eventHash', eventHash);
    updatedAt = requireTimestamp('updatedAt', updatedAt);
    if (!TRANSITIONS[loan.status] || !TRANSITIONS[loan.status].has(newStatus)) throw new Error(`Invalid status transition ${loan.status} -> ${newStatus}`);
    loan.status = newStatus;
    loan.updatedAt = updatedAt;
    loan.lastEventHash = eventHash;
    await ctx.stub.putState(this.loanKey(loan.loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanStatusUpdated', loan.loanId, updatedAt);
    return JSON.stringify(loan);
  }

  async RecordFunding(ctx, loanId, fundingId, amount, fundingHash, fundedAt) {
    const loan = await this.getLoan(ctx, loanId);
    fundingId = requireValue('fundingId', fundingId);
    amount = requirePositiveAmount('amount', amount);
    fundingHash = requireHash('fundingHash', fundingHash);
    fundedAt = requireTimestamp('fundedAt', fundedAt);
    if (!['FUNDING', 'FUNDED'].includes(loan.status)) throw new Error('Funding can only be recorded in FUNDING or FUNDED status');
    const key = ctx.stub.createCompositeKey('LOAN_FUNDING', [loanId, fundingId]);
    if ((await ctx.stub.getState(key)).length > 0) throw new Error(`Funding ${fundingId} already exists`);
    const funding = { docType: 'loanFunding', loanId, fundingId, amount, fundingHash, fundedAt };
    loan.totalFundedAmount = (BigInt(loan.totalFundedAmount) + BigInt(amount)).toString();
    loan.updatedAt = fundedAt;
    await ctx.stub.putState(key, Buffer.from(JSON.stringify(funding)));
    await ctx.stub.putState(this.loanKey(loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanFundingRecorded', loanId, fundedAt);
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
    const value = { docType: 'loanDisbursement', loanId, disbursementId, disbursementHash, disbursedAt };
    loan.updatedAt = disbursedAt;
    await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
    await ctx.stub.putState(this.loanKey(loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanDisbursed', loanId, disbursedAt);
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
    const value = { docType: 'loanRepayment', loanId, repaymentId, repaymentHash, repaidAt };
    loan.updatedAt = repaidAt;
    await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
    await ctx.stub.putState(this.loanKey(loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanRepaymentRecorded', loanId, repaidAt);
    return JSON.stringify(value);
  }

  async SettleLoan(ctx, loanId, settlementHash, settledAt) {
    const loan = await this.getLoan(ctx, loanId);
    if (loan.status !== 'REPAYING') throw new Error('Only REPAYING loans can be settled');
    settlementHash = requireHash('settlementHash', settlementHash);
    settledAt = requireTimestamp('settledAt', settledAt);
    loan.status = 'SETTLED';
    loan.settlementHash = settlementHash;
    loan.updatedAt = settledAt;
    await ctx.stub.putState(this.loanKey(loanId), Buffer.from(JSON.stringify(loan)));
    await this.emit(ctx, 'LoanSettled', loanId, settledAt);
    return JSON.stringify(loan);
  }

  async GetLoanHistory(ctx, loanId) {
    loanId = requireValue('loanId', loanId);
    const iterator = await ctx.stub.getHistoryForKey(this.loanKey(loanId));
    const history = [];
    for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
      const entry = item.value;
      history.push({ txId: entry.txId, timestamp: entry.timestamp ? { seconds: String(entry.timestamp.seconds), nanos: entry.timestamp.nanos } : null, isDelete: entry.isDelete, value: entry.isDelete ? null : decode(entry.value) });
    }
    await iterator.close();
    return JSON.stringify(history);
  }

  async VerifyLoanHash(ctx, loanId, expectedDocumentHash) {
    const loan = await this.getLoan(ctx, loanId);
    return JSON.stringify({ loanId: loan.loanId, matches: loan.documentHash === requireHash('expectedDocumentHash', expectedDocumentHash) });
  }

  async GetAllLoans(ctx) {
    const iterator = await ctx.stub.getStateByRange(LOAN_PREFIX, 'LOAN;');
    const loans = [];
    for (let item = await iterator.next(); !item.done; item = await iterator.next()) {
      const value = decode(item.value.value);
      if (value.docType === 'loan') loans.push(value);
    }
    await iterator.close();
    return JSON.stringify(loans);
  }

  async getLoan(ctx, loanId) {
    return decode(Buffer.from(await this.ReadLoan(ctx, loanId)));
  }

  async emit(ctx, eventType, loanId, timestamp) {
    ctx.stub.setEvent(eventType, Buffer.from(JSON.stringify({ loanId, eventType, txId: ctx.stub.getTxID(), timestamp })));
  }
}

module.exports = LoanContract;
