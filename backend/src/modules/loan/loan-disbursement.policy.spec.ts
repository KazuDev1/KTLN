import {
  DEFAULT_AUTO_DISBURSEMENT_THRESHOLD,
  shouldAutoDisburse,
} from './loan-disbursement.policy';

describe('loan disbursement policy', () => {
  it('uses the default threshold as an operational setting', () => {
    expect(DEFAULT_AUTO_DISBURSEMENT_THRESHOLD).toBe(30_000_000);
  });

  it('auto-approves strictly below the configured threshold', () => {
    expect(shouldAutoDisburse(29_999_999, 30_000_000)).toBe(true);
    expect(shouldAutoDisburse(30_000_000, 30_000_000)).toBe(false);
    expect(shouldAutoDisburse(30_000_001, 30_000_000)).toBe(false);
  });

  it('fails closed when automatic disbursement is disabled or invalid', () => {
    expect(shouldAutoDisburse(1, 30_000_000, false)).toBe(false);
    expect(shouldAutoDisburse(1, 0)).toBe(false);
    expect(shouldAutoDisburse(Number.NaN, 30_000_000)).toBe(false);
  });
});
