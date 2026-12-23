'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const LoanContract = require('../lib/loan-contract');
const { canonicalSerialize, sha256Canonical } = require('../lib/utils/fabric');

const hash = 'a'.repeat(64);

class Stub {
  constructor(timestamp = '2026-01-01T00:00:00.000Z') {
    this.state = new Map();
    this.history = new Map();
    this.events = [];
    this.tx = 0;
    this.timestamp = timestamp;
  }
  getTxID() { return `TX-${++this.tx}`; }
  getTxTimestamp() {
    const milliseconds = Date.parse(this.timestamp);
    return { nanos: (milliseconds % 1000) * 1_000_000, seconds: BigInt(Math.floor(milliseconds / 1000)) };
  }
  async getState(key) { return this.state.get(key) || Buffer.alloc(0); }
  async putState(key, value) {
    this.state.set(key, Buffer.from(value));
    const items = this.history.get(key) || [];
    items.push({ txId: `H-${items.length + 1}`, timestamp: this.getTxTimestamp(), isDelete: false, value: Buffer.from(value) });
    this.history.set(key, items);
  }
  setEvent(name, value) { this.events.push({ name, value }); }
  createCompositeKey(type, attrs) { return `${type}:${attrs.join(':')}`; }
  async getHistoryForKey(key) {
    const values = [...(this.history.get(key) || [])]; let index = 0;
    return { next: async () => index < values.length ? { done: false, value: values[index++] } : { done: true }, close: async () => {} };
  }
  async getStateByRange(start, end) {
    const values = [...this.state.entries()]
      .filter(([key]) => key >= start && key < end)
      .map(([key, value]) => ({ key, value }));
    let index = 0;
    return { next: async () => index < values.length ? { done: false, value: values[index++] } : { done: true }, close: async () => {} };
  }
  async getStateByPartialCompositeKey(type, attrs) {
    const prefix = `${type}:${attrs.join(':')}:`;
    const values = [...this.state.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ key, value }));
    let index = 0;
    return { next: async () => index < values.length ? { done: false, value: values[index++] } : { done: true }, close: async () => {} };
  }
  async getStateByPartialCompositeKeyWithPagination(type, attrs, pageSize = 25, bookmark = '') {
    const prefix = `${type}:${attrs.join(':')}:`;
    const all = [...this.state.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ key, value }));
    const start = bookmark ? all.findIndex((item) => item.key >= bookmark) : 0;
    const resolvedStart = start === -1 ? all.length : start;
    const page = all.slice(resolvedStart, resolvedStart + pageSize);
    const nextItem = all[resolvedStart + pageSize];
    let index = 0;
    return {
      iterator: { next: async () => index < page.length ? { done: false, value: page[index++] } : { done: true }, close: async () => {} },
      metadata: {
        fetchedRecordsCount: page.length,
        bookmark: nextItem ? nextItem.key : '',
      },
    };
  }
}

function ctx(mspId = 'PlatformOrgMSP', timestamp) {
  return {
    clientIdentity: { getID: () => `x509::/CN=${mspId}`, getMSPID: () => mspId },
    stub: new Stub(timestamp),
  };
}

async function createLegacy(contract, context, id = 'LOAN-2026-000001') {
  return contract.CreateLoan(context, id, 'BORROWER-HASH-001', '50000000', 'VND', '12', '12.5', 'PERSONAL_FINANCE', 'B', '720', hash, '2026-07-26T08:00:00.000Z');
}

async function setupGovernance(contract, auditor) {
  await contract.PutRuleConfig(auditor, '100000000', '1', '30', '5', '10000000', 'APPROVED');
  await contract.RegisterBorrower(auditor, 'BORROWER-HASH-001', 'APPROVED', '720', 'false', 'false');
  await contract.RegisterBorrower(auditor, 'BORROWER-HASH-002', 'APPROVED', '680', 'false', 'false');
}

