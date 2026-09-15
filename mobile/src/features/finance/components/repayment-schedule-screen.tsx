import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

export function RepaymentScheduleScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const { locale } = useI18n();
  
  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.officialSchedule(loanId);
  }, [loanId]));

  if (resource.loading) return <AppScreen title="Lịch trả nợ"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Lịch trả nợ"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data) return <AppScreen title="Lịch trả nợ"><EmptyState message="Không thể tải lịch trả nợ chính thức." title="Lỗi" /></AppScreen>;

  const schedule = resource.data;

  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Lịch trả nợ chính thức">
      <InfoCard>
        <ListRow icon={CircleDollarSign} title="Số tiền gốc" value={formatVnd(schedule.principal, locale)} />
        <ListRow icon={CircleDollarSign} title="Tổng tiền lãi" value={formatVnd(schedule.totalInterest, locale)} />
        <ListRow icon={CircleDollarSign} title="Tổng phải trả" value={formatVnd(schedule.totalRepayment, locale)} />
      </InfoCard>

      <AppText variant="title" style={{ marginTop: 16, marginBottom: 8, paddingHorizontal: 16 }}>
        Chi tiết các kỳ (Tổng: {schedule.numberOfRepayments} kỳ)
      </AppText>

      {schedule.installments.map((inst, idx) => (
        <InfoCard key={idx}>
          <ListRow 
            icon={CircleDollarSign} 
            title={`Kỳ ${inst.installmentNumber} - ${formatLocaleDate(inst.dueDate, locale)}`}
            subtitle={`Gốc: ${formatVnd(inst.principal, locale)} | Lãi: ${formatVnd(inst.interest, locale)}`}
            value={formatVnd(inst.total, locale)}
          />
        </InfoCard>
      ))}
    </AppScreen>
  );
}
