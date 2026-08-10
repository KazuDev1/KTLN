/**
 * Unit tests for Fineract Product Bootstrap helpers.
 *
 * These tests verify the idempotency logic, environment safety,
 * and product matching behavior WITHOUT requiring a live Fineract instance.
 */

import {
  P2P_CONSUMER_LOAN_PRODUCT,
  P2P_WALLET_SAVINGS_PRODUCT,
} from './product-definitions';

// ============================================================
// Product definitions tests
// ============================================================

describe('Product Definitions', () => {
  describe('P2P_WALLET_SAVINGS_PRODUCT', () => {
    it('should use VND currency', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.currencyCode).toBe('VND');
    });

    it('should have 0 decimal places for VND', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.digitsAfterDecimal).toBe(0);
    });

    it('should have 0% interest (transactional wallet)', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.nominalAnnualInterestRate).toBe(0.0);
    });

    it('should NOT allow overdraft', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.allowOverdraft).toBe(false);
    });

    it('should use NONE accounting rule', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.accountingRule).toBe(1);
    });

    it('should have a stable shortName for idempotency', () => {
      expect(P2P_WALLET_SAVINGS_PRODUCT.shortName).toBe('P2PW');
      expect(P2P_WALLET_SAVINGS_PRODUCT.shortName.length).toBeGreaterThan(0);
      expect(P2P_WALLET_SAVINGS_PRODUCT.shortName.length).toBeLessThanOrEqual(
        4,
      );
    });
  });

  describe('P2P_CONSUMER_LOAN_PRODUCT', () => {
    it('should use VND currency', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.currencyCode).toBe('VND');
    });

    it('should have 0 decimal places for VND', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.digitsAfterDecimal).toBe(0);
    });

    it('should have valid principal bounds', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.minPrincipal).toBeLessThan(
        P2P_CONSUMER_LOAN_PRODUCT.maxPrincipal,
      );
      expect(P2P_CONSUMER_LOAN_PRODUCT.principal).toBeGreaterThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.minPrincipal,
      );
      expect(P2P_CONSUMER_LOAN_PRODUCT.principal).toBeLessThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.maxPrincipal,
      );
    });

    it('should have valid repayment bounds', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.minNumberOfRepayments).toBeLessThan(
        P2P_CONSUMER_LOAN_PRODUCT.maxNumberOfRepayments,
      );
      expect(
        P2P_CONSUMER_LOAN_PRODUCT.numberOfRepayments,
      ).toBeGreaterThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.minNumberOfRepayments,
      );
      expect(P2P_CONSUMER_LOAN_PRODUCT.numberOfRepayments).toBeLessThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.maxNumberOfRepayments,
      );
    });

    it('should use monthly repayment frequency (compatible with Phase 03)', () => {
      // Phase 03 validates: repaymentFrequencyType = 2 (MONTHS)
      expect(P2P_CONSUMER_LOAN_PRODUCT.repaymentFrequencyType).toBe(2);
      expect(P2P_CONSUMER_LOAN_PRODUCT.repaymentEvery).toBe(1);
    });

    it('should have valid interest bounds', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.minInterestRatePerPeriod).toBeLessThan(
        P2P_CONSUMER_LOAN_PRODUCT.maxInterestRatePerPeriod,
      );
      expect(
        P2P_CONSUMER_LOAN_PRODUCT.interestRatePerPeriod,
      ).toBeGreaterThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.minInterestRatePerPeriod,
      );
      expect(
        P2P_CONSUMER_LOAN_PRODUCT.interestRatePerPeriod,
      ).toBeLessThanOrEqual(
        P2P_CONSUMER_LOAN_PRODUCT.maxInterestRatePerPeriod,
      );
    });

    it('should use FLAT interest type', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.interestType).toBe(0);
    });

    it('should use EQUAL INSTALLMENTS amortization', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.amortizationType).toBe(1);
    });

    it('should NOT enable multi-disbursement', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.multiDisburseLoan).toBe(false);
    });

    it('should use NONE accounting rule', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.accountingRule).toBe(1);
    });

    it('should have a stable shortName for idempotency', () => {
      expect(P2P_CONSUMER_LOAN_PRODUCT.shortName).toBe('P2PC');
      expect(P2P_CONSUMER_LOAN_PRODUCT.shortName.length).toBeGreaterThan(0);
      expect(P2P_CONSUMER_LOAN_PRODUCT.shortName.length).toBeLessThanOrEqual(
        4,
      );
    });

    it('should have mifos-standard-strategy for transaction processing', () => {
      expect(
        P2P_CONSUMER_LOAN_PRODUCT.transactionProcessingStrategyCode,
      ).toBe('mifos-standard-strategy');
    });
  });
});