async function createV2(contract, platform, id = 'LOAN-V2-001') {
  return contract.CreateLoanV2(platform, id, 'BORROWER-HASH-001', 'LENDER-HASH-001', '50000000', 'VND', '12', '12.5', 'PERSONAL_FINANCE', 'B', '720', hash, '2026-02-01T00:00:00.000Z');
}

test('legacy CreateLoan, ReadLoan and VerifyLoanHash remain compatible', async () => {
  const contract = new LoanContract(); const context = ctx();
  await createLegacy(contract, context);
  assert.equal(JSON.parse(await contract.ReadLoan(context, 'LOAN-2026-000001')).status, 'CREATED');
  assert.equal(JSON.parse(await contract.VerifyLoanHash(context, 'LOAN-2026-000001', hash)).matches, true);
  assert.equal(JSON.parse(await contract.VerifyLoanHash(context, 'LOAN-2026-000001', 'b'.repeat(64))).matches, false);
});

test('Platform-only write transactions reject Auditor identities before touching ledger state', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP');
  const before = auditor.stub.state.size;

  await assert.rejects(createLegacy(contract, auditor, 'AUDITOR-LEGACY'), /PLATFORM_PERMISSION_REQUIRED/);
  await assert.rejects(
    contract.RecordLoanApplicationSubmitted(auditor, 'AUDITOR-SUBMISSION', hash, '1', 'VND', '1', hash, '2026-01-01T00:00:00.000Z'),
    /PLATFORM_PERMISSION_REQUIRED/,
  );
  await assert.rejects(
    contract.CreateLoanV2(auditor, 'AUDITOR-V2', 'BORROWER', 'LENDER', '1', 'VND', '1', '1', 'P', 'A', '1', hash, '2026-02-01T00:00:00.000Z'),
    /PLATFORM_PERMISSION_REQUIRED/,
  );
  await assert.rejects(contract.Transfer(auditor, 'AUDITOR-TRANSFER', 'A', 'B', '1', hash), /PLATFORM_PERMISSION_REQUIRED/);
  await assert.rejects(contract.RepayLoan(auditor, 'AUDITOR-REPAYMENT', 'MISSING-LOAN', 'A', '1', hash), /PLATFORM_PERMISSION_REQUIRED/);

  assert.equal(auditor.stub.state.size, before);
  assert.equal(auditor.stub.events.length, 0);
});

test('Auditor-only writes continue to reject Platform identities before touching ledger state', async () => {
  const contract = new LoanContract();
  const platform = ctx('PlatformOrgMSP');
  const before = platform.stub.state.size;

  await assert.rejects(contract.PutRuleConfig(platform, '1', '1', '2', '1', '1', 'APPROVED'), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.RegisterBorrower(platform, 'BORROWER', 'APPROVED', '1', 'false', 'false'), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.ApproveLoan(platform, 'MISSING', hash), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.RejectLoan(platform, 'MISSING', hash), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.AuditTransaction(platform, 'AUDIT', 'LOAN', 'MISSING', 'REVIEW', hash), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.PutPenaltyPolicy(platform, 'POLICY', 'LateFeePenalty', '1', '1', '0', 'false', 'false', 'false', 'false'), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.DisablePenaltyPolicy(platform, 'POLICY'), /AUDITOR_PERMISSION_REQUIRED/);
  await assert.rejects(contract.ApplyPenalty(platform, 'PENALTY', 'MISSING', 'POLICY', 'TEST'), /AUDITOR_PERMISSION_REQUIRED/);

  assert.equal(platform.stub.state.size, before);
  assert.equal(platform.stub.events.length, 0);
});

