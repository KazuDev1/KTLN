import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

function statusLabel(status: string) {
  if (status === 'PAID') return 'Đã thanh toán';
  if (status === 'OVERDUE') return 'Quá hạn';
  if (status === 'DUE') return 'Đến hạn';
  return 'Chưa đến hạn';
}

export function RepaymentScheduleScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const router = useRouter();
  const { locale } = useI18n();
  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.officialSchedule(loanId);
  }, [loanId]));

  if (resource.loading) return <AppScreen title="Lịch trả nợ"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Lịch trả nợ"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data) return <AppScreen title="Lịch trả nợ"><EmptyState title="Lỗi" message="Không thể tải lịch trả nợ chính thức." /></AppScreen>;

  const schedule = resource.data;
  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Lịch trả nợ chính thức" subtitle={schedule.repaymentType === 'BULLET' ? 'Bullet · thanh toán một lần' : 'Installment · trả theo kỳ'}>
      <InfoCard>
        <ListRow icon={CircleDollarSign} title="Tổng gốc" value={formatVnd(schedule.totalPrincipal, locale)} />
        <ListRow icon={CircleDollarSign} title="Tổng lãi" value={formatVnd(schedule.totalInterest, locale)} />
        <ListRow icon={CircleDollarSign} title="Còn phải trả" value={formatVnd(schedule.remainingTotal, locale)} tone={schedule.remainingTotal > 0 ? 'warning' : 'success'} />
        <ListRow icon={CircleDollarSign} title="Tổng nghĩa vụ" value={formatVnd(schedule.totalRepayment, locale)} />
      </InfoCard>

      {schedule.nextInstallment ? (
        <InfoCard>
          <AppText variant="title">Kỳ tiếp theo: {schedule.nextInstallment.installmentNumber}</AppText>
          <AppText color="mutedForeground" variant="caption">Đến hạn {schedule.nextInstallment.dueDate ? formatLocaleDate(schedule.nextInstallment.dueDate, locale) : '—'}</AppText>
          <AppText variant="title">{formatVnd(schedule.nextInstallment.remainingTotal, locale)}</AppText>
          <AppButton onPress={() => router.push(`/loans/make-payment?loanId=${loanId}`)}>Thanh toán kỳ này</AppButton>
        </InfoCard>
      ) : null}

      <AppText variant="title">Chi tiết {schedule.numberOfRepayments} kỳ</AppText>
      {schedule.installments.map((installment) => (
        <InfoCard key={installment.installmentNumber}>
          <ListRow
            icon={CircleDollarSign}
            title={`Kỳ ${installment.installmentNumber} · ${installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—'}`}
            subtitle={`Gốc ${formatVnd(installment.principalDue, locale)} · Lãi ${formatVnd(installment.interestDue, locale)} · Đã trả ${formatVnd(installment.totalPaid, locale)}`}
            value={formatVnd(installment.remainingTotal, locale)}
          />
          <StatusBadge label={statusLabel(installment.status)} tone={installment.status === 'PAID' ? 'success' : installment.status === 'OVERDUE' ? 'danger' : installment.status === 'DUE' ? 'warning' : 'neutral'} />
        </InfoCard>
      ))}
    </AppScreen>
  );
}
