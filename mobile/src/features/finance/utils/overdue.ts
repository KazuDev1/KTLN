import type { ApiRepaymentStatus } from '@/features/finance/api/finance.api';

const repaymentStatusLabels: Record<ApiRepaymentStatus, string> = {
  CURRENT: 'Đúng hạn',
  OVERDUE: 'Quá hạn',
  DELINQUENT: 'Chậm trả',
  SERIOUS_DELINQUENT: 'Quá hạn nghiêm trọng',
  CRITICAL: 'Quá hạn mức cao',
  DEFAULTED: 'Nợ xấu',
};

export function getRepaymentStatusLabel(status?: ApiRepaymentStatus | null): string | null {
  return status ? repaymentStatusLabels[status] ?? null : null;
}