test('shared legacy lifecycle writes remain available to both consortium MSPs only', async () => {
  const contract = new LoanContract();
  const platform = ctx('PlatformOrgMSP');
  const auditor = ctx('AuditorOrgMSP');
  const outsider = ctx('OrdererMSP');
  auditor.stub = platform.stub;
  outsider.stub = platform.stub;
  const loanId = 'SHARED-LIFECYCLE-LOAN';

  await createLegacy(contract, platform, loanId);
  await contract.UpdateLoanStatus(auditor, loanId, 'APPROVED', hash, '2026-01-02T00:00:00.000Z');
  await contract.UpdateLoanStatus(platform, loanId, 'FUNDING', hash, '2026-01-03T00:00:00.000Z');
  await contract.RecordFunding(auditor, loanId, 'FUNDING-1', '1', hash, '2026-01-04T00:00:00.000Z');
  await contract.UpdateLoanStatus(platform, loanId, 'FUNDED', hash, '2026-01-05T00:00:00.000Z');
  await contract.UpdateLoanStatus(auditor, loanId, 'DISBURSED', hash, '2026-01-06T00:00:00.000Z');
  await contract.RecordDisbursement(platform, loanId, 'DISBURSEMENT-1', hash, '2026-01-07T00:00:00.000Z');
  await contract.UpdateLoanStatus(auditor, loanId, 'REPAYING', hash, '2026-01-08T00:00:00.000Z');
  await contract.RecordRepayment(platform, loanId, 'LEGACY-REPAYMENT-1', hash, '2026-01-09T00:00:00.000Z');
  await contract.SettleLoan(auditor, loanId, hash, '2026-01-10T00:00:00.000Z');

  const beforeOutsider = platform.stub.state.size;
  await assert.rejects(
    contract.UpdateLoanStatus(outsider, loanId, 'DEFAULTED', hash, '2026-01-11T00:00:00.000Z'),
    /CONSORTIUM_PERMISSION_REQUIRED/,
  );
  await assert.rejects(contract.RecordFunding(outsider, loanId, 'OUTSIDER-FUNDING', '1', hash, '2026-01-11T00:00:00.000Z'), /CONSORTIUM_PERMISSION_REQUIRED/);
  await assert.rejects(contract.RecordDisbursement(outsider, loanId, 'OUTSIDER-DISBURSEMENT', hash, '2026-01-11T00:00:00.000Z'), /CONSORTIUM_PERMISSION_REQUIRED/);
  await assert.rejects(contract.RecordRepayment(outsider, loanId, 'OUTSIDER-REPAYMENT', hash, '2026-01-11T00:00:00.000Z'), /CONSORTIUM_PERMISSION_REQUIRED/);
  await assert.rejects(contract.SettleLoan(outsider, loanId, hash, '2026-01-11T00:00:00.000Z'), /CONSORTIUM_PERMISSION_REQUIRED/);
  assert.equal(platform.stub.state.size, beforeOutsider);
  assert.equal(JSON.parse(await contract.ReadLoan(outsider, loanId)).status, 'SETTLED');
});

test('submission evidence is deterministic and idempotent without storing PII', async () => {
  const contract = new LoanContract();
  const context = ctx();
  const first = JSON.parse(await contract.RecordLoanApplicationSubmitted(
    context,
    'mongo-loan-uuid',
    hash,
    '50000000',
    'VND',
    '12',
    hash,
    '2026-01-01T00:00:00.000Z',
  ));
  const replay = JSON.parse(await contract.RecordLoanApplicationSubmitted(
    context,
    'mongo-loan-uuid',
    hash,
    '50000000',
    'VND',
    '12',
    hash,
    '2026-01-01T00:00:00.000Z',
  ));
  assert.equal(first.eventType, 'LOAN_APPLICATION_SUBMITTED');
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.txId, first.txId);
  const queried = JSON.parse(await contract.GetLoanApplicationSubmitted(
    context,
    'mongo-loan-uuid',
  ));
  assert.deepEqual(queried, first);
  assert.equal(Object.hasOwn(first, 'phone'), false);
  assert.equal(Object.hasOwn(first, 'fullName'), false);
  assert.equal(Object.hasOwn(first, 'citizenId'), false);
  await assert.rejects(
    contract.RecordLoanApplicationSubmitted(context, 'mongo-loan-uuid', hash, '50000000', 'VND', '12', 'b'.repeat(64), '2026-01-01T00:00:00.000Z'),
    /different evidence/,
  );
});

