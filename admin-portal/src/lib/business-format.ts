/** Timestamps display in Vietnam; date-only obligations retain their calendar day. */
export function finiteNumber(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export function formatMoney(value: unknown, currency = '₫'): string {
  const number = finiteNumber(value);
  return number === null ? '—' : `${new Intl.NumberFormat('vi-VN').format(number)} ${currency === 'VND' || currency === 'đ' ? '₫' : currency}`;
}
export function formatDate(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(value));
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', ...(dateOnly ? {} : { timeStyle: 'short' as const }),
    timeZone: dateOnly ? 'UTC' : 'Asia/Ho_Chi_Minh',
  }).format(date);
}
export const LOAN_STATUS_LABELS: Record<string, string> = {
 DRAFT: 'Bản nháp', PENDING_SIGNATURE: 'Chờ người vay ký', SUBMITTED: 'Chờ đánh giá', CREDIT_ASSESSMENT: 'Đang đánh giá',
 APPROVED: 'Đã duyệt (legacy)', FUNDING: 'Đang gọi vốn', FUNDED: 'Đã đủ vốn / Chờ giải ngân', ACTIVE: 'Đang vay',
 OVERDUE: 'Quá hạn', REPAID: 'Đã hoàn trả', SETTLED: 'Đã tất toán', REJECTED: 'Từ chối', CANCELLED: 'Đã hủy', CLOSED: 'Đã đóng (legacy)',
};
export function loanStatusLabel(status: string, reason?: string | null) {
 return status === 'CANCELLED' && reason === 'FUNDING_EXPIRED' ? 'Hết hạn gọi vốn' : LOAN_STATUS_LABELS[status] ?? status;
}

export function formatCents(value: unknown): string {
 const number = finiteNumber(value);
 return formatMoney(number === null ? null : number / 100);
}
