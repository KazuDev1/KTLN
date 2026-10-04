import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earlySettlementDisplayRows, isPayoffQuoteExpired } from '../src/features/finance/utils/early-settlement-display.ts';
import { formatVnd } from '../src/features/finance/utils/formatters.ts';

const quote = { outstandingPrincipal: 100000000, dueUnpaidInterest: 0, accruedNotDueInterest: 32877,
  overdueInterest: 0, accruedInterest: 32877, earlySettlementFee: 3000000, earlySettlementRate: .03, lateFees: 0, otherFees: 0 };
test('displays both interest states, backend fee and Vietnamese rate', () => {
  const rows = earlySettlementDisplayRows(quote);
  assert.equal(rows.find((row) => row.label === 'Lãi đến hạn chưa thanh toán').amount, 0);
  assert.equal(rows.find((row) => row.label === 'Lãi phát sinh chưa đến hạn').amount, 32877);
  assert.equal(rows.find((row) => row.label === 'Phí tất toán sớm (3%)').amount, 3000000);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 103032877);
});
test('never recalculates backend fee from principal and rate', () => {
  assert.equal(earlySettlementDisplayRows({ ...quote, earlySettlementFee: 17 })[3].amount, 17);
});
test('separates overdue penalty and early compensation', () => {
  const rows = earlySettlementDisplayRows({ ...quote, dueUnpaidInterest: 120000, accruedNotDueInterest: 25817, lateFees: 1362 });
  assert.equal(rows[1].amount + rows[2].amount, 145817);
  assert.equal(rows.find((row) => row.label === 'Phí phạt').amount, 1362);
});
test('legacy quote uses original amounts and zero early fee', () => {
  assert.equal(earlySettlementDisplayRows({ ...quote, dueUnpaidInterest: undefined, accruedNotDueInterest: undefined,
    earlySettlementRate: undefined, earlySettlementFee: undefined })[3].amount, 0);
});
test('expiry is inclusive and invalid dates cannot be confirmed', () => {
  const expiry = '2026-01-02T00:02:00Z';
  assert.equal(isPayoffQuoteExpired(expiry, Date.parse(expiry) - 1), false);
  assert.equal(isPayoffQuoteExpired(expiry, Date.parse(expiry)), true);
  assert.equal(isPayoffQuoteExpired('invalid', 0), true);
});
test('VND formatter has no fractional currency amount', () => {
  assert.equal(formatVnd(103032877, 'vi').replace(/\s/g, ''), '103.032.877₫');
});