test('workflow timeline records loan evidence by actor and subject without PII', async () => {
  const contract = new LoanContract();
  const context = ctx();
  const details = {
    amount: '50000000', currency: 'VND', termMonths: '12',
    annualInterestRate: '12.5', applicationHash: hash,
  };
  const detailsJson = JSON.stringify(details);
  const detailsHash = require('crypto').createHash('sha256').update(detailsJson).digest('hex');
  const actorRef = 'b'.repeat(64);
  const subjectRef = 'c'.repeat(64);
  const args = [
    'd'.repeat(64), 'LOAN', 'loan-public-id', 'LOAN_APPLICATION_SUBMITTED',
    'BORROWER', actorRef, detailsHash, detailsJson,
    '2026-01-01T00:00:00.000Z', subjectRef,
  ];

  const first = JSON.parse(await contract.RecordWorkflowEvent(context, ...args));
  const replay = JSON.parse(await contract.RecordWorkflowEvent(context, ...args));
  assert.equal(first.eventType, 'LOAN_APPLICATION_SUBMITTED');
  assert.equal(replay.idempotentReplay, true);
  assert.equal(first.subjectRef, subjectRef);
  assert.deepEqual(JSON.parse(await contract.GetWorkflowEventsByActor(context, actorRef)), [first]);
  assert.deepEqual(JSON.parse(await contract.GetWorkflowEventsBySubject(context, subjectRef)), [first]);
  assert.equal(JSON.stringify(first).includes('borrower@example.com'), false);

  const invalidDetails = JSON.stringify({ ...details, fullName: 'Private Name' });
  const invalidHash = require('crypto').createHash('sha256').update(invalidDetails).digest('hex');
  await assert.rejects(
    contract.RecordWorkflowEvent(context, ...args.slice(0, 6), invalidHash, invalidDetails, ...args.slice(8)),
    /unsupported field/,
  );
});

test('investment evidence accepts custody authorization separately from legacy signatures', async () => {
  const contract = new LoanContract();
  const context = ctx();
  const record = (method) => {
    const details = {
      amount: '25000000', currency: 'VND', ownershipBps: '5000',
      investmentId: 'investment-1', loanId: 'loan-1', ...method,
    };
    return contract.RecordWorkflowEvent(
      context, sha256Canonical(method), 'LOAN', details.loanId, 'INVESTMENT_COMMITTED',
      'INVESTOR', 'b'.repeat(64), sha256Canonical(details), JSON.stringify(details),
      '2026-01-01T00:00:00.000Z', 'c'.repeat(64),
    );
  };
  for (const authorizationMethod of ['SMART_OTP', 'AUTO_INVEST_MANDATE']) {
    const created = JSON.parse(await record({ authorizationMethod }));
    assert.equal(created.details.authorizationMethod, authorizationMethod);
    assert.equal(Object.hasOwn(created.details, 'signatureMethod'), false);
    assert.equal(JSON.parse(await record({ authorizationMethod })).idempotentReplay, true);
  }
  assert.equal(JSON.parse(await record({ signatureMethod: 'HANDWRITTEN' })).details.signatureMethod, 'HANDWRITTEN');
  const legacyAuto = { authorizationMethod: 'AUTO_INVEST_MANDATE', contractHash: hash };
  assert.equal(JSON.parse(await record(legacyAuto)).details.contractHash, hash);
  await assert.rejects(record({ ...legacyAuto, mandateId: 'private' }), /unsupported field/);
  await assert.rejects(record({}), /funding authorization/);
  await assert.rejects(record({ authorizationMethod: 'SMART_OTP', signatureMethod: 'SMART_CA' }), /funding authorization/);
  await assert.rejects(record({ authorizationMethod: 'SMART_CA' }), /authorizationMethod is not allowed/);
  await assert.rejects(record({ authorizationMethod: 'SMART_OTP', transactionPin: '000000' }), /unsupported field/);
});

