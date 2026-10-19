import { test } from 'node:test';
import assert from 'node:assert/strict';
import { percentageToFraction, fractionToPercentage } from '../src/features/settings/sections/early-settlement-form.ts';

test('3% editor value is stored as 0.03', () => assert.equal(percentageToFraction(3), .03));
test('stored rate displays as a percentage once', () => assert.equal(fractionToPercentage(.03), 3));
test('tier boundaries normalize to 0..1', () => {
  assert.equal(percentageToFraction(75), .75);
  assert.equal(percentageToFraction(50), .5);
  assert.equal(percentageToFraction(25), .25);
});
test('supports fractional percent and empty zero input', () => {
  assert.equal(percentageToFraction(1.5), .015);
  assert.equal(percentageToFraction(null), 0);
});
test('normalizes admin inputs 0, 1, 2.5, 3 and 5 percent exactly once', () => {
  for (const percent of [0, 1, 2.5, 3, 5]) {
    const storedFraction = percentageToFraction(percent);
    assert.equal(storedFraction, percent / 100);
    assert.equal(fractionToPercentage(storedFraction), percent);
  }
});
