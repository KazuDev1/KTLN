import type { Locale } from '@/i18n/types';

const localeMap: Record<Locale, string> = {
  en: 'en-US',
  vi: 'vi-VN',
};

export function formatVnd(value: number, locale: Locale = 'vi', options?: Intl.NumberFormatOptions) {
  const rounded = Math.round(value);
  return `${new Intl.NumberFormat(localeMap[locale], { maximumFractionDigits: 0, ...options }).format(Math.abs(rounded))}\u00A0₫`;
}

export function formatSignedVnd(value: number, locale: Locale = 'vi') {
  return `${value >= 0 ? '+' : '-'}${formatVnd(value, locale)}`;
}

export function formatLocaleDate(
  value: string | Date | null | undefined,
  locale: Locale = 'vi',
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' },
) {
  const date = value instanceof Date ? value : new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(localeMap[locale], options).format(date);
}

export function formatLocaleDateTime(value: string | Date | null | undefined, locale: Locale = 'vi') {
  return formatLocaleDate(value, locale, {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatSigningDateTime(value: string | null | undefined, locale: Locale): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(localeMap[locale]);
}

export function fundingPercent(funded: number, target: number) {
  return Math.min(100, Math.round((funded / target) * 100));
}
