import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, formatDate, formatCents, loanStatusLabel } from '../src/lib/business-format.ts';

test('missing, invalid and zero financial amounts remain distinct', () => {
  for (const value of [null, undefined, '', NaN, Infinity, 'invalid', false, '  ', [], {}]) assert.equal(formatMoney(value), '—');
  assert.equal(formatMoney(0), '0 ₫');
  assert.equal(formatMoney(12000000), '12.000.000 ₫');
  assert.equal(formatCents(null), '—');
  assert.equal(formatCents('1200000000'), '12.000.000 ₫');
});
test('date-only obligations retain their day and timestamps use Vietnam time', () => {
  assert.equal(formatDate('2026-10-07'), '7/10/26');
  assert.equal(formatDate('2026-10-07T20:00:00Z'), '03:00 8/10/26');
  assert.equal(formatDate('invalid'), '—');
});
test('expired funding is cancellation metadata, not an invented status', () => {
  assert.equal(loanStatusLabel('CANCELLED', 'FUNDING_EXPIRED'), 'Hết hạn gọi vốn');
  assert.equal(loanStatusLabel('ACTIVE'), 'Đang trả nợ');
  assert.equal(loanStatusLabel('STOPPED', 'FUNDING_EXPIRED'), 'Hết hạn gọi vốn');
  assert.equal(loanStatusLabel('STOPPED', 'SIGNING_EXPIRED'), 'Hết hạn ký hợp đồng');
  assert.equal(loanStatusLabel('STOPPED', 'SIGNING_DECLINED'), 'Từ chối ký hợp đồng');
  assert.equal(loanStatusLabel('FUNDED'), 'Đã đủ vốn / Chờ giải ngân');
});
