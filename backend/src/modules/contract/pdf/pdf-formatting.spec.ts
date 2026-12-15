import {
  cleanFloat,
  formatAmountInWords,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatFractionAsPercentage,
  formatInterestRate,
  formatPercentage,
} from './pdf-formatting';

describe('pdf-formatting', () => {
  it('cleans IEEE-754 floating-point noise without shifting business precision', () => {
    expect(cleanFloat(14.399999999999999)).toBe(14.4);
    expect(cleanFloat(1.2000000000000002)).toBe(1.2);
    expect(cleanFloat(0.07 * 100)).toBe(7);
    expect(cleanFloat(0.14 * 100)).toBe(14);
    expect(cleanFloat(-0)).toBe(0);
    expect(cleanFloat(null)).toBe(0);
    expect(cleanFloat(Number.NaN)).toBe(0);
  });

  it('formats interest rates and percentages in Vietnamese locale cleanly', () => {
    expect(formatInterestRate(14.399999999999999)).toBe('14,4%/năm');
    expect(formatInterestRate(14.399999999999999, 1.2000000000000002)).toBe(
      '14,4%/năm (1,2%/kỳ)',
    );
    expect(formatPercentage(18)).toBe('18%');
    expect(formatFractionAsPercentage(0.03)).toBe('3%');
    expect(formatFractionAsPercentage(0.015)).toBe('1,5%');
  });

  it('formats VND amounts and Vietnamese legal words accurately', () => {
    expect(formatCurrency(50_000_000, 'VND')).toBe('50.000.000 VND');
    expect(formatCurrency(1_500_000_000, 'VND')).toBe('1.500.000.000 VND');
    expect(formatCurrency(0, 'VND')).toBe('0 VND');
    expect(formatAmountInWords(50_000_000)).toBe('Năm mươi triệu');
    expect(formatAmountInWords(1_505_000)).toBe(
      'Một triệu năm trăm linh năm nghìn',
    );
    expect(formatAmountInWords(21_000_000)).toBe('Hai mươi mốt triệu');
    expect(formatAmountInWords(0)).toBe('Không');
  });

  it('formats dates and timestamps deterministically', () => {
    expect(formatDate('2026-12-05T00:00:00.000Z')).toBe('05/12/2026');
    expect(formatDate(null)).toBe('…/…/……');
    expect(formatDateTime('2026-12-02T09:05:00.000Z')).toBe('09:05 02/12/2026');
    expect(formatDateTime(undefined)).toBe('—');
  });
});
