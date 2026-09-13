import { Href, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Clock3, FileText } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { ApiInvestment, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { AppPagination } from '@/components/ui/app-pagination';

const PAGE_SIZE = 10;

function statusDisplay(status: string) {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
    case 'ACTIVE':
      return { color: '#10B981', label: 'Đang đầu tư' };
    case 'COMPLETED':
    case 'REPAID':
    case 'SETTLED':
      return { color: '#3B82F6', label: 'Đã tất toán' };
    case 'FAILED':
    case 'REFUNDED':
      return { color: '#EF4444', label: status.toUpperCase() === 'REFUNDED' ? 'Đã hoàn tiền' : 'Thất bại' };
    default:
      return { color: '#F59E0B', label: 'Đang xử lý' };
  }
}

function orderDate(investment: ApiInvestment) {
  const value = investment.acceptedAt || investment.createdAt;
  if (!value) return 'Chưa có ngày tạo';
  return new Date(value).toLocaleString('vi-VN');
}

export function InvestmentOrdersScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [currentPage, setCurrentPage] = useState(1);
  const resource = useFinanceResource(
    useCallback(
      () => financeApi.investmentsPage({ page: currentPage, limit: PAGE_SIZE }),
      [currentPage],
    ),
  );
  const investments = resource.data?.items ?? [];
  const totalPages = resource.data?.pagination.totalPages ?? 1;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle="Theo dõi các lệnh đầu tư đã tạo"
        title="Khoản đầu tư"
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={(
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={resource.reload}
            refreshing={resource.loading && Boolean(resource.data)}
            tintColor={theme.primary}
          />
        )}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.summaryIcon}>
            <FileText color={theme.primary} size={18} />
          </View>
          <View style={styles.summaryCopy}>
            <AppText style={[styles.summaryTitle, { color: theme.foreground }]}>Lệnh đầu tư của tôi</AppText>
            <AppText color="mutedForeground" style={styles.summarySubtitle}>
              {resource.data?.pagination.totalItems ?? investments.length} lệnh đầu tư đã ghi nhận trên hệ thống
            </AppText>
          </View>
        </View>

        {resource.loading && !resource.data ? <LoadingState label="Đang tải danh sách lệnh đầu tư..." /> : null}
        {resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : null}
        {!resource.loading && !resource.error && investments.length === 0 ? (
          <EmptyState
            message="Các lệnh đầu tư bạn tạo sẽ được hiển thị tại đây."
            title="Chưa có lệnh đầu tư"
            actionLabel="Xem cơ hội đầu tư"
            onAction={() => router.push('/marketplace' as Href)}
          />
        ) : null}

        {!resource.error ? investments.map((investment) => {
          const status = statusDisplay(investment.status);
          const loanCode = investment.loan?.referenceCode || `#${investment.loanId.slice(-4).toUpperCase()}`;
          const purpose = investment.loan?.purpose || '—';

          return (
            <TouchableOpacity
              activeOpacity={0.78}
              key={investment.id}
              onPress={() => router.push(`/investments/${investment.id}` as Href)}
              style={[styles.orderCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={styles.orderHeader}>
                <View style={[styles.orderIcon, { backgroundColor: `${theme.primary}15` }]}>
                  <FileText color={theme.primary} size={16} />
                </View>
                <View style={styles.orderTitleCopy}>
                  <AppText numberOfLines={1} style={[styles.orderTitle, { color: theme.foreground }]}>{purpose}</AppText>
                  <AppText color="mutedForeground" style={styles.orderSubtitle}>{loanCode} · {orderDate(investment)}</AppText>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: `${status.color}15`, borderColor: `${status.color}45` }]}>
                  <AppText
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    numberOfLines={1}
                    style={[styles.statusText, { color: status.color }]}
                  >
                    {status.label}
                  </AppText>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: `${theme.border}80` }]} />
              <View style={styles.orderFooter}>
                <View>
                  <AppText color="mutedForeground" style={styles.amountLabel}>Số tiền đầu tư</AppText>
                  <AppText style={[styles.amountValue, { color: theme.primary }]}>{formatVnd(Number(investment.amount) || 0)}</AppText>
                </View>
                <View style={styles.detailHint}>
                  <Clock3 color={theme.mutedForeground} size={14} />
                  <AppText color="mutedForeground" style={styles.detailHintText}>Xem chi tiết</AppText>
                </View>
              </View>
            </TouchableOpacity>
          );
          }) : null}
        {!resource.error && investments.length > 0 ? (
          <AppPagination
            currentPage={currentPage}
            itemName="lệnh đầu tư"
            onPageChange={setCurrentPage}
            pageSize={PAGE_SIZE}
            totalItems={resource.data?.pagination.totalItems ?? investments.length}
            totalPages={totalPages}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { gap: 10, padding: 12, paddingBottom: 28 },
  summaryCard: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  summaryIcon: { alignItems: 'center', backgroundColor: '#EFF6FF', borderRadius: 9, height: 34, justifyContent: 'center', width: 34 },
  summaryCopy: { flex: 1, gap: 2 },
  summaryTitle: { fontSize: 14, fontWeight: '700' },
  summarySubtitle: { fontSize: 11 },
  orderCard: { borderRadius: 14, borderWidth: 1, padding: 12 },
  orderHeader: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  orderIcon: { alignItems: 'center', borderRadius: 8, height: 32, justifyContent: 'center', width: 32 },
  orderTitleCopy: { flex: 1, gap: 2 },
  orderTitle: { fontSize: 13, fontWeight: '700' },
  orderSubtitle: { fontSize: 10 },
  statusBadge: { alignItems: 'center', borderRadius: 999, borderWidth: 1, flexShrink: 0, minWidth: 88, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { flexShrink: 0, fontSize: 9.5, fontWeight: '700', textAlign: 'center' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  orderFooter: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between' },
  amountLabel: { fontSize: 10 },
  amountValue: { fontSize: 14, fontWeight: '800', marginTop: 2 },
  detailHint: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  detailHintText: { fontSize: 10.5, fontWeight: '600' },
});
