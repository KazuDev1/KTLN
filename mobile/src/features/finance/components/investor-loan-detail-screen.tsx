import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';

function LoanSummary({ loan, onInvest }: { loan: ApiLoan; onInvest?: () => void }) {
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  return (
    <InfoCard>
      <ListRow 
        icon={CircleDollarSign} 
        subtitle={`Kỳ hạn ${loan.termMonths} tháng · ${loan.status}`} 
        title={loan.purpose} 
        value={formatVnd(amount)} 
      />
      <ProgressBar value={fundingPercent(funded, amount)} />
      <AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(funded)}</AppText>
      {onInvest ? (
        <View style={{ marginTop: 16 }}>
          <AppButton onPress={onInvest}>Đầu tư vào khoản vay</AppButton>
        </View>
      ) : null}
    </InfoCard>
  );
}

export function InvestorLoanDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  
  if (resource.loading) return <AppScreen backHref="/marketplace" title="Chi tiết khoản vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen backHref="/marketplace" title="Chi tiết khoản vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;

  const loan = resource.data?.find((item) => item.id === id);
  if (!loan) {
    return <AppScreen backHref="/marketplace" title="Chi tiết khoản vay"><EmptyState message="Khoản vay không tồn tại hoặc không còn mở để đầu tư." title="Không tìm thấy khoản vay" /></AppScreen>;
  }

  return (
    <AppScreen backHref="/marketplace" title="Chi tiết khoản vay">
      <LoanSummary loan={loan} onInvest={() => router.push(`/investments/invest?loanId=${loan.id}`)} />
    </AppScreen>
  );
}
