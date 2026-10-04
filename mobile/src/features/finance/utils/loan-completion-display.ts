export function loanCompletionLabel(type?: string) {
  return type === 'EARLY_SETTLEMENT' ? 'Tất toán trước hạn'
    : type === 'MATURITY_FULL_PAYMENT' ? 'Hoàn tất tại ngày đáo hạn' : 'Đã hoàn tất khoản vay';
}

export function repaymentHistoryStatus(status: string, daysLate: number | null) {
  return status === 'PAID_ON_TIME' ? 'Đã thanh toán đúng hạn'
    : status === 'PAID_LATE' && daysLate != null ? `Thanh toán trễ ${daysLate} ngày`
    : status === 'PARTIAL' ? 'Thanh toán một phần'
    : status === 'OVERDUE' ? 'Đang quá hạn'
    : status === 'PAID_DATE_UNKNOWN' || status === 'PAID_LATE' ? 'Đã thanh toán — ngày chưa xác định'
    : 'Chưa thanh toán';
}
