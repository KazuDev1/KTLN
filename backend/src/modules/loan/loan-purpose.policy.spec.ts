import { purposeCategoryForLoanProduct } from './loan-purpose.policy';

describe('loan product purpose policy', () => {
  it.each([
    ['P2PC', 'PERSONAL'],
    ['P2PS', 'PERSONAL'],
    ['P2PH', 'HOMEIMPROVEMENT'],
    ['P2PB', 'VENTURE'],
  ])('maps %s to the canonical model category %s', (shortName, expected) => {
    expect(purposeCategoryForLoanProduct(shortName)).toBe(expected);
  });

  it('does not silently classify an unsupported product as PERSONAL', () => {
    expect(purposeCategoryForLoanProduct('P2PA')).toBeNull();
    expect(purposeCategoryForLoanProduct('UNKNOWN')).toBeNull();
    expect(purposeCategoryForLoanProduct(undefined)).toBeNull();
  });
});
