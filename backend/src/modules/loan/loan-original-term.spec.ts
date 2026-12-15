import { captureOriginalTermSnapshot } from './loan-original-term';

describe('original disbursement term snapshot', () => {
  it('captures provider dates once and preserves them through restructure', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const original = captureOriginalTermSnapshot(null, start, {
      timeline: { expectedMaturityDate: [2027, 1, 1] },
    });
    expect(original).toMatchObject({
      actualDisbursementAt: start.toISOString(),
      originalMaturityAt: '2027-01-01T00:00:00.000Z',
      source: 'FINERACT_INITIAL_DISBURSEMENT',
    });
    expect(
      captureOriginalTermSnapshot(original, start, {
        timeline: { expectedMaturityDate: [2028, 1, 1] },
      }),
    ).toBe(original);
  });
  it('does not invent maturity when provider evidence is missing', () => {
    expect(captureOriginalTermSnapshot(null, new Date(), {})).toBeNull();
  });
});
