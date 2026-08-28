export const LOAN_STATUS_LABELS_VN: Record<string, string> = {
  DRAFT: 'Bản nháp',
  SUBMITTED: 'Đã nộp hồ sơ',
  CREDIT_ASSESSMENT: 'Đang đánh giá',
  APPROVED: 'Đã phê duyệt',
  REJECTED: 'Hồ sơ bị từ chối',
  FUNDING: 'Đang gọi vốn',
  FUNDED: 'Đã đủ vốn',
  ACTIVE: 'Đang trả nợ',
  OVERDUE: 'Quá hạn',
  REPAID: 'Đã tất toán',
  CLOSED: 'Đã tất toán',
};

export const LOAN_STATUS_CLASSES: Record<string, string> = {
  APPROVED: 'border-success/30 bg-success/10 text-success font-semibold',
  REJECTED: 'border-destructive/30 bg-destructive/10 text-destructive font-semibold',
  CREDIT_ASSESSMENT: 'border-warning/30 bg-warning/10 text-warning font-semibold',
  SUBMITTED: 'border-info/30 bg-info/10 text-info font-semibold',
  FUNDING: 'border-primary/30 bg-primary/10 text-primary font-semibold',
  FUNDED: 'border-success/30 bg-success/10 text-success font-semibold',
  ACTIVE: 'border-success/30 bg-success/10 text-success font-semibold',
  OVERDUE: 'border-destructive/30 bg-destructive/10 text-destructive font-semibold',
  REPAID: 'border-muted/30 bg-muted/10 text-muted-foreground font-semibold',
  CLOSED: 'border-muted/30 bg-muted/10 text-muted-foreground font-semibold',
  default: 'border-border bg-muted text-muted-foreground font-semibold',
};

export function getVietnameseLoanStatus(status: string): string {
  return LOAN_STATUS_LABELS_VN[status] ?? status;
}

export function getLoanStatusClass(status: string): string {
  return LOAN_STATUS_CLASSES[status] ?? LOAN_STATUS_CLASSES.default;
}