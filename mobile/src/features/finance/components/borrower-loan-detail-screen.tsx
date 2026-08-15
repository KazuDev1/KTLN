import {
  Activity,
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle,
  Clock,
  FileText,
  RefreshCw,
  Repeat2,
  TrendingDown,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { StyledCard, StyledRow } from '@/features/finance/components/premium-ui';
import { apiErrorMessage, financeApi, useFinanceResource, type ApiLoanDetail } from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getVietnameseStatus } from './my-loans-screen';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes } from '@/theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function getStatusColor(status: string, theme: ReturnType<typeof useTheme>) {
  switch (status) {
    case 'ACTIVE':
    case 'FUNDED':
    case 'APPROVED': return theme.success;
    case 'FUNDING': return theme.primary;
    case 'OVERDUE':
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
    case 'OVERDUE':
    case 'REJECTED': return <AlertCircle color={color} size={iconSizes.lg} />;
    case 'REPAID':
    case 'CLOSED': return <CheckCircle color={color} size={iconSizes.lg} />;
    default: return <Clock color={color} size={iconSizes.lg} />;
  }
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('vi-VN');
}

function formatMoney(value: string | number | null | undefined, currency = 'VND') {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  if (currency === 'VND') return formatVnd(amount);
  return `${new Intl.NumberFormat('vi-VN').format(Math.abs(amount))} ${currency}`;
}