test('legacy API rejects duplicates, invalid amount and invalid hash', async () => {
  const contract = new LoanContract(); const context = ctx();
  await createLegacy(contract, context);
  await assert.rejects(createLegacy(contract, context), /already exists/);
  await assert.rejects(contract.CreateLoan(context, 'L2', 'B', '-1', 'VND', '12', '12.5', 'P', 'A', '1', hash, '2026-07-26T08:00:00.000Z'), /positive integer/);
  await assert.rejects(contract.CreateLoan(context, 'L3', 'B', '1', 'VND', '12', '12.5', 'P', 'A', '1', 'bad', '2026-07-26T08:00:00.000Z'), /SHA-256/);
});

test('legacy state transitions and history are enforced', async () => {
  const contract = new LoanContract(); const context = ctx();
  await createLegacy(contract, context);
  await assert.rejects(contract.UpdateLoanStatus(context, 'LOAN-2026-000001', 'SETTLED', hash, '2026-07-26T09:00:00.000Z'), /Invalid/);
  await contract.UpdateLoanStatus(context, 'LOAN-2026-000001', 'APPROVED', hash, '2026-07-26T09:00:00.000Z');
  const history = JSON.parse(await contract.GetLoanHistory(context, 'LOAN-2026-000001'));
  assert.equal(history.length, 2);
  assert.equal(history[1].value.status, 'APPROVED');
});

test('Rule Engine accepts a fully compliant V2 loan before it is committed', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP');
  const platform = ctx('PlatformOrgMSP');
  platform.stub = auditor.stub;
  await setupGovernance(contract, auditor);
  const loan = JSON.parse(await createV2(contract, platform));
  assert.equal(loan.status, 'PENDING');
  assert.equal(platform.stub.events.at(-1).name, 'RuleValidated');
});

test('Rule Engine rejects KYC, lender, amount, due-date and auditor violations without writing a loan', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP');
  const platform = ctx('PlatformOrgMSP'); platform.stub = auditor.stub;
  await setupGovernance(contract, auditor);
  await contract.RegisterBorrower(auditor, 'BORROWER-NO-KYC', 'PENDING', '700', 'false', 'false');
  await assert.rejects(contract.CreateLoanV2(platform, 'BAD-KYC', 'BORROWER-NO-KYC', 'LENDER', '1', 'VND', '1', '5', 'P', 'A', '1', hash, '2026-02-01T00:00:00.000Z'), /KYC/);
  await assert.rejects(contract.CreateLoanV2(platform, 'BAD-LENDER', 'BORROWER-HASH-001', 'BORROWER-HASH-001', '1', 'VND', '1', '5', 'P', 'A', '1', hash, '2026-02-01T00:00:00.000Z'), /LENDER/);
  await assert.rejects(contract.CreateLoanV2(platform, 'BAD-AMOUNT', 'BORROWER-HASH-001', 'LENDER', '100000001', 'VND', '1', '5', 'P', 'A', '1', hash, '2026-02-01T00:00:00.000Z'), /MAXIMUM/);
  await assert.rejects(contract.CreateLoanV2(platform, 'BAD-DUE', 'BORROWER-HASH-001', 'LENDER', '1', 'VND', '1', '5', 'P', 'A', '1', hash, '2025-02-01T00:00:00.000Z'), /DUE_DATE/);
  const loan = JSON.parse(await createV2(contract, platform, 'APPROVAL-ROLE'));
  await assert.rejects(contract.ApproveLoan(platform, loan.loanId, hash), /AUDITOR_PERMISSION_REQUIRED/);
});

