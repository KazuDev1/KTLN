import {
  assertValidInvestmentAmount,
  INVESTMENT_POLICY,
} from './investment.policy';

describe('InvestmentPolicy', () => {
  it('accepts the minimum amount and larger amounts in 100,000 VND increments', () => {
    expect(INVESTMENT_POLICY.inMultiplesOf).toBe(100_000);
    expect(() => assertValidInvestmentAmount(100_000)).not.toThrow();
    expect(() => assertValidInvestmentAmount(200_000)).not.toThrow();
  });

  it('rejects amounts that are not a multiple of 100,000 VND', () => {
    expect(() => assertValidInvestmentAmount(150_000)).toThrow(
      'multiple of 100000 VND',
    );
  });
});
