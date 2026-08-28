export const EKYC_STATUS_LABELS_VN: Record<string, string> = {
  NOT_STARTED: 'Chưa bắt đầu',
  IN_PROGRESS: 'Đang thực hiện',
  SUBMITTED: 'Đã nộp',
  UNDER_REVIEW: 'Đang xem xét',
  NEEDS_UPDATE: 'Cần bổ sung',
  PENDING: 'Đang chờ',
  APPROVED: 'Đã phê duyệt',
  REJECTED: 'Bị từ chối',
  EXPIRED: 'Hết hạn',
  MANUAL_REVIEW: 'Xem xét thủ công',
};

export const EKYC_STATUS_CLASSES: Record<string, string> = {
  APPROVED: 'border-success/30 bg-success/10 text-success',
  REJECTED: 'border-destructive/30 bg-destructive/10 text-destructive',
  EXPIRED: 'border-destructive/30 bg-destructive/10 text-destructive',
  PENDING: 'border-warning/30 bg-warning/10 text-warning',
  SUBMITTED: 'border-warning/30 bg-warning/10 text-warning',
  UNDER_REVIEW: 'border-warning/30 bg-warning/10 text-warning',
  MANUAL_REVIEW: 'border-warning/30 bg-warning/10 text-warning',
  IN_PROGRESS: 'border-warning/30 bg-warning/10 text-warning',
  NOT_STARTED: 'border-border bg-muted text-muted-foreground',
  NEEDS_UPDATE: 'border-warning/30 bg-warning/10 text-warning',
  default: 'border-border bg-muted text-muted-foreground',
};

export function getVietnameseEkycStatus(status: string | null): string {
  if (!status) return '—';
  return EKYC_STATUS_LABELS_VN[status] ?? status;
}

export function getEkycStatusClass(status: string | null): string {
  if (!status) return EKYC_STATUS_CLASSES.default;
  return EKYC_STATUS_CLASSES[status] ?? EKYC_STATUS_CLASSES.default;
}