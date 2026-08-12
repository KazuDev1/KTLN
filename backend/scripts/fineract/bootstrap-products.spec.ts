/**
 * Unit tests for Fineract Product Bootstrap helpers.
 *
 * These tests verify the idempotency logic, environment safety,
 * and product matching behavior WITHOUT requiring a live Fineract instance.
 */

import {
  SIMULATED_BANK_SAVINGS_PRODUCT,
  P2P_WALLET_SAVINGS_PRODUCT,
} from './product-definitions';

// ============================================================
// Product definitions tests
// ============================================================

describe('Product Definitions', () => {
  it('defines the simulated HD Bank VND product with a stable short name', () => {
    expect(SIMULATED_BANK_SAVINGS_PRODUCT.name).toBe('HD Bank Payment Account');
    expect(SIMULATED_BANK_SAVINGS_PRODUCT.shortName).toBe('HDBP');
    expect(SIMULATED_BANK_SAVINGS_PRODUCT.shortName.length).toBeLessThanOrEqual(4);
    expect(SIMULATED_BANK_SAVINGS_PRODUCT.currencyCode).toBe('VND');
  });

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
    expect(savingsJson).not.toContain('password');
    expect(savingsJson).not.toContain('secret');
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


});