function formatRate(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  const rate = Number(value);
  return Number.isFinite(rate) ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(rate)}%` : '—';
}

function formatTerm(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('month')) return 'Theo tháng';
  if (normalized.includes('week')) return 'Theo tuần';
  if (normalized.includes('day')) return 'Theo ngày';
  return value;
}

function formatMethod(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('equal')) return 'Trả đều';
  if (normalized.includes('flat')) return 'Lãi phẳng';
  if (normalized.includes('declining') || normalized.includes('equal_principal')) return 'Dư nợ giảm dần';
  return value.replace(/_/g, ' ');
}

function DateRow({ label, value, isLast }: { label: string; value?: string | null; isLast?: boolean }) {
  return (
    <StyledRow
      icon={<Calendar color="#6B7280" size={iconSizes.lg} />}
      label={label}
      value={formatDate(value)}
      isLast={isLast}
    />
  );
}

function MoneyRow({ label, value, currency, isLast, negative }: { label: string; value?: string | number | null; currency?: string; isLast?: boolean; negative?: boolean }) {
  return (
    <StyledRow
      icon={<Banknote color="#6B7280" size={iconSizes.lg} />}
      label={label}
      value={formatMoney(value, currency)}
      valueStyle={negative ? { color: '#DC2626', fontWeight: '700' } : undefined}
      isLast={isLast}
    />
  );
}

export function BorrowerLoanDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const loanId = Array.isArray(id) ? id[0] : id;
  const loadLoan = useCallback(() => {
    if (!loanId) return Promise.reject(new Error('LOAN_ID_REQUIRED'));
    return financeApi.borrowerLoanDetail(loanId);
  }, [loanId]);
  const resource = useFinanceResource<ApiLoanDetail>(loadLoan);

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

  const loan = resource.data;
  if (!loan) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <GradientHeader title="Chi tiết khoản vay" subtitle="" onBack={() => router.back()} />
        <EmptyState message="Khoản vay không tồn tại." title="Lỗi" />
      </View>
    );
  }

  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount || 0);
  const currency = loan.currency || 'VND';
  const statusColor = getStatusColor(loan.status, theme);
  const preview = loan.acceptedRepaymentPreview;
  const updatedAt = loan.updatedAt || loan.createdAt;
  const hasOutstanding = loan.outstandingPrincipal !== undefined && loan.outstandingPrincipal !== null;
  const fundingProgress = amount > 0 ? fundingPercent(funded, amount) : 0;
  const hasBottomActions = ['FUNDED', 'ACTIVE', 'OVERDUE', 'REPAID', 'CLOSED'].includes(loan.status);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle={`Cập nhật: ${formatDate(updatedAt)}`}
        title="Chi tiết khoản vay"
        onBack={() => router.push('/(app)/(tabs)/loans')}
        rightIcon={RefreshCw}
        onRightPress={resource.reload}
      />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: hasBottomActions ? 120 : 32, alignItems: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <StyledCard
            title="Thông tin chung"
            subtitle={`Mã khoản vay: ${loan.id}`}
            icon={<FileText color={theme.primary} size={iconSizes.lg} />}
          >
            <StyledRow icon={<FileText color="#6B7280" size={iconSizes.lg} />} label="Sản phẩm vay" value={loan.loanProductName || `Sản phẩm #${loan.loanProductId}`} />
            <StyledRow icon={<FileText color="#6B7280" size={iconSizes.lg} />} label="Mục đích vay" value={loan.purpose || 'Vay tiêu dùng'} />
            <MoneyRow label="Số tiền vay gốc" value={loan.amount} currency={currency} />
            <MoneyRow label="Đã huy động" value={loan.fundedAmount} currency={currency} />
            {hasOutstanding && <MoneyRow label="Dư nợ gốc hiện tại" value={loan.outstandingPrincipal} currency={currency} negative />}
            <StyledRow icon={<Calendar color="#6B7280" size={iconSizes.lg} />} label="Kỳ hạn" value={`${loan.termMonths} tháng`} />
            <StyledRow icon={<FileText color="#6B7280" size={iconSizes.lg} />} label="Loại tiền" value={currency} isLast />
          </StyledCard>

          <StyledCard title="Lãi suất và điều khoản" icon={<Repeat2 color={theme.primary} size={iconSizes.lg} />}>
            <StyledRow icon={<TrendingDown color="#6B7280" size={iconSizes.lg} />} label="Lãi suất mỗi kỳ" value={formatRate(loan.acceptedInterestRatePerPeriod)} />
            <StyledRow icon={<TrendingDown color="#6B7280" size={iconSizes.lg} />} label="Lãi suất năm" value={formatRate(loan.annualInterestRate)} />
            <StyledRow icon={<Repeat2 color="#6B7280" size={iconSizes.lg} />} label="Chu kỳ trả nợ" value={formatTerm(loan.productRepaymentFrequencyType)} />
            <StyledRow icon={<Repeat2 color="#6B7280" size={iconSizes.lg} />} label="Phương pháp tính lãi" value={formatMethod(loan.productInterestType)} />
            <StyledRow icon={<Repeat2 color="#6B7280" size={iconSizes.lg} />} label="Phương thức trả nợ" value={formatMethod(loan.productAmortizationType)} />
            <StyledRow icon={<Repeat2 color="#6B7280" size={iconSizes.lg} />} label="Số kỳ dự kiến" value={loan.expectedNumberOfRepayments ? String(loan.expectedNumberOfRepayments) : '—'} />
            <MoneyRow label="Phí nền tảng" value={loan.acceptedPlatformFee} currency={currency} isLast />
          </StyledCard>

          <StyledCard title="Mốc thời gian" icon={<Calendar color={theme.primary} size={iconSizes.lg} />}>
            <DateRow label="Ngày tạo yêu cầu" value={loan.createdAt} />
            <DateRow label="Ngày gửi yêu cầu" value={loan.submittedAt} />
            <DateRow label="Ngày phê duyệt" value={loan.approvedAt} />
            <DateRow label="Ngày dự kiến giải ngân" value={loan.expectedDisbursementDate} />
            <DateRow label="Ngày giải ngân thực tế" value={loan.actualDisbursementDate} />
            <DateRow label="Ngày tất toán" value={loan.settledAt} isLast />
          </StyledCard>

          <StyledCard title="Trạng thái hiện tại" icon={getStatusIcon(loan.status, statusColor)}>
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
                  <AppText style={{ fontWeight: '600' }} variant="caption">{fundingProgress}%</AppText>
                </View>
                <ProgressBar value={fundingProgress} />
                <AppText color="mutedForeground" style={{ marginTop: 8, textAlign: 'right' }} variant="caption">
                  Đã huy động: {formatMoney(funded, currency)} / {formatMoney(amount, currency)}
                </AppText>
              </View>
            )}
          </StyledCard>

          {preview && (
            <StyledCard title="Dự toán đã chấp nhận" subtitle="Không thay thế lịch trả nợ chính thức từ hệ thống lõi" icon={<Banknote color={theme.primary} size={iconSizes.lg} />}>
              <MoneyRow label="Tổng tiền gốc" value={preview.totalPrincipal} currency={currency} />
              <MoneyRow label="Tổng tiền lãi" value={preview.totalInterest} currency={currency} />
              <MoneyRow label="Tổng phí" value={preview.totalFees ?? preview.platformFee} currency={currency} />
              <MoneyRow label="Tổng chi phí" value={preview.totalCost} currency={currency} />
              <MoneyRow label="Tổng phải trả" value={preview.totalRepayment} currency={currency} />
              <StyledRow icon={<Repeat2 color="#6B7280" size={iconSizes.lg} />} label="Số kỳ trả nợ" value={preview.installments?.length ? String(preview.installments.length) : '—'} isLast />
            </StyledCard>
          )}

          {loan.status === 'REJECTED' && loan.rejectionReason && (
            <StyledCard title="Lý do từ chối" icon={<AlertCircle color={theme.destructive} size={iconSizes.lg} />}>
              <AppText style={{ paddingVertical: 12 }}>{loan.rejectionReason}</AppText>
            </StyledCard>
          )}
        </View>
      </ScrollView>

      {hasBottomActions && (
        <View style={{
          position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.surface,
          borderTopWidth: 1, borderTopColor: theme.border, paddingHorizontal: 16, paddingTop: 16,
          paddingBottom: Math.max(insets.bottom, 16), flexDirection: 'row', gap: 12,
          shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.05,
          shadowRadius: 8, elevation: 10,
        }}>
          {loan.status === 'FUNDED' && (
            <AppButton onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)} style={{ flex: 1, minHeight: 48 }}>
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
              <AppButton onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)} style={{ flex: 1, minHeight: 48 }}>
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
      )}
    </View>
  );
}
