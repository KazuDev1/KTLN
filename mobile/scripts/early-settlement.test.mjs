import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earlySettlementDisplayRows, isPayoffQuoteExpired } from '../src/features/finance/utils/early-settlement-display.ts';
import { formatVnd, formatSignedVnd, formatLocaleDate, formatLocaleDateTime } from '../src/features/finance/utils/formatters.ts';

const quote = { outstandingPrincipal: 100000000, dueUnpaidInterest: 0, accruedNotDueInterest: 32877,
  overdueInterest: 0, accruedInterest: 32877, earlySettlementFee: 5000000, earlySettlementRate: .05, lateFees: 0, otherFees: 0 };
test('displays both interest states, backend fee and Vietnamese rate', () => {
  const rows = earlySettlementDisplayRows(quote);
  assert.equal(rows.find((row) => row.label === 'Lãi đến hạn chưa thanh toán').amount, 0);
  assert.equal(rows.find((row) => row.label === 'Lãi phát sinh chưa đến hạn').amount, 32877);
  assert.equal(rows.find((row) => row.label === 'Phí trả nợ trước hạn (5%)').amount, 5000000);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 105032877);
});
test('never recalculates backend fee from principal and rate', () => {
  assert.equal(earlySettlementDisplayRows({ ...quote, earlySettlementFee: 17 })[3].amount, 17);
});
test('displays every new backend policy rate, including zero at maturity', () => {
  for (const percent of [5, 3, 2, 1, 0]) {
    const rows = earlySettlementDisplayRows({ ...quote, earlySettlementRate: percent / 100, earlySettlementFee: percent * 1000000 });
    assert.equal(rows.find(row => row.label === `Phí trả nợ trước hạn (${percent}%)`).amount, percent * 1000000);
  }
});
test('keeps unclassified overdue charges separate from the Early Settlement Fee', () => {
  const rows = earlySettlementDisplayRows({ ...quote, dueUnpaidInterest: 120000, accruedNotDueInterest: 25817, lateFees: 1362 });
  assert.equal(rows[1].amount + rows[2].amount, 145817);
  assert.equal(rows.find((row) => row.label === 'Khoản quá hạn chưa phân loại').amount, 1362);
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
  assert.equal(formatVnd(105032877, 'vi').replace(/\s/g, ''), '105.032.877₫');
});

test('date formatters preserve missing and invalid value placeholders', () => {
  for (const value of [null, undefined, '', 'invalid', new Date(NaN)]) {
    for (const locale of ['vi', 'en']) {
      assert.equal(formatLocaleDate(value, locale), '—');
      assert.equal(formatLocaleDateTime(value, locale), '—');
    }
  }
});

test('localized dates and times preserve Intl options and local timezone', () => {
  const date = new Date('2026-10-23T01:02:03Z');
  for (const [locale, language] of [['vi', 'vi-VN'], ['en', 'en-US']]) {
    const options = { day: '2-digit', hour: '2-digit', minute: '2-digit', month: '2-digit', year: 'numeric' };
    const expected = new Intl.DateTimeFormat(language, options).format(date);
    assert.equal(formatLocaleDateTime(date, locale), expected);
    assert.equal(formatLocaleDateTime(date.toISOString(), locale), expected);
    assert.equal(formatLocaleDate(date, locale, options), expected);
  }
});

test('display formatting retains existing rounding and signs', () => {
  assert.equal(formatVnd(-1234.5, 'vi'), '1.234\u00a0₫');
  assert.equal(formatSignedVnd(-1234.5, 'en'), '-1,234\u00a0₫');
  assert.equal(formatSignedVnd(0), '+0\u00a0₫');
});
