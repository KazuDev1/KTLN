const fs = require('node:fs');
const assert = require('node:assert/strict');
require('dotenv').config({ quiet: true });
const state = require('./.overdue-scenario-state.json');
const base = process.env.OVERDUE_TEST_API_BASE || 'http://127.0.0.1:3000/api/v1';
async function request(path, token, body) {
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
  assert(response.ok, path + ' HTTP ' + response.status);
  const json = await response.json(); return json.data ?? json;
}
(async () => {
  const login = await request('/auth/login', null, { phoneNumber: '0900000001', password: process.env.SEED_BORROWER_PASSWORD || 'TestClient123@' });
  const rows = [];
  for (const entry of state.loans) {
    const detail = await request('/borrower/loans/' + entry.loanId, login.accessToken);
    const submitted = detail.journey.submittedAt;
    const disbursed = detail.journey.disbursedAt;
    assert(Date.parse(submitted) < Date.parse(disbursed), entry.scenarioCode + ' invalid submission');
    assert(Date.parse(submitted) <= Date.parse(detail.approvedAt), entry.scenarioCode + ' invalid approval');
    assert(Date.parse(detail.approvedAt) <= Date.parse(disbursed), entry.scenarioCode + ' approval after disbursement');
    assert(Date.parse(disbursed) < Date.parse(detail.maturityDate), entry.scenarioCode + ' invalid maturity');
    assert.equal(detail.repaymentHistory.length, 12, entry.scenarioCode + ' missing history');
    rows.push({ code: entry.scenarioCode, status: detail.status, repaymentStatus: detail.repaymentStatus, submitted, approved: detail.approvedAt, disbursed,
      maturity: detail.maturityDate, completion: detail.completion, history: detail.repaymentHistory });
  }
  const one = rows.find(r => r.code === 'OVD-TC-01');
  assert.equal(one.completion.type, 'SCHEDULE_COMPLETED');
  assert.equal(one.completion.paidInstallments, 12);
  assert(one.history.every(p => p.paid && p.daysLate === 0 && p.actualPaidAt && p.overduePrincipalInterest === 0 && p.lateInterestOnUnpaidInterest === 0));
  const two = rows.find(r => r.code === 'OVD-TC-02').history[2];
  assert.equal(two.daysLate, 10); assert(two.actualPaidAt > two.dueDate);
  const four = rows.find(r => r.code === 'OVD-TC-04').history[2];
  assert(four.principalPaid < four.principalDue); assert.equal(four.status, 'PARTIAL');
  const three = rows.find(r => r.code === 'OVD-TC-03');
  assert(three.history[2].principalPaid < three.history[2].principalDue);
  assert(three.history[3].principalPaid < three.history[3].principalDue);
  const eight = rows.find(r => r.code === 'OVD-TC-08');
  assert.equal(eight.repaymentStatus, 'DEFAULTED'); assert.equal(eight.history.length, 12);
  const allocations = [];
  for (const code of ['OVD-TC-13', 'OVD-TC-14']) {
    const entry = state.loans.find(r => r.scenarioCode === code);
    const response = await fetch(process.env.FINERACT_BASE_URL + '/loans/' + entry.fineractLoanId + '?associations=all', {
      headers: { Authorization: 'Basic ' + Buffer.from(process.env.FINERACT_USERNAME + ':' + process.env.FINERACT_PASSWORD).toString('base64'),
        'Fineract-Platform-TenantId': process.env.FINERACT_TENANT_ID || 'default' }, signal: AbortSignal.timeout(30000) });
    assert(response.ok); const core = await response.json();
    const txs = core.transactions.filter(t => t.type?.repayment && !t.manuallyReversed);
    const history = rows.find(r => r.code === code).history;
    for (const [field, portion] of [['principalPaid', 'principalPortion'], ['interestPaid', 'interestPortion']])
      assert.equal(history.reduce((sum, r) => sum + r[field], 0), txs.reduce((sum, t) => sum + (t[portion] || 0), 0), code + ' allocation mismatch');
    allocations.push({ code, result: 'PASS', transactions: txs.map(t => ({ id: t.id, date: t.date, amount: t.amount, principal: t.principalPortion || 0, interest: t.interestPortion || 0, charges: t.penaltyChargesPortion || 0 })) });
  }
  const result = { allocations, verifiedAt: new Date().toISOString(), assertions: 'PASS', rows };
  fs.writeFileSync('../loan-history-api-verification.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ assertions: 'PASS', count: rows.length, TC01: one, regressions: rows.filter(r => ['OVD-TC-02', 'OVD-TC-03', 'OVD-TC-04', 'OVD-TC-08', 'OVD-TC-13', 'OVD-TC-14'].includes(r.code)).map(r => ({ code: r.code, installments: r.history.length, third: r.history[2], fourth: r.history[3] })) }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