test('Transfer and repayment rules reject invalid state then persist valid immutable records', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP'); const platform = ctx('PlatformOrgMSP'); platform.stub = auditor.stub;
  await setupGovernance(contract, auditor);
  await assert.rejects(contract.Transfer(platform, 'TRANSFER-1', 'BORROWER-HASH-001', 'BORROWER-HASH-001', '1', hash), /LENDER_MUST_DIFFER/);
  const transfer = JSON.parse(await contract.Transfer(platform, 'TRANSFER-2', 'BORROWER-HASH-001', 'BORROWER-HASH-002', '1', hash));
  assert.equal(transfer.amount, '1');
  const loan = JSON.parse(await createV2(contract, platform, 'REPAY-LOAN'));
  await contract.ApproveLoan(auditor, loan.loanId, hash);
  await contract.UpdateLoanStatus(platform, loan.loanId, 'FUNDING', hash, '2026-01-02T00:00:00.000Z');
  await contract.UpdateLoanStatus(platform, loan.loanId, 'FUNDED', hash, '2026-01-03T00:00:00.000Z');
  await contract.UpdateLoanStatus(platform, loan.loanId, 'DISBURSED', hash, '2026-01-04T00:00:00.000Z');
  const repayment = JSON.parse(await contract.RepayLoan(platform, 'REPAYMENT-1', loan.loanId, 'BORROWER-HASH-001', '50000000', hash));
  assert.equal(repayment.amount, '50000000');
  assert.equal(JSON.parse(await contract.ReadLoan(platform, loan.loanId)).status, 'SETTLED');
});

test('Penalty Engine records configurable late-payment penalties, applies borrower effects and preserves history', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP', '2026-01-01T00:00:00.000Z');
  const platform = ctx('PlatformOrgMSP'); platform.stub = auditor.stub;
  await setupGovernance(contract, auditor);
  const loan = JSON.parse(await createV2(contract, platform, 'PENALTY-LOAN'));
  await contract.PutPenaltyPolicy(auditor, 'LATE-FEE', 'LateFeePenalty', '1000', '100', '25', 'false', 'true', 'true', 'true');
  auditor.stub.timestamp = '2026-03-01T00:00:00.000Z';
  const calculation = JSON.parse(await contract.CalculatePenalty(auditor, loan.loanId, 'LATE-FEE'));
  assert.equal(calculation.penaltyAmount, '501000');
  const penalty = JSON.parse(await contract.ApplyPenalty(auditor, 'PENALTY-1', loan.loanId, 'LATE-FEE', 'PAYMENT_OVERDUE'));
  assert.equal(penalty.status, 'RECORDED');
  assert.equal(penalty.penaltyAmount, '501000');
  assert.deepEqual(JSON.parse(await contract.GetLoanPenalties(auditor, loan.loanId)).map((item) => item.penaltyId), ['PENALTY-1']);
  assert.equal(JSON.parse(await contract.GetBorrower(auditor, 'BORROWER-HASH-001')).borrowingFrozen, true);
  assert.equal(JSON.parse(await contract.ReadLoan(auditor, loan.loanId)).status, 'DEFAULTED');
  const history = JSON.parse(await contract.GetPenaltyHistory(auditor, 'PENALTY-1'));
  assert.equal(history.length, 1);
  assert.equal(history[0].value.txId.startsWith('TX-'), true);
  assert.equal(auditor.stub.events.at(-1).name, 'PenaltyApplied');
});

test('Penalty Engine supports multiple independently configured penalties and refuses penalties before late threshold', async () => {
  const contract = new LoanContract();
  const auditor = ctx('AuditorOrgMSP', '2026-01-10T00:00:00.000Z');
  const platform = ctx('PlatformOrgMSP'); platform.stub = auditor.stub;
  await setupGovernance(contract, auditor);
  const loan = JSON.parse(await createV2(contract, platform, 'MULTI-PENALTY-LOAN'));
  await contract.PutPenaltyPolicy(auditor, 'LATE', 'LateFeePenalty', '1', '0', '0', 'false', 'false', 'false', 'true');
  await assert.rejects(contract.ApplyPenalty(auditor, 'TOO-EARLY', loan.loanId, 'LATE', 'NOT_LATE'), /LOAN_NOT_LATE/);
  auditor.stub.timestamp = '2026-03-01T00:00:00.000Z';
  await contract.PutPenaltyPolicy(auditor, 'WARNING', 'WarningPenalty', '0', '0', '0', 'false', 'false', 'false', 'false');
  await contract.ApplyPenalty(auditor, 'PENALTY-A', loan.loanId, 'LATE', 'LATE');
  await contract.ApplyPenalty(auditor, 'PENALTY-B', loan.loanId, 'WARNING', 'WARNING');
  assert.equal(JSON.parse(await contract.GetPenalties(auditor)).filter((item) => item.loanId === loan.loanId).length, 2);
});