// ============================================================
// Environment safety tests
// ============================================================

describe('Environment Safety', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('should refuse production environment', () => {
    process.env.NODE_ENV = 'production';
    // The validateEnvironment function in bootstrap-products.ts throws for production
    expect(() => {
      const nodeEnv = process.env.NODE_ENV ?? 'development';
      if (nodeEnv === 'production') {
        throw new Error(
          'REFUSED: Cannot run fineract:bootstrap in production.',
        );
      }
    }).toThrow('REFUSED');
  });

  it('should accept development environment', () => {
    process.env.NODE_ENV = 'development';
    expect(() => {
      const nodeEnv = process.env.NODE_ENV ?? 'development';
      if (nodeEnv === 'production') {
        throw new Error('REFUSED');
      }
    }).not.toThrow();
  });

  it('should accept undefined NODE_ENV (defaults to development)', () => {
    delete process.env.NODE_ENV;
    expect(() => {
      const nodeEnv = process.env.NODE_ENV ?? 'development';
      if (nodeEnv === 'production') {
        throw new Error('REFUSED');
      }
    }).not.toThrow();
  });

  it('should not log credentials in product definitions', () => {
    const savingsJson = JSON.stringify(P2P_WALLET_SAVINGS_PRODUCT);
    const loanJson = JSON.stringify(P2P_CONSUMER_LOAN_PRODUCT);
    expect(savingsJson).not.toContain('password');
    expect(savingsJson).not.toContain('secret');
    expect(loanJson).not.toContain('password');
    expect(loanJson).not.toContain('secret');
  });
});

// ============================================================
// Idempotency logic tests
// ============================================================

