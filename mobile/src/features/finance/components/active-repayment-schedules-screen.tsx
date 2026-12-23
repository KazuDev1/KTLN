import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
RefreshControl,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
AlertCircle,
CalendarClock,
ChevronRight,
CreditCard,
RefreshCw,
} from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import {
apiErrorMessage,
financeApi,
type ApiLoan,
type ScheduleSummary,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

type LoanScheduleItem = {
  loan: ApiLoan;
  schedule: ScheduleSummary | null;
};

const ACTIVE_STATUSES = new Set(['ACTIVE', 'OVERDUE']);

export function ActiveRepaymentSchedulesScreen() {
  const router = useRouter();
  const { locale } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const [items, setItems] = useState<LoanScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const generationRef = useRef(0);

  const loadSchedules = useCallback(async (isRefresh = false) => {
    const generation = ++generationRef.current;
    if (!isRefresh) setLoading(true);
    setError(null);

    try {
      const firstPage = await financeApi.borrowerLoans({ page: 1, limit: 50, servicingOnly: true });
      const remainingPages = Array.from(
        { length: Math.max(0, firstPage.pagination.totalPages - 1) },
        (_, index) => index + 2,
      );
      const additionalPages = await Promise.all(
        remainingPages.map((page) => financeApi.borrowerLoans({ page, limit: 50, servicingOnly: true })),
      );
      const loans = [firstPage, ...additionalPages].flatMap((page) => page.items);
      const activeLoans = loans.filter((loan) => ACTIVE_STATUSES.has(loan.status));
      const schedules = await Promise.allSettled(
        activeLoans.map((loan) => financeApi.scheduleSummary(loan, isRefresh)),
      );

      if (generation !== generationRef.current) return;
      setItems(
        activeLoans.map((loan, index) => ({
          loan,
          schedule: schedules[index].status === 'fulfilled' ? schedules[index].value : null,
        })),
      );
    } catch (loadError) {
      if (generation === generationRef.current) setError(loadError);
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadSchedules(), 0);
    return () => clearTimeout(timer);
  }, [loadSchedules]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadSchedules(true);
  }, [loadSchedules]);

  const totalRemaining = useMemo(
    () => items.reduce(
      (total, item) => total + (item.schedule?.remainingTotal ?? Number(item.loan.outstandingPrincipal ?? 0)),
      0,
    ),
    [items],
  );

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  if (loading && items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader onBack={() => router.back()} title="Các khoản vay đang hoạt động" />
        <View style={styles.center}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={styles.centerText}>Đang tải lịch trả nợ...</AppText>
        </View>
      </View>
    );
  }

  if (error && items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader onBack={() => router.back()} title="Các khoản vay đang hoạt động" />
        <View style={styles.center}>
          <AlertCircle color={theme.destructive} size={38} />
          <AppText style={styles.errorTitle}>Không thể tải lịch trả nợ</AppText>
          <AppText color="mutedForeground" style={styles.errorMessage}>{apiErrorMessage(error)}</AppText>
          <TouchableOpacity onPress={() => void loadSchedules()} style={[styles.retryButton, { backgroundColor: theme.primary }]}>
            <RefreshCw color={modernBankingColors.white} size={14} />
            <AppText style={styles.retryText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        onRightPress={onRefresh}
        rightIcon={RefreshCw}
        title="Các khoản vay đang hoạt động"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={onRefresh}
            progressBackgroundColor={theme.surface}
            refreshing={refreshing}
            tintColor={theme.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >

        <View style={styles.contentWrap}>
          {items.length > 0 ? (
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.summaryTopRow}>
                <AppText color="mutedForeground" style={styles.summaryLabel}>
                  Tổng còn phải trả
                </AppText>
                <AppText color="mutedForeground" style={styles.summaryCount}>
                  {items.length} khoản vay
                </AppText>
              </View>
              <AppText style={[styles.total, { color: theme.primary }]}>
                {formatVnd(totalRemaining, locale)}
              </AppText>
            </View>
          ) : null}

          {items.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <CalendarClock color={theme.mutedForeground} size={36} />
              <AppText style={styles.emptyTitle}>Chưa có lịch trả nợ</AppText>
              <AppText color="mutedForeground" style={styles.emptyText}>
                Bạn hiện không có khoản vay nào đang hoạt động.
              </AppText>
            </View>
          ) : (
            items.map(({ loan, schedule }) => {
              const next = schedule?.nextInstallment;
              const code = loan.referenceCode ? `#${loan.referenceCode}` : `#${loan.id.slice(-6).toUpperCase()}`;
              const overdue = loan.status === 'OVERDUE' || next?.status === 'OVERDUE';
              const accent = overdue ? theme.destructive : theme.primary;
              const remaining = schedule?.remainingTotal ?? Number(loan.outstandingPrincipal ?? loan.amount);

              return (
                <View
                  key={loan.id}
                  style={[
                    styles.sectionBlock,
                    {
                      backgroundColor: theme.surface,
                      borderColor: overdue ? `${theme.destructive}55` : theme.border,
                    },
                  ]}
                >
                  {/* Hàng 1: Tên khoản vay + mã | Trạng thái */}
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleWrap}>
                      <AppText numberOfLines={1} style={[styles.cardTitle, { color: theme.foreground }]}>
                        {loan.loanProductName || loan.purpose || 'Khoản vay'}
                      </AppText>
                      <AppText color="mutedForeground" numberOfLines={1} style={styles.loanCode}>
                        {code}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: overdue
                            ? isDark
                              ? 'rgba(239, 68, 68, 0.12)'
                              : modernBankingColors.errorBackground
                            : isDark
                            ? 'rgba(59, 130, 246, 0.14)'
                            : `${theme.primary}12`,
                          borderColor: overdue
                            ? isDark
                              ? 'rgba(239, 68, 68, 0.30)'
                              : modernBankingColors.border
                            : isDark
                            ? 'rgba(59, 130, 246, 0.30)'
                            : `${theme.primary}30`,
                        },
                      ]}
                    >
                      <AppText
                        numberOfLines={1}
                        style={[
                          styles.badgeText,
                          { color: overdue ? modernBankingColors.error : theme.primary },
                        ]}
                      >
                        {overdue ? 'Quá hạn' : 'Đang vay'}
                      </AppText>
                    </View>
                  </View>

                  {/* Hàng 2: Còn phải trả + Gốc ban đầu | Số tiền */}
                  <View style={[styles.remainingRow, { borderTopColor: dividerColor }]}>
                    <View style={styles.remainingLeft}>
                      <AppText color="mutedForeground" style={styles.remainingLabel}>
                        Còn phải trả
                      </AppText>
                      <AppText color="mutedForeground" numberOfLines={1} style={styles.originalValue}>
                        Gốc ban đầu: {formatVnd(Number(loan.amount), locale)}
                      </AppText>
                    </View>
                    <AppText numberOfLines={1} style={[styles.remainingValue, { color: accent }]}>
                      {formatVnd(remaining, locale)}
                    </AppText>
                  </View>

                  {/* Hàng 3: Kỳ tiếp theo */}
                  <View style={[styles.nextRow, { borderTopColor: dividerColor }]}>
                    <AppText color="mutedForeground" numberOfLines={1} style={styles.nextMetaText}>
                      {next
                        ? `Kỳ tiếp: ${next.installmentNumber}/${schedule?.numberOfRepayments} · ${
                            next.dueDate ? formatLocaleDate(next.dueDate, locale) : '—'
                          }`
                        : 'Chưa có ngày đến hạn'}
                    </AppText>
                    <AppText numberOfLines={1} style={[styles.nextAmount, { color: accent }]}>
                      {next ? formatVnd(next.remainingTotal, locale) : '—'}
                    </AppText>
                  </View>

                  {schedule?.syncedAt && (
                    <AppText color="mutedForeground" style={styles.scheduleWarning}>
                      Cập nhật lúc {new Date(schedule.syncedAt).toLocaleString(locale)}
                    </AppText>
                  )}
                  {!schedule ? (
                    <AppText color="mutedForeground" style={styles.scheduleWarning}>
                      Chưa đồng bộ được lịch chi tiết. Kéo xuống để thử lại.
                    </AppText>
                  ) : null}

                  {/* Hàng 4: Nút thao tác */}
                  <View style={[styles.actions, { borderTopColor: dividerColor }]}>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)}
                      style={[styles.detailButton, { borderColor: theme.border }]}
                    >
                      <AppText
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                        numberOfLines={1}
                        style={[styles.detailText, { color: theme.foreground }]}
                      >
                        Lịch chi tiết
                      </AppText>
                      <ChevronRight color={theme.mutedForeground} size={15} />
                    </TouchableOpacity>

                    {next && next.remainingTotal > 0 ? (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)}
                        style={[styles.payButton, { backgroundColor: accent }]}
                      >
                        <CreditCard color={modernBankingColors.white} size={14} />
                        <AppText
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          numberOfLines={1}
                          style={styles.payText}
                        >
                          Thanh toán
                        </AppText>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    paddingBottom: 28,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: 8,
  },
  sectionBlock: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  centerText: {
    fontSize: 13,
    marginTop: 12,
  },
  errorTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    marginTop: 12,
  },
  errorMessage: {
    fontSize: 13,
    marginTop: 5,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryButton: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
    minHeight: 42,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: {
    color: modernBankingColors.white,
    fontSize: 13.5,
    fontWeight: '700',
    includeFontPadding: false,
  },

  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  summaryCount: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  total: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },

  cardHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 9,
  },
  cardTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  loanCode: {
    fontSize: 12.5,
    marginTop: 1,
  },
  badge: {
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },

  remainingRow: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    paddingTop: 9,
  },
  remainingLeft: {
    flex: 1,
    minWidth: 0,
  },
  remainingLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  originalValue: {
    fontSize: 12,
    marginTop: 2,
  },
  remainingValue: {
    flexShrink: 0,
    fontSize: 17,
    fontWeight: '800',
    includeFontPadding: false,
  },

  nextRow: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 9,
    paddingTop: 8,
  },
  nextMetaText: {
    flex: 1,
    fontSize: 12.5,
    minWidth: 0,
  },
  nextAmount: {
    flexShrink: 0,
    fontSize: 13.5,
    fontWeight: '700',
    includeFontPadding: false,
  },

  scheduleWarning: {
    fontSize: 12,
    marginTop: 6,
  },

  actions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    marginTop: 9,
    paddingTop: 9,
  },
  detailButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 8,
  },
  detailText: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  payButton: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 10,
  },
  payText: {
    color: modernBankingColors.white,
    fontSize: 13.5,
    fontWeight: '700',
    includeFontPadding: false,
  },

  emptyCard: {
    alignItems: 'center',
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 24,
    padding: 24,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    marginTop: 10,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
    textAlign: 'center',
  },
});
