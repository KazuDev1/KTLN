/**
 * Shared financial, date, and Vietnamese legal wording formatters for PERA PDFs.
 * Eliminates IEEE-754 floating-point artifacts without mutating underlying values.
 */

export function safeNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Strips binary floating-point noise (e.g. 14.399999999999999 -> 14.4)
 * while preserving exact decimal digits up to `maxDecimals`.
 */
export function cleanFloat(value: unknown, maxDecimals = 4): number {
  const num = safeNumber(value);
  if (num === 0) return 0;
  const significant = Number(num.toPrecision(12));
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(significant * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatCurrency(value: unknown, currency = 'VND'): string {
  const num = cleanFloat(value, 0);
  const formatted = new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(num);
  return currency ? `${formatted} ${currency}` : formatted;
}

export function formatPercentage(
  percentValue: unknown,
  maxDecimals = 2,
): string {
  const cleaned = cleanFloat(percentValue, maxDecimals);
  const formatted = new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(cleaned);
  return `${formatted}%`;
}

export function formatFractionAsPercentage(
  fraction: unknown,
  maxDecimals = 2,
): string {
  return formatPercentage(safeNumber(fraction) * 100, maxDecimals);
}

export function formatInterestRate(
  annualRate: unknown,
  periodRate?: unknown | null,
): string {
  const annual = `${formatPercentage(annualRate, 2)}/năm`;
  if (periodRate == null || !Number.isFinite(Number(periodRate))) {
    return annual;
  }
  return `${annual} (${formatPercentage(periodRate, 2)}/kỳ)`;
}

export function formatDate(
  value: Date | string | null | undefined,
  emptyFallback = '…/…/……',
): string {
  if (value == null) return emptyFallback;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return emptyFallback;
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${parsed.getUTCFullYear()}`;
}

export function formatDateTime(
  value: Date | string | null | undefined,
  emptyFallback = '—',
): string {
  if (value == null) return emptyFallback;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return emptyFallback;
  const hours = String(parsed.getUTCHours()).padStart(2, '0');
  const minutes = String(parsed.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes} ${formatDate(parsed, emptyFallback)}`;
}

const VI_DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];

function readTriple(value: number, full: boolean): string {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const parts: string[] = [];
  if (hundreds > 0 || full) parts.push(`${VI_DIGITS[hundreds]} trăm`);
  if (tens === 0) {
    if (units > 0 && (hundreds > 0 || full)) parts.push('linh');
  } else if (tens === 1) {
    parts.push('mười');
  } else {
    parts.push(`${VI_DIGITS[tens]} mươi`);
  }
  if (units === 1 && tens >= 2) parts.push('mốt');
  else if (units === 5 && tens >= 1) parts.push('lăm');
  else if (units > 0) parts.push(VI_DIGITS[units]);
  return parts.join(' ');
}

export function formatAmountInWords(value: unknown): string {
  const integer = Math.floor(Math.abs(safeNumber(value)));
  if (integer === 0) return 'Không';
  const scales = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ'];
  const groups: number[] = [];
  let rest = integer;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const chunks: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    const scaleIndex = index < scales.length ? index : scales.length - 1;
    chunks.push(`${readTriple(group, chunks.length > 0)}${scales[scaleIndex]}`);
  }
  const sentence = chunks.join(' ').trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