test('canonical JSON serialization handles unsorted keys, nested objects, arrays, empty objects, and Vietnamese UTF-8 identically across layers', async () => {
  const objA = {
    z: true,
    empty: {},
    arr: [3, { b: 'tiếng Việt có dấu đĐ ₫', a: null }, false],
    a: 100,
  };
  const objB = {
    a: 100,
    arr: [3, { a: null, b: 'tiếng Việt có dấu đĐ ₫' }, false],
    empty: {},
    z: true,
  };
  assert.equal(canonicalSerialize(objA), canonicalSerialize(objB));
  assert.equal(sha256Canonical(objA), sha256Canonical(objB));
  // Preserves array element order
  assert.notEqual(canonicalSerialize({ items: [1, 2] }), canonicalSerialize({ items: [2, 1] }));

  // RecordWorkflowEvent accepts unsorted JSON keys when hash matches canonical hash
  const contract = new LoanContract();
  const context = ctx();
  const sortedDetails = {
    amount: '50000000',
    annualInterestRate: '14.4',
    applicationHash: hash,
    currency: 'VND',
    termMonths: '12',
  };
  const canonicalHash = sha256Canonical(sortedDetails);
  const unsortedJson = JSON.stringify({
    termMonths: '12',
    currency: 'VND',
    applicationHash: hash,
    annualInterestRate: '14.4',
    amount: '50000000',
  });
  const recorded = JSON.parse(await contract.RecordWorkflowEvent(
    context,
    'e'.repeat(64),
    'LOAN',
    'loan-canonical-1',
    'LOAN_APPLICATION_SUBMITTED',
    'BORROWER',
    'a'.repeat(64),
    canonicalHash,
    unsortedJson,
    '2026-08-15T00:00:00.000Z',
    'a'.repeat(64),
  ));
  assert.equal(recorded.detailsHash, canonicalHash);

  // fabric-contract-api datamarshall counts Function.length (stops at default params)
  assert.equal(contract.RecordWorkflowEvent.length, 11);
  assert.equal(contract.GetWorkflowEventsPaginated.length, 5);
  assert.equal(contract.GetWorkflowEventsByActorPaginated.length, 4);
  assert.equal(contract.GetWorkflowEventsBySubjectPaginated.length, 4);

  // Tampered payload, invalid JSON, and mismatched hash must reject
  await assert.rejects(
    contract.RecordWorkflowEvent(context, 'f'.repeat(64), 'LOAN', 'loan-canonical-1', 'LOAN_STATUS_CHANGED', 'ADMIN', 'a'.repeat(64), canonicalHash, '{"toStatus":"APPROVED"}', '2026-08-15T00:00:00.000Z', 'b'.repeat(64)),
    /detailsHash does not match/,
  );
  await assert.rejects(
    contract.RecordWorkflowEvent(context, 'f'.repeat(64), 'LOAN', 'loan-canonical-1', 'LOAN_STATUS_CHANGED', 'ADMIN', 'a'.repeat(64), canonicalHash, '{not-json', '2026-08-15T00:00:00.000Z', 'b'.repeat(64)),
    /valid JSON/,
  );
  await assert.rejects(
    contract.RecordWorkflowEvent(context, 'f'.repeat(64), 'LOAN', 'loan-canonical-1', 'LOAN_STATUS_CHANGED', 'ADMIN', 'a'.repeat(64), 'bad-hash', '{}', '2026-08-15T00:00:00.000Z', 'b'.repeat(64)),
    /64-character SHA-256/,
  );
});

