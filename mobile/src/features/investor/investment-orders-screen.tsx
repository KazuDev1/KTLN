import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
ChevronRight,
Clock3,
Tag,
UserRound,
} from 'lucide-react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import {
ApiInvestment,
apiErrorMessage,
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useResponsive } from '@/hooks/use-responsive';
import { getGridItemWidth } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { AppPagination } from '@/components/ui/app-pagination';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useI18n } from '@/i18n/i18n-provider';
import type { TranslationKey } from '@/i18n/types';

const PAGE_SIZE = 10;

type FilterTab = 'ALL' | 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'TRANSFERRED' | 'CANCELLED';

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function statusDisplay(status: string, t: Translate) {
  const normalized = (status || '').toUpperCase();
  switch (normalized) {
    case 'CONFIRMED':
      return {
        color: modernBankingColors.primary,
        label: t('ui.investor.confirmed') || 'Chờ giải ngân',
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
      };
    case 'ACTIVE':
      return {
        color: modernBankingColors.success,
        label: t('ui.investor.earningInvestments') || 'Đang hoạt động',
        bg: modernBankingColors.successBackground,
        border: modernBankingColors.border,
      };
    case 'COMPLETED':
      return {
        color: modernBankingColors.success,
        label: t('ui.investor.settledInvestments') || 'Hoàn tất',
        bg: modernBankingColors.successBackground,
        border: modernBankingColors.border,
      };
    case 'TRANSFERRED':
      return {
        color: modernBankingColors.primary,
        label: t('ui.investor.transferred') || 'Đã chuyển nhượng',
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
      };
    case 'CANCELLED':
      return {
        color: modernBankingColors.error,
        label: t('ui.investor.cancelled') || 'Đã hủy / Hoàn tiền',
        bg: modernBankingColors.errorBackground,
        border: modernBankingColors.border,
      };
    default:
      return {
        color: modernBankingColors.primary,
        label: status,
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
      };
  }
}

function orderDate(investment: ApiInvestment, locale: 'en' | 'vi', t: Translate) {
  const value = investment.acceptedAt || investment.createdAt;
  if (!value) return t('ui.common.notAvailable');
  return formatLocaleDateTime(value, locale);
}

