import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getVietnameseStatus } from './my-loans-screen';

export function BorrowerLoanDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  
  if (resource.loading) return <AppScreen title="Chi tiết khoản vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Chi tiết khoản vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  
  const loan = resource.data?.find((item) => item.id === id);
  if (!loan) return <AppScreen title="Chi tiết khoản vay"><EmptyState message="Khoản vay không tồn tại." title="Lỗi" /></AppScreen>;

  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);

  return (
    <AppScreen backHref="/loans" title="Chi tiết khoản vay" subtitle={`Trạng thái: ${getVietnameseStatus(loan.status)}`}>
      <InfoCard>
        <ListRow icon={CircleDollarSign} title="Mục đích vay" value={loan.purpose} />
        <ListRow icon={CircleDollarSign} title="Số tiền vay gốc" value={formatVnd(amount)} />
        <ListRow icon={CircleDollarSign} title="Kỳ hạn" value={`${loan.termMonths} tháng`} />
        {loan.outstandingPrincipal ? (
          <ListRow icon={CircleDollarSign} title="Dư nợ gốc hiện tại" value={formatVnd(Number(loan.outstandingPrincipal))} />
        ) : null}
        
        {loan.status === 'FUNDING' && (
          <View style={{ marginTop: 8 }}>
            <ProgressBar value={fundingPercent(funded, amount)} />
            <AppText color="mutedForeground" variant="caption" style={{ marginTop: 4 }}>
              Đã huy động: {formatVnd(funded)} / {formatVnd(amount)}
            </AppText>
          </View>
        )}
      </InfoCard>

      <View style={{ padding: 16 }}>
        {loan.status === 'FUNDED' && (
          <AppButton onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)} style={{ marginBottom: 8 }}>
            Xem và Ký Hợp Đồng
          </AppButton>
        )}

        {(loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && (
          <>
            <AppButton onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)} style={{ marginBottom: 8 }}>
              Xem Lịch Trả Nợ Chính Thức
            </AppButton>
            <AppButton onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)} style={{ marginBottom: 8 }}>
              Thanh Toán
            </AppButton>
          </>
        )}

        {(loan.status === 'REPAID' || loan.status === 'CLOSED') && (
          <AppButton disabled style={{ marginBottom: 8 }}>
            Khoản vay đã tất toán
          </AppButton>
        )}

        <AppButton onPress={() => resource.reload()} style={{ marginBottom: 8 }}>
          Làm mới trạng thái
        </AppButton>
      </View>
    </AppScreen>
  );
}
