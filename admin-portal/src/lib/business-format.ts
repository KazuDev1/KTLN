/** Timestamps display in Vietnam; date-only obligations retain their calendar day. */
export function finiteNumber(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export function formatMoney(value: unknown, currency = 'đ'): string {
  const text = typeof value === 'object' && value !== null && '$numberDecimal' in value ? String(value.$numberDecimal) : String(value ?? '');
  if (!/^-?\d+(\.\d+)?$/.test(text)) return '—';
  const [integer, fraction] = text.replace(/^-/, '').split('.');
  const decimal = fraction && /[1-9]/.test(fraction) ? `,${fraction}` : '';
  const negative = text.startsWith('-') && (BigInt(integer) !== BigInt(0) || decimal) ? '-' : '';
  return `${negative}${BigInt(integer).toLocaleString('vi-VN')}${decimal} ${['VND', '₫', 'đ'].includes(currency) ? '₫' : currency}`;
}
export function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: '2-digit', month: 'numeric', day: 'numeric',
    ...(dateOnly ? {} : {hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const}),
    timeZone: dateOnly ? 'UTC' : 'Asia/Ho_Chi_Minh',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const formattedDate = `${Number(get('day'))}/${get('month')}/${get('year')}`;
  return dateOnly ? formattedDate : `${get('hour')}:${get('minute')} ${formattedDate}`;
}
export const LOAN_STATUS_LABELS: Record<string, string> = {
 APPLICATION: 'Hồ sơ vay', FUNDING: 'Đang gọi vốn', FUNDED: 'Đã đủ vốn / Chờ giải ngân', ACTIVE: 'Đang trả nợ',
 OVERDUE: 'Quá hạn', COMPLETED: 'Đã tất toán', STOPPED: 'Đã dừng',
};
export function loanStatusLabel(
 status: string,
 reason?: string | null,
 options?: {
  applicationStep?: string | null;
  decisionOutcome?: string | null;
  fundingStartedAt?: string | Date | null;
  rescheduleCount?: number | null;
 },
) {
 if (status === 'APPLICATION') {
  if (options?.applicationStep === 'DRAFT') return 'Bản nháp';
  if (options?.applicationStep === 'CONFIRMATION') return 'Chờ xác nhận hồ sơ';
  if (options?.applicationStep === 'SIGNATURE') return 'Chờ người vay ký';
  if (options?.applicationStep === 'RECEIVED') return 'Đã nộp';
  if (options?.applicationStep === 'REVIEW') return 'Đang thẩm định';
 }
 if (status === 'FUNDING' && options && 'fundingStartedAt' in options && !options.fundingStartedAt) {
  return 'Chờ mở gọi vốn';
 }
 if (status === 'ACTIVE' && (options?.rescheduleCount ?? 0) > 0) {
  return 'Đang trả nợ (đã cơ cấu)';
 }
 if (status === 'STOPPED' || status === 'CANCELLED') {
  if (reason === 'SIGNING_DECLINED') return 'Từ chối ký hợp đồng';
  if (reason === 'SIGNING_EXPIRED') return 'Hết hạn ký hợp đồng';
  if (reason === 'FUNDING_EXPIRED') return 'Hết hạn gọi vốn';
  if (options?.decisionOutcome === 'REJECTED') return 'Bị từ chối';
  return 'Đã hủy';
 }
 return LOAN_STATUS_LABELS[status] ?? status;
}

export function formatCents(value: unknown): string {
 const number = finiteNumber(value);
 return formatMoney(number === null ? null : number / 100);
}