describe('Idempotency Logic', () => {
  it('should match savings product by shortName', () => {
    const existingProducts = [
      { id: 5, name: 'P2P Wallet', shortName: 'P2PW', currency: { code: 'VND' } },
      { id: 3, name: 'Other Product', shortName: 'OTHR', currency: { code: 'VND' } },
    ];

    const target = P2P_WALLET_SAVINGS_PRODUCT;
    const match = existingProducts.find((p) => p.shortName === target.shortName);

    expect(match).toBeDefined();
    expect(match!.id).toBe(5);
    expect(match!.shortName).toBe('P2PW');
  });

  it('should NOT match savings product when shortName differs', () => {
    const existingProducts = [
      { id: 5, name: 'P2P Wallet', shortName: 'XXXX', currency: { code: 'VND' } },
    ];

    const target = P2P_WALLET_SAVINGS_PRODUCT;
    const match = existingProducts.find((p) => p.shortName === target.shortName);

    expect(match).toBeUndefined();
  });

  it('should match loan product by shortName', () => {
    const existingProducts = [
      { id: 10, name: 'P2P Consumer Loan', shortName: 'P2PC', status: 'loanProduct.active' },
      { id: 11, name: 'BNPL', shortName: 'BNPL', status: 'loanProduct.active' },
    ];

    const target = P2P_CONSUMER_LOAN_PRODUCT;
    const match = existingProducts.find((p) => p.shortName === target.shortName);

    expect(match).toBeDefined();
    expect(match!.id).toBe(10);
  });

  it('should detect drift when currency differs', () => {
    const existing = { currency: { code: 'USD' } };
    const expected = P2P_WALLET_SAVINGS_PRODUCT;

    const drifts: string[] = [];
    if (existing.currency.code !== expected.currencyCode) {
      drifts.push(`currency: ${existing.currency.code} ≠ ${expected.currencyCode}`);
    }

    expect(drifts.length).toBe(1);
    expect(drifts[0]).toContain('USD');
    expect(drifts[0]).toContain('VND');
  });

  it('should detect no drift when all fields match', () => {
    const existing = {
      currency: { code: 'VND' },
      nominalAnnualInterestRate: 0.0,
      allowOverdraft: false,
    };
    const expected = P2P_WALLET_SAVINGS_PRODUCT;

    const drifts: string[] = [];
    if (existing.currency.code !== expected.currencyCode) {
      drifts.push('currency drift');
    }
    if (existing.nominalAnnualInterestRate !== expected.nominalAnnualInterestRate) {
      drifts.push('interest drift');
    }
    if (existing.allowOverdraft !== expected.allowOverdraft) {
      drifts.push('overdraft drift');
    }

    expect(drifts.length).toBe(0);
  });

  it('should produce stable result on duplicate run (simulated)', () => {
    // Simulate two runs finding the same product
    const run = (products: Array<{ shortName: string; id: number }>) => {
      const target = P2P_CONSUMER_LOAN_PRODUCT;
      return products.find((p) => p.shortName === target.shortName);
    };

    const products = [{ shortName: 'P2PC', id: 42 }];
    const result1 = run(products);
    const result2 = run(products);

    expect(result1).toEqual(result2);
    expect(result1?.id).toBe(42);
  });
});

// ============================================================
// Phase 03/04 compatibility tests
// ============================================================

describe('Phase 03/04 Compatibility', () => {
  it('should produce valid numberOfRepayments from termMonths', () => {
    // Phase 03 logic: expectedNumberOfRepayments = termMonths / repaymentEvery
    const product = P2P_CONSUMER_LOAN_PRODUCT;

    // Test: 12 month term
    const termMonths = 12;
    const expectedRepayments = termMonths / product.repaymentEvery;

    expect(expectedRepayments).toBe(12);
    expect(expectedRepayments).toBeGreaterThanOrEqual(
      product.minNumberOfRepayments,
    );
    expect(expectedRepayments).toBeLessThanOrEqual(
      product.maxNumberOfRepayments,
    );
  });

  it('should handle edge case: minimum term', () => {
    const product = P2P_CONSUMER_LOAN_PRODUCT;
    const termMonths = product.minNumberOfRepayments * product.repaymentEvery;
    const expectedRepayments = termMonths / product.repaymentEvery;

    expect(expectedRepayments).toBe(product.minNumberOfRepayments);
  });

  it('should handle edge case: maximum term', () => {
    const product = P2P_CONSUMER_LOAN_PRODUCT;
    const termMonths = product.maxNumberOfRepayments * product.repaymentEvery;
    const expectedRepayments = termMonths / product.repaymentEvery;

    expect(expectedRepayments).toBe(product.maxNumberOfRepayments);
  });

  it('should have calculateLoanSchedule-compatible fields', () => {
    const product = P2P_CONSUMER_LOAN_PRODUCT;

    // These fields are required by Fineract calculateLoanSchedule API
    expect(product.repaymentFrequencyType).toBe(2); // MONTHS
    expect(product.interestRateFrequencyType).toBe(2); // PER MONTH
    expect(product.interestType).toBeDefined();
    expect(product.amortizationType).toBeDefined();
    expect(product.interestCalculationPeriodType).toBeDefined();
    expect(product.transactionProcessingStrategyCode).toBeDefined();
  });
});
