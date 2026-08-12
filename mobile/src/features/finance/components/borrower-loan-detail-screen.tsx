import { Banknote, Calendar, FileText, TrendingDown, RefreshCw, Activity, CheckCircle, Clock, AlertCircle } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View, ScrollView, Image } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { StyledCard, StyledRow } from '@/features/finance/components/premium-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getVietnameseStatus } from './my-loans-screen';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes, typography } from '@/theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function getStatusColor(status: string, theme: ReturnType<typeof useTheme>) {
  switch (status) {
    case 'ACTIVE':
    case 'FUNDED':
    case 'APPROVED': return theme.success;
    case 'FUNDING': return theme.primary;
    case 'OVERDUE': return theme.destructive;
    case 'REJECTED': return theme.destructive;
    case 'DRAFT':
    case 'SUBMITTED':
    case 'CREDIT_ASSESSMENT': return theme.warning;
    case 'REPAID':
    case 'CLOSED': return theme.mutedForeground;
    default: return theme.foreground;
  }
}

function getStatusIcon(status: string, color: string) {
  switch (status) {
    case 'ACTIVE':
    case 'FUNDED':
    case 'APPROVED': return <CheckCircle color={color} size={iconSizes.lg} />;
    case 'FUNDING': return <Activity color={color} size={iconSizes.lg} />;
    case 'OVERDUE': return <AlertCircle color={color} size={iconSizes.lg} />;
    case 'REJECTED': return <AlertCircle color={color} size={iconSizes.lg} />;
    case 'REPAID':
    case 'CLOSED': return <CheckCircle color={color} size={iconSizes.lg} />;
    default: return <Clock color={color} size={iconSizes.lg} />;
  }
}

export function BorrowerLoanDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  
  if (resource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <GradientHeader title="Chi tiết khoản vay" subtitle="" onBack={() => router.back()} />
        <LoadingState />
      </View>
    );
  }
  
  if (resource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <GradientHeader title="Chi tiết khoản vay" subtitle="" onBack={() => router.back()} />
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </View>
    );
  }
  
  const loan = resource.data?.find((item) => item.id === id);
  if (!loan) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <GradientHeader title="Chi tiết khoản vay" subtitle="" onBack={() => router.back()} />
        <EmptyState message="Khoản vay không tồn tại." title="Lỗi" />
      </View>
    );
  }

  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  const statusColor = getStatusColor(loan.status, theme);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle={`Ngày cập nhật: ${new Date().toLocaleDateString('vi-VN')}`}
        title="Chi tiết khoản vay"
        onBack={() => router.push('/loans')}
        rightIcon={RefreshCw}
        onRightPress={() => resource.reload()}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 160,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 16 }}>
          <StyledCard
            title="Thông tin chung"
            subtitle={`Mã HĐ: ${loan.id}`}
            icon={
              <Image
                source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                style={{ height: 26, width: 26 }}
              />
            }
          >
            <StyledRow
              icon={<FileText color="#6B7280" size={iconSizes.lg} />}
              label="Mục đích vay"
              value={loan.purpose || 'Vay tiêu dùng'}
            />
            <StyledRow
              icon={<Banknote color="#6B7280" size={iconSizes.lg} />}
              label="Số tiền vay gốc"
              value={formatVnd(amount)}
              valueStyle={{ fontWeight: '700' }}
            />
            <StyledRow
              icon={<Calendar color="#6B7280" size={iconSizes.lg} />}
              label="Kỳ hạn"
              value={`${loan.termMonths} tháng`}
            />
            {loan.outstandingPrincipal ? (
              <StyledRow
                icon={<TrendingDown color="#6B7280" size={iconSizes.lg} />}
                label="Dư nợ gốc hiện tại"
                value={formatVnd(Number(loan.outstandingPrincipal))}
                valueStyle={{ color: theme.destructive, fontWeight: '700' }}
                isLast={loan.status !== 'FUNDING'}
              />
            ) : null}
            
            {/* Removed missing interestRate field */}
          </StyledCard>

          <StyledCard
            title="Trạng thái hiện tại"
            icon={getStatusIcon(loan.status, statusColor)}
          >
            <StyledRow
              icon={<Activity color="#6B7280" size={iconSizes.lg} />}
              label="Tình trạng"
              value={getVietnameseStatus(loan.status)}
              valueStyle={{ color: statusColor, fontWeight: '700' }}
              isLast={loan.status !== 'FUNDING'}
            />

            {loan.status === 'FUNDING' && (
              <View style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.border, borderStyle: 'dashed' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <AppText color="mutedForeground" variant="caption">Tiến độ huy động</AppText>
                  <AppText style={{ fontWeight: '600' }} variant="caption">{fundingPercent(funded, amount)}%</AppText>
                </View>
                <ProgressBar value={fundingPercent(funded, amount)} />
                <AppText color="mutedForeground" style={{ marginTop: 8, textAlign: 'right' }} variant="caption">
                  Đã huy động: {formatVnd(funded)} / {formatVnd(amount)}
                </AppText>
              </View>
            )}
          </StyledCard>
        </View>
      </ScrollView>

      {/* Sticky Bottom Actions */}
      <View style={{ 
        position: 'absolute', 
        bottom: 0, 
        left: 0, 
        right: 0, 
        backgroundColor: theme.surface, 
        borderTopWidth: 1, 
        borderTopColor: theme.border,
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: Math.max(insets.bottom, 16),
        flexDirection: 'row',
        gap: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 10,
      }}>
        {loan.status === 'FUNDED' && (
          <AppButton 
            onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)} 
            style={{ flex: 1, minHeight: 48 }}
          >
            Xem và Ký Hợp Đồng
          </AppButton>
        )}

        {(loan.status === 'ACTIVE' || loan.status === 'OVERDUE') && (
          <>
            <AppButton 
              onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)} 
              style={{ flex: 1, minHeight: 48, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.primary }}
              textStyle={{ color: theme.primary }}
            >
              Lịch Trả Nợ
            </AppButton>
            <AppButton 
              onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)} 
              style={{ flex: 1, minHeight: 48 }}
            >
              Thanh Toán
            </AppButton>
          </>
        )}

        {(loan.status === 'REPAID' || loan.status === 'CLOSED') && (
          <AppButton disabled style={{ flex: 1, minHeight: 48 }}>
            Khoản vay đã tất toán
          </AppButton>
        )}
      </View>
    </View>
  );
}
