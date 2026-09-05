import { Banknote, ChevronRight, Activity, Clock, CheckCircle, AlertCircle } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, RefreshControl, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { StyledCard, StyledRow } from '@/features/finance/components/premium-ui';
import { ApiLoan, ApiLoanListPagination, apiErrorMessage, financeApi } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes, typography } from '@/theme/tokens';

export function getVietnameseStatus(status: string) {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'SUBMITTED': return 'Đã nộp hồ sơ';
    case 'CREDIT_ASSESSMENT': return 'Đang đánh giá';
    case 'APPROVED': return 'Đã phê duyệt';
    case 'REJECTED': return 'Hồ sơ bị từ chối';
    case 'FUNDING': return 'Đang gọi vốn';
    case 'FUNDED': return 'Đã đủ vốn';
    case 'ACTIVE': return 'Đang trả nợ';
    case 'OVERDUE': return 'Quá hạn';
    case 'REPAID':
    case 'CLOSED': return 'Đã tất toán';
    default: return status;
  }
}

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

function LoanSummary({ loan, onPress }: { loan: ApiLoan; onPress?: () => void }) {
  const theme = useTheme();
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  const statusColor = getStatusColor(loan.status, theme);

  return (
    <View style={{ marginBottom: 6, width: '100%' }}>
      <StyledCard
        title={loan.purpose || 'Khoản vay tiêu dùng'}
        subtitle={`Mã hợp đồng: ${loan.id}`}
        icon={
          <Image
            source={require('../../../../assets/illustrations/profile_user_icon.png')}
            style={{ height: 26, width: 26 }}
          />
        }
        onHeaderPress={onPress}
        rightAction={
          <View style={{ padding: 4 }}>
            <ChevronRight color="#6B7280" size={20} />
          </View>
        }
      >
        <StyledRow
          icon={<Banknote color="#6B7280" size={iconSizes.lg} />}
          label="Số tiền vay"
          value={formatVnd(amount)}
          valueStyle={{ fontSize: typography.fontSize.base, fontWeight: '700' }}
        />
        <StyledRow
          icon={<Clock color="#6B7280" size={iconSizes.lg} />}
          label="Kỳ hạn"
          value={`${loan.termMonths} tháng`}
        />
        <StyledRow
          icon={getStatusIcon(loan.status, statusColor)}
          label="Trạng thái"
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
              Đã huy động {formatVnd(funded)}
            </AppText>
          </View>
        )}
      </StyledCard>
    </View>
  );
}

interface MyLoansScreenProps {
  showBack?: boolean;
}

export function MyLoansScreen({ showBack = false }: MyLoansScreenProps) {
  const router = useRouter();
  const theme = useTheme();
  const [items, setItems] = useState<ApiLoan[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingNextPage, setLoadingNextPage] = useState(false);
  const [nextPageError, setNextPageError] = useState<unknown>(null);
  const generationRef = useRef(0);
  const currentPageRef = useRef(0);
  const paginationRef = useRef<ApiLoanListPagination | null>(null);
  const loadingNextPageRef = useRef(false);

  const loadFirstPage = useCallback(async (isRefresh = false) => {
    const generation = ++generationRef.current;
    currentPageRef.current = 0;
    paginationRef.current = null;
    loadingNextPageRef.current = false;
    setLoadingNextPage(false);
    setNextPageError(null);
    setInitialError(null);
    if (!isRefresh) setInitialLoading(true);

    try {
      const response = await financeApi.borrowerLoans({ page: 1, limit: 10 });
      if (generation !== generationRef.current) return;
      setItems(response.items);
      paginationRef.current = response.pagination;
      currentPageRef.current = response.pagination.page;
    } catch (error) {
      if (generation === generationRef.current && !isRefresh) setInitialError(error);
    } finally {
      if (generation === generationRef.current) {
        setInitialLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadFirstPage();
    }, 0);
    return () => clearTimeout(timeout);
  }, [loadFirstPage]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void loadFirstPage(true);
  }, [loadFirstPage]);

  const loadNextPage = useCallback(async () => {
    const currentPagination = paginationRef.current;
    if (loadingNextPageRef.current || !currentPagination?.hasNextPage) return;

    const generation = generationRef.current;
    const nextPage = currentPageRef.current + 1;
    loadingNextPageRef.current = true;
    setLoadingNextPage(true);
    setNextPageError(null);
    try {
      const response = await financeApi.borrowerLoans({ page: nextPage, limit: currentPagination.limit });
      if (generation !== generationRef.current) return;
      setItems((previous) => {
        const knownIds = new Set(previous.map((loan) => loan.id));
        return [...previous, ...response.items.filter((loan) => !knownIds.has(loan.id))];
      });
      paginationRef.current = response.pagination;
      currentPageRef.current = response.pagination.page;
    } catch (error) {
      if (generation === generationRef.current) setNextPageError(error);
    } finally {
      if (generation === generationRef.current) {
        loadingNextPageRef.current = false;
        setLoadingNextPage(false);
      }
    }
  }, []);

  const renderItem = useCallback(({ item }: { item: ApiLoan }) => (
    <View style={{ alignSelf: 'center', width: '100%', maxWidth: 440 }}>
      <LoanSummary loan={item} onPress={() => router.push(`/loans/${item.id}`)} />
    </View>
  ), [router]);

  const listFooter = useCallback(() => {
    if (loadingNextPage) {
      return <View style={{ alignItems: 'center', paddingVertical: 16 }}><ActivityIndicator color={theme.primary} /></View>;
    }
    if (nextPageError) {
      return (
        <View style={{ alignSelf: 'center', alignItems: 'center', paddingVertical: 12, width: '100%', maxWidth: 440 }}>
          <AppText color="mutedForeground" variant="caption">Không thể tải thêm khoản vay.</AppText>
          <AppButton onPress={() => void loadNextPage()} style={{ marginTop: 8, minHeight: 40, paddingHorizontal: 18 }}>
            Thử lại
          </AppButton>
        </View>
      );
    }
    return <View style={{ height: 8 }} />;
  }, [loadNextPage, loadingNextPage, nextPageError, theme.primary]);

  const listEmpty = useCallback(() => (
    <View style={{ alignSelf: 'center', width: '100%', maxWidth: 440 }}>
      <EmptyState
        actionLabel="Đăng ký vay"
        message="Bạn chưa có khoản vay nào."
        onAction={() => router.push('/loans/apply')}
        title="Chưa có khoản vay"
      />
    </View>
  ), [router]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle="Quản lý các khoản vay của bạn"
        title="Khoản vay của tôi"
        onBack={showBack ? () => router.push('/home') : undefined}
      />

      {initialLoading && items.length === 0 ? (
        <LoadingState />
      ) : initialError && items.length === 0 ? (
        <ErrorState message={apiErrorMessage(initialError)} onRetry={() => void loadFirstPage()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(loan) => loan.id}
          renderItem={renderItem}
          onEndReached={() => void loadNextPage()}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 20,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        />
      )}
    </View>
  );
}
