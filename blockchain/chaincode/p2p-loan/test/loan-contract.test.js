'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const LoanContract = require('../lib/loan-contract');

const hash = 'a'.repeat(64);
class Stub {
  constructor() { this.state = new Map(); this.history = new Map(); this.events = []; this.tx = 0; }
  getTxID() { return `TX-${++this.tx}`; }
  async getState(key) { return this.state.get(key) || Buffer.alloc(0); }
  async putState(key, value) { this.state.set(key, Buffer.from(value)); const items = this.history.get(key) || []; items.push({ txId: `H-${items.length + 1}`, timestamp: { seconds: 1, nanos: 0 }, isDelete: false, value: Buffer.from(value) }); this.history.set(key, items); }
  setEvent(name, value) { this.events.push({ name, value }); }
  createCompositeKey(type, attrs) { return `${type}:${attrs.join(':')}`; }
  async getHistoryForKey(key) { const values = [...(this.history.get(key) || [])]; let index = 0; return { next: async () => index < values.length ? { done: false, value: values[index++] } : { done: true }, close: async () => {} }; }
  async getStateByRange() { const values = [...this.state.entries()].map(([key, value]) => ({ key, value })); let index = 0; return { next: async () => index < values.length ? { done: false, value: values[index++] } : { done: true }, close: async () => {} }; }
}
function ctx() { return { stub: new Stub() }; }
async function create(contract, context, id = 'LOAN-2026-000001') { return contract.CreateLoan(context, id, 'BORROWER-HASH-001', '50000000', 'VND', '12', '12.5', 'PERSONAL_FINANCE', 'B', '720', hash, '2026-07-26T08:00:00.000Z'); }

test('CreateLoan, ReadLoan and VerifyLoanHash succeed', async () => { const c = new LoanContract(); const x = ctx(); await create(c, x); assert.equal(JSON.parse(await c.ReadLoan(x, 'LOAN-2026-000001')).status, 'CREATED'); assert.equal(JSON.parse(await c.VerifyLoanHash(x, 'LOAN-2026-000001', hash)).matches, true); assert.equal(JSON.parse(await c.VerifyLoanHash(x, 'LOAN-2026-000001', 'b'.repeat(64))).matches, false); });
test('CreateLoan rejects duplicates, invalid amount and invalid hash', async () => { const c = new LoanContract(); const x = ctx(); await create(c, x); await assert.rejects(create(c, x), /already exists/); await assert.rejects(c.CreateLoan(x, 'L2', 'B', '-1', 'VND', '12', '12.5', 'P', 'A', '1', hash, '2026-07-26T08:00:00.000Z'), /positive integer/); await assert.rejects(c.CreateLoan(x, 'L3', 'B', '1', 'VND', '12', '12.5', 'P', 'A', '1', 'bad', '2026-07-26T08:00:00.000Z'), /SHA-256/); });
test('state transitions and history are enforced', async () => { const c = new LoanContract(); const x = ctx(); await create(c, x); await assert.rejects(c.UpdateLoanStatus(x, 'LOAN-2026-000001', 'SETTLED', hash, '2026-07-26T09:00:00.000Z'), /Invalid/); await c.UpdateLoanStatus(x, 'LOAN-2026-000001', 'APPROVED', hash, '2026-07-26T09:00:00.000Z'); const history = JSON.parse(await c.GetLoanHistory(x, 'LOAN-2026-000001')); assert.equal(history.length, 2); assert.equal(history[1].value.status, 'APPROVED'); });
