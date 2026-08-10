import { CircleDollarSign } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';

export function getVietnameseStatus(status: string) {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'SUBMITTED': return 'Đã nộp hồ sơ';
    case 'CREDIT_ASSESSMENT': return 'Đang đánh giá';
    case 'APPROVED': return 'Đã phê duyệt';
    case 'FUNDING': return 'Đang gọi vốn';
    case 'FUNDED': return 'Đã đủ vốn';
    case 'ACTIVE': return 'Đang trả nợ';
    case 'OVERDUE': return 'Quá hạn';
    case 'REPAID':
    case 'CLOSED': return 'Đã tất toán';
    default: return status;
  }
}

function LoanSummary({ loan, onPress }: { loan: ApiLoan; onPress?: () => void }) {
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  return (
    <InfoCard>
      <ListRow 
        icon={CircleDollarSign} 
        subtitle={`Kỳ hạn ${loan.termMonths} tháng · ${getVietnameseStatus(loan.status)}`} 
        title={loan.purpose} 
        value={formatVnd(amount)} 
      />
      {loan.status === 'FUNDING' && (
        <>
          <ProgressBar value={fundingPercent(funded, amount)} />
          <AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(funded)}</AppText>
        </>
      )}
      {onPress ? <AppButton onPress={onPress}>Xem chi tiết</AppButton> : null}
    </InfoCard>
  );
}

export function MyLoansScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  
  return (
    <AppScreen backHref="/home" title="Khoản vay của tôi">
      {resource.loading ? <LoadingState /> : 
       resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : 
       resource.data?.length ? resource.data.map((loan) => (
         <LoanSummary 
           key={loan.id} 
           loan={loan} 
           onPress={() => router.push(`/loans/${loan.id}`)} 
         />
       )) : (
         <EmptyState 
           actionLabel="Đăng ký vay" 
           message="Bạn chưa có khoản vay nào." 
           onAction={() => router.push('/loans/apply')} 
           title="Chưa có khoản vay" 
         />
       )}
    </AppScreen>
  );
}
