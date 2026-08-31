import {
  getCreditBand,
  getMaxLoanAmountForCreditScore,
  normalizeP2pCreditScore,
  P2P_CREDIT_BANDS,
} from '../policies/credit-score.policy';
describe('Credit score policy V1', () => {
  it('defaults missing scores to 500 / FAIR', () => {
    expect(normalizeP2pCreditScore(null)).toBe(500);
    expect(getCreditBand(null)?.rating).toBe('FAIR');
  });
  it('covers every configured band and limit', () => {
    for (const band of P2P_CREDIT_BANDS) {
      expect(getCreditBand(band.minimumScore)?.rating).toBe(band.rating);
      expect(getMaxLoanAmountForCreditScore(band.maximumScore)).toBe(
        band.maxLoanAmount,
      );
    }
  });
  it('rejects out-of-range scores', () => {
    expect(getCreditBand(402)).toBeNull();
    expect(getCreditBand(707)).toBeNull();
  });
});