test('workflow pagination pages cleanly without duplicates or omissions and rejects invalid params', async () => {
  const contract = new LoanContract();
  const context = ctx();
  const actorRef = '1'.repeat(64);
  const subjectRef = '2'.repeat(64);

  for (let i = 0; i < 65; i++) {
    const eventId = i.toString(16).padStart(64, '0');
    const details = { toStatus: 'FUNDING' };
    const detailsHash = sha256Canonical(details);
    await contract.RecordWorkflowEvent(
      context,
      eventId,
      'LOAN',
      'loan-paged-1',
      'LOAN_STATUS_CHANGED',
      'ADMIN',
      actorRef,
      detailsHash,
      JSON.stringify(details),
      `2026-09-01T00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z`,
      subjectRef,
    );
  }

  // Page through all 65 events using pageSize=25 across loan, actor, and subject queries
  const seenSubject = [];
  let bookmark = '';
  let guard = 0;
  do {
    const page = JSON.parse(await contract.GetWorkflowEventsBySubjectPaginated(context, subjectRef, '25', bookmark));
    assert.ok(page.items.length <= 25);
    seenSubject.push(...page.items.map((e) => e.eventId));
    bookmark = page.hasMore ? page.nextBookmark : '';
    guard += 1;
  } while (bookmark && guard < 10);

  assert.equal(seenSubject.length, 65);
  assert.equal(new Set(seenSubject).size, 65);

  const actorPage1 = JSON.parse(await contract.GetWorkflowEventsByActorPaginated(context, actorRef, '10', ''));
  assert.equal(actorPage1.items.length, 10);
  assert.equal(actorPage1.hasMore, true);

  const loanPage = JSON.parse(await contract.GetWorkflowEventsPaginated(context, 'LOAN', 'loan-paged-1', '100', ''));
  assert.equal(loanPage.items.length, 65);
  assert.equal(loanPage.hasMore, false);

  await assert.rejects(contract.GetWorkflowEventsBySubjectPaginated(context, subjectRef, '0', ''), /pageSize/);
  await assert.rejects(contract.GetWorkflowEventsBySubjectPaginated(context, subjectRef, '101', ''), /pageSize/);
  await assert.rejects(contract.GetWorkflowEventsBySubjectPaginated(context, subjectRef, '25', 'bad\u0001mark'), /bookmark/);
});

test('workflow paginated query benchmark across 100, 1000, and 10000 indexed events', async () => {
  const contract = new LoanContract();
  const context = ctx();
  const subjectRef = '9'.repeat(64);
  const actorRef = '8'.repeat(64);
  const recordedAt = '2026-10-01T00:00:00.000Z';

  // Seed state directly to isolate query & pagination cost at scale (100 -> 1,000 -> 10,000)
  for (const targetCount of [100, 1000, 10000]) {
    const current = [...context.stub.state.keys()].filter((k) => k.startsWith('WORKFLOW_EVENT_SUBJECT:')).length;
    for (let i = current; i < targetCount; i++) {
      const eventId = i.toString(16).padStart(64, '0');
      const aggregateId = `loan-bench-${Math.floor(i / 10)}`;
      const evKey = `WORKFLOW_EVENT:LOAN:${aggregateId}:${eventId}`;
      const idxKey = `WORKFLOW_EVENT_SUBJECT:${subjectRef}:${eventId}`;
      context.stub.state.set(evKey, Buffer.from(JSON.stringify({
        aggregateId,
        aggregateType: 'LOAN',
        actorRef,
        actorRole: 'SYSTEM',
        subjectRef,
        details: { toStatus: 'ACTIVE' },
        detailsHash: hash,
        docType: 'workflowEvent',
        eventId,
        eventType: 'LOAN_STATUS_CHANGED',
        occurredAt: recordedAt,
        recordedAt,
        txId: `TX-${i}`,
      })));
      context.stub.state.set(idxKey, Buffer.from(JSON.stringify({
        aggregateId,
        aggregateType: 'LOAN',
        eventId,
      })));
    }
    const startNs = process.hrtime.bigint();
    const page = JSON.parse(await contract.GetWorkflowEventsBySubjectPaginated(context, subjectRef, '25', ''));
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    assert.equal(page.items.length, 25);
    assert.equal(page.hasMore, true);
    console.log(`# BENCHMARK_PAGINATED_25_OF_${targetCount}=${elapsedMs.toFixed(3)}ms`);
  }
});