export function InvestmentOrdersScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { contentMaxWidth, horizontalPadding, listColumns, width: viewportWidth } = useResponsive();
  const { locale, t } = useI18n();
  const listWidth = Math.min(viewportWidth, contentMaxWidth) - horizontalPadding * 2;
  const tabletCardWidth = listColumns > 1 ? getGridItemWidth(listWidth, listColumns, 10) : undefined;
  const [currentPage, setCurrentPage] = useState(1);
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [statusCounts, setStatusCounts] = useState<Partial<Record<FilterTab, number>>>({});

  useEffect(() => {
    let active = true;
    const tabs: FilterTab[] = ['ALL', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'TRANSFERRED', 'CANCELLED'];
    void Promise.all(tabs.map(async (status) => {
      const result = await financeApi.investmentsPage({ page: 1, limit: 1, status: status === 'ALL' ? undefined : status });
      return [status, result.pagination.totalItems] as const;
    })).then((counts) => {
      if (active) setStatusCounts(Object.fromEntries(counts) as Record<FilterTab, number>);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const resource = useFinanceResource(
    useCallback(
      () =>
        financeApi.investmentsPage({
          page: currentPage,
          limit: PAGE_SIZE,
          status: activeTab === 'ALL' ? undefined : activeTab,
        }),
      [currentPage, activeTab],
    ),
  );

  const investments = resource.data?.items ?? [];
  const totalPages = resource.data?.pagination.totalPages ?? 1;
  const totalCount = resource.data?.pagination.totalItems ?? investments.length;

  const filterTabs: Array<{ key: FilterTab; label: string }> = [
    { key: 'ALL', label: 'Tất cả' },
    { key: 'CONFIRMED', label: 'Chờ giải ngân' },
    { key: 'ACTIVE', label: 'Đang hoạt động' },
    { key: 'COMPLETED', label: 'Hoàn tất' },
    { key: 'TRANSFERRED', label: 'Đã chuyển nhượng' },
    { key: 'CANCELLED', label: 'Đã hủy / Hoàn tiền' },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header chuẩn Main Tab */}
      <GradientHeader
        subtitle="Quản lý và theo dõi các lệnh đầu tư"
        title={locale === 'en' ? 'Investments & Orders' : 'Khoản đầu tư & Lệnh đặt'}
      />

      {/* Dải bộ lọc trạng thái */}
      <View style={[styles.filterTabsBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <ScrollView
          contentContainerStyle={[styles.filterTabsWrap, { paddingHorizontal: horizontalPadding }]}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {filterTabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <TouchableOpacity
                activeOpacity={0.7}
                key={tab.key}
                onPress={() => {
                  setActiveTab(tab.key);
                  setCurrentPage(1);
                }}
                style={[
                  styles.filterTabPill,
                  {
                    backgroundColor: isActive
                      ? theme.primary
                      : theme.input,
                    borderColor: isActive ? theme.primary : theme.border,
                  },
                ]}
              >
                {!isActive && tab.key !== 'ALL' ? (
                  <View
                    style={[
                      styles.filterStatusDot,
                      {
                        backgroundColor:
                          tab.key === 'CONFIRMED' || tab.key === 'TRANSFERRED'
                            ? modernBankingColors.primary
                            : tab.key === 'ACTIVE' || tab.key === 'COMPLETED'
                              ? modernBankingColors.success
                              : modernBankingColors.error,
                      },
                    ]}
                  />
                ) : null}
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.filterTabPillText,
                    {
                      color: isActive ? modernBankingColors.white : theme.foreground,
                      fontWeight: isActive ? '700' : '500',
                    },
                  ]}
                >
                  {tab.label}{' '}
                  <AppText
                    style={{
                      color: isActive ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                      fontWeight: isActive ? '700' : '500',
                      fontSize: 13,
                    }}
                  >
                    ({statusCounts[tab.key] ?? (tab.key === activeTab ? totalCount : '—')})
                  </AppText>
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { alignSelf: 'center', maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding, width: '100%' },
        ]}
        refreshControl={
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={resource.reload}
            progressBackgroundColor={theme.surface}
            refreshing={resource.loading}
            tintColor={theme.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >

        {resource.loading && !resource.data ? <LoadingState label={t('ui.investor.loadingOrders')} /> : null}
        {resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : null}
        {!resource.loading && !resource.error && investments.length === 0 ? (
          <EmptyState
            actionLabel={t('ui.investor.exploreInvestments')}
            message={t('ui.investor.noOrdersMessage')}
            onAction={() => router.push('/marketplace' as Href)}
            title={t('ui.investor.noOrders')}
          />
        ) : null}

        {!resource.error
          ? (
            <View style={listColumns > 1 ? { flexDirection: 'row', flexWrap: 'wrap', gap: 10 } : undefined}>
              {investments.map((investment) => {
              const status = statusDisplay(investment.status, t);
              const loanCode =
                investment.loan?.referenceCode || `#${investment.loanId.slice(-4).toUpperCase()}`;
              const shortLoanCode = `#${(investment.loan?.referenceCode || investment.loanId).slice(-4).toUpperCase()}`;
              const orderCode =
                investment.referenceCode || `#${investment.id.slice(-4).toUpperCase()}`;
              const rawPurpose = investment.loan?.purpose?.trim() || '';
              const isRedundantPurpose =
                !rawPurpose ||
                (investment.loan?.borrowerName &&
                  (rawPurpose.toLowerCase().includes(`khoản vay - ${investment.loan.borrowerName.toLowerCase()}`) ||
                   rawPurpose.toLowerCase().includes(`khoản vay vốn - ${investment.loan.borrowerName.toLowerCase()}`)));
              const purpose =
                (!rawPurpose || isRedundantPurpose)
                  ? (investment.loan?.loanProductName || `Khoản vay ${shortLoanCode}`)
                  : rawPurpose;
              const annualRate = Number(investment.loan?.annualInterestRate || 18).toFixed(1);
              const termMonths = investment.loan?.termMonths || 12;

              return (
                <TouchableOpacity
                  activeOpacity={0.78}
                  key={investment.id}
                  onPress={() => router.push(`/investments/${investment.id}` as Href)}
                  style={[
                    styles.orderItem,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                    tabletCardWidth ? { marginBottom: 0, width: tabletCardWidth } : null,
                  ]}
                >
                  {/* Hàng trên: Tên khoản vay & Badge trạng thái */}
                  <View style={styles.orderTopRow}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <AppText numberOfLines={1} style={[styles.orderTitle, { color: theme.foreground }]}>
                        {purpose}
                      </AppText>
                      <View style={styles.orderMetaRow}>
                        <View style={styles.codeBadge}>
                          <Tag color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={9.5} />
                          <AppText style={[styles.codeText, { color: theme.mutedForeground }]}>
                            {orderCode}
                          </AppText>
                        </View>
                        <AppText style={{ color: theme.mutedForeground, fontSize: 13 }}>·</AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                          <Clock3 color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={9.5} />
                          <AppText color="mutedForeground" style={styles.orderDateText}>
                            {orderDate(investment, locale, t)}
                          </AppText>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: status.bg,
                          borderColor: status.border,
                        },
                      ]}
                    >
                      <AppText
                        numberOfLines={1}
                        style={[styles.statusText, { color: status.color }]}
                      >
                        {status.label}
                      </AppText>
                    </View>
                  </View>

                  {/* Khung 3 thông số tài chính */}
                  <View
                    style={[
                      styles.infoBox,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    <View style={styles.infoCol}>
                      <AppText numberOfLines={1} style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                        SỐ TIỀN ĐẦU TƯ
                      </AppText>
                      <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.infoValueAmount, { color: theme.primary }]}>
                        {formatVnd(Number(investment.amount) || 0, locale)}
                      </AppText>
                    </View>

                    <View style={[styles.infoCol, { alignItems: 'center' }]}>
                      <AppText numberOfLines={1} style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                        LÃI SUẤT
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.infoValue, { color: theme.foreground }]}>
                        {annualRate}%/năm
                      </AppText>
                    </View>

                    <View style={[styles.infoCol, { alignItems: 'flex-end' }]}>
                      <AppText numberOfLines={1} style={[styles.infoLabel, { color: theme.mutedForeground }]}>
                        KỲ HẠN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.infoValue, { color: theme.foreground }]}>
                        {termMonths} {t('home.months')}
                      </AppText>
                    </View>
                  </View>

                  {/* Chân mục: Người vay & Nút chi tiết */}
                  <View style={styles.orderFooterRow}>
                    {investment.loan?.borrowerName ? (
                      <View style={styles.borrowerRow}>
                        <UserRound color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={10} />
                        <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                          {t('ui.investor.borrower')}
                          <AppText style={{ fontSize: 13, fontWeight: '600', color: theme.foreground }}>
                            {investment.loan.borrowerName}
                          </AppText>
                        </AppText>
                      </View>
                    ) : (
                      <View style={{ flex: 1 }} />
                    )}

                    <View
                      style={[
                        styles.detailPill,
                        {
                          backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`,
                          borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : `${theme.primary}35`,
                        },
                      ]}
                    >
                      <AppText style={[styles.detailPillText, { color: theme.primary }]}>
                        {t('ui.investor.detail')}
                      </AppText>
                      <ChevronRight color={theme.primary} size={10} strokeWidth={2.4} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
            </View>
          )
          : null}

        {!resource.error && investments.length > 0 ? (
          <AppPagination
            currentPage={currentPage}
            itemName={t('ui.investor.myOrders').toLowerCase()}
            onPageChange={setCurrentPage}
            pageSize={PAGE_SIZE}
            totalItems={totalCount}
            totalPages={totalPages}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    gap: 0,
    paddingBottom: 0,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
  },

  /* Dải bộ lọc trạng thái */
  filterTabsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  filterTabsBar: {
    paddingTop: 4,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  filterTabPill: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterTabPillText: {
    fontSize: 13,
  },
  filterStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  headerHairline: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },

  /* Dòng đơn hàng Edge-to-Edge */
  orderItem: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: cardLayout.radius,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 12,
    width: '100%',
  },
  orderTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  orderTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  orderMetaRow: {
    flexWrap: 'wrap',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 3,
  },
  codeBadge: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  codeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  orderDateText: {
    fontSize: 13,
  },

  statusBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 19,
  },

  /* Khung thông số 3 cột */
  infoBox: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 2,
  },
  infoValueAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '700',
  },

  orderFooterRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  borrowerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
    flex: 1,
    marginRight: 8,
  },
  borrowerNameText: {
    fontSize: 13,
  },

  detailPill: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  detailPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
