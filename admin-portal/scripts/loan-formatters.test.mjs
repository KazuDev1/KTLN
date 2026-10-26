import test from 'node:test';
import assert from 'node:assert/strict';
import { formatProbability, formatProductName } from '../src/features/loans/loan-formatters.ts';

test('product labels preserve translations and fallback behavior', () => {
  assert.equal(formatProductName('P2P Consumer Loan', 1, () => 'Translated'), 'Translated');
  for (const translate of [undefined, (key) => key, () => '', () => { throw new Error('Missing translation'); }]) {
    assert.equal(formatProductName('P2P Consumer Loan', 1, translate), 'Vay tiêu dùng P2P');
    assert.equal(formatProductName('Custom Product', 1, translate), 'Custom Product');
  }
  assert.equal(formatProductName(null, 12), '#12');
  assert.equal(formatProductName('', '12'), '#12');
  assert.equal(formatProductName(undefined), '—');
  assert.equal(formatProductName(null, 0), '—');
});

test('probabilities preserve missing, zero and fractional display', () => {
  assert.equal(formatProbability(null), '—');
  assert.equal(formatProbability(0), '0.0%');
  assert.equal(formatProbability(0.12345), '12.3%');
  assert.equal(formatProbability(1), '100.0%');
});
