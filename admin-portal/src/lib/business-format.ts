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
 DRAFT: 'Bản nháp', PENDING_SIGNATURE: 'Chờ người vay ký', SUBMITTED: 'Chờ đánh giá', CREDIT_ASSESSMENT: 'Đang đánh giá',
 APPROVED: 'Đã phê duyệt (cơ chế cũ)', FUNDING: 'Đang gọi vốn', FUNDED: 'Đã đủ vốn / Chờ giải ngân', ACTIVE: 'Đang vay',
 RESCHEDULED: 'Đã cơ cấu lại', OVERDUE: 'Quá hạn', DEFAULTED: 'Nợ xấu', REPAID: 'Đã tất toán', SETTLED: 'Đã tất toán', REJECTED: 'Đã từ chối', CANCELLED: 'Đã hủy', CLOSED: 'Đã đóng (cơ chế cũ)', DISBURSING: 'Đang giải ngân',
};
export function loanStatusLabel(status: string, reason?: string | null) {
 return status === 'CANCELLED' && reason === 'FUNDING_EXPIRED' ? 'Hết hạn gọi vốn' : LOAN_STATUS_LABELS[status] ?? status;
}

export function formatCents(value: unknown): string {
 const number = finiteNumber(value);
 return formatMoney(number === null ? null : number / 100);
}
