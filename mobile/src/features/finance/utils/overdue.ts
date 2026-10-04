import type { ApiOverdueType, ApiRepaymentStatus } from '@/features/finance/api/finance.api';

const repaymentStatusLabels: Record<ApiRepaymentStatus, string> = {
  CURRENT: 'Đúng hạn',
  OVERDUE: 'Quá hạn',
  DELINQUENT: 'Chậm trả',
  SERIOUS_DELINQUENT: 'Quá hạn nghiêm trọng',
  CRITICAL: 'Quá hạn mức cao',
  DEFAULTED: 'Nợ xấu theo chính sách hệ thống',
};

export function getRepaymentStatusLabel(status?: ApiRepaymentStatus | null): string | null {
  return status ? repaymentStatusLabels[status] ?? null : null;
}

const overdueTypeLabels: Record<ApiOverdueType, string> = {
  INSTALLMENT_OVERDUE: 'Quá hạn kỳ trả nợ',
  LOAN_MATURITY_OVERDUE: 'Quá hạn toàn bộ khoản vay',
  DEFAULTED: 'Nợ xấu theo chính sách hệ thống',
};

export function getOverdueTypeLabel(type?: ApiOverdueType | null): string | null {
  return type ? overdueTypeLabels[type] ?? null : null;
}
