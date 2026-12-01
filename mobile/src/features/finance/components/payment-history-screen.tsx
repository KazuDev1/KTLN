import { modernBankingColors } from '@/theme/tokens';
import React,{ useCallback, useMemo, useState } from 'react';
import {
RefreshControl,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
AlertCircle,
CheckCircle2,
Clock,
FileText,
Info,
RefreshCw,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import {
IosSpokesSpinner,
SmoothRefreshHeader,
SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import {
apiErrorMessage,
financeApi,
type ApiLoanDetail,
type ApiOfficialRepaymentSchedule,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getVietnameseStatus } from '@/features/finance/components/my-loans-screen';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

type FilterTab = 'ALL' | 'PAID' | 'UNPAID';

function formatDate(value: string | null | undefined, locale: 'en' | 'vi') {
  if (!value) return '—';
  return formatLocaleDate(value, locale);
}

function getInstallmentStatusConfig(status: string, daysLate: number | null, isDark: boolean) {
  if (status === 'PAID_ON_TIME') {
    return {
      label: 'Đã thanh toán đúng hạn',
      badgeText: 'Đúng hạn',
      color: modernBankingColors.success,
      bg: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
      border: isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border,
      icon: CheckCircle2,
      isHighlighted: false,
    };
  }
  if (status === 'PAID_LATE') {
    const latenessText = daysLate != null && daysLate > 0 ? `Trễ ${daysLate} ngày` : 'Thanh toán trễ';
    return {
      label: `Thanh toán trễ${daysLate != null ? ` ${daysLate} ngày` : ''}`,
      badgeText: latenessText,
      color: modernBankingColors.warning,
      bg: isDark ? 'rgba(245, 158, 11, 0.14)' : modernBankingColors.warningBackground,
      border: isDark ? 'rgba(245, 158, 11, 0.35)' : modernBankingColors.border,
      icon: Clock,
      isHighlighted: true,
      highlightColor: modernBankingColors.warning,
    };
  }
  if (status === 'PARTIAL') {
    return {
      label: 'Thanh toán một phần',
      badgeText: 'Một phần',
      color: modernBankingColors.primary,
      bg: isDark ? 'rgba(59, 130, 246, 0.12)' : modernBankingColors.primaryLight,
      border: isDark ? 'rgba(59, 130, 246, 0.3)' : '#BFDBFE',
      icon: Clock,
      isHighlighted: true,
      highlightColor: modernBankingColors.primary,
    };
  }
  if (status === 'OVERDUE') {
    return {
      label: 'Đang quá hạn',
      badgeText: 'Quá hạn',
      color: modernBankingColors.error,
      bg: isDark ? 'rgba(239, 68, 68, 0.14)' : modernBankingColors.errorBackground,
      border: isDark ? 'rgba(239, 68, 68, 0.35)' : modernBankingColors.border,
      icon: AlertCircle,
      isHighlighted: true,
      highlightColor: modernBankingColors.error,
    };
  }
  if (status === 'PAID_DATE_UNKNOWN') {
    return {
      label: 'Đã thanh toán',
      badgeText: 'Đã trả',
      color: modernBankingColors.success,
      bg: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
      border: isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border,
      icon: CheckCircle2,
      isHighlighted: false,
    };
  }
  return {
    label: 'Chưa thanh toán',
    badgeText: 'Chưa trả',
    color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary,
    bg: isDark ? 'rgba(148, 163, 184, 0.1)' : modernBankingColors.surfaceSecondary,
    border: isDark ? 'rgba(148, 163, 184, 0.25)' : modernBankingColors.border,
    icon: Clock,
    isHighlighted: false,
  };
}

export function PaymentHistoryScreen() {
  const router = useRouter();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams<{ loanId?: string | string[]; id?: string | string[] }>();
  const rawLoanId = params.loanId || params.id;
  const loanId = Array.isArray(rawLoanId) ? rawLoanId[0] : rawLoanId;

  const [loan, setLoan] = useState<ApiLoanDetail | null>(null);
  const [schedule, setSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');

  const loadData = useCallback(async (isRefresh = false, isInitial = false) => {
    if (!loanId) {
      setError(new Error('LOAN_ID_REQUIRED'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (!isRefresh && !isInitial) setLoading(true);
    if (!isInitial) setError(null);

    try {
      const [loanDetail] = await Promise.all([
        financeApi.borrowerLoanDetail(loanId),
        isRefresh ? new Promise((resolve) => setTimeout(resolve, 350)) : Promise.resolve(),
      ]);
      const official = ['ACTIVE', 'RESCHEDULED', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loanDetail.status)
        ? await financeApi.officialSchedule(loanId).catch(() => null)
        : null;

      setLoan(loanDetail);
      setSchedule(official);
    } catch (err) {
      if (!isRefresh) setError(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loanId]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      void loadData(false, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadData(true);
  }, [loadData]);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push('/(app)/(tabs)/loans');
    }
  }, [router]);

  // Derived summaries
  const historyList = useMemo(() => loan?.repaymentHistory ?? [], [loan?.repaymentHistory]);

  const totalInstallments = useMemo(() => {
    return (
      loan?.completion?.totalInstallments ??
      historyList.length ??
      loan?.termMonths ??
      0
    );
  }, [loan?.completion?.totalInstallments, historyList.length, loan?.termMonths]);

  const paidInstallments = useMemo(() => {
    if (loan?.completion?.paidInstallments !== undefined) {
      return loan.completion.paidInstallments;
    }
    return historyList.filter((p) => p.paid).length;
  }, [loan?.completion?.paidInstallments, historyList]);

  const totalPaidAmount = useMemo(() => {
    if (schedule?.totalPaid !== undefined && schedule.totalPaid > 0) {
      return schedule.totalPaid;
    }
    return historyList.reduce((acc, row) => acc + (row.totalPaid || 0), 0);
  }, [schedule, historyList]);

  const totalRemainingAmount = useMemo(() => {
    if (['REPAID', 'SETTLED'].includes(loan?.status ?? '')) {
      return 0;
    }
    if (schedule?.remainingTotal !== undefined && schedule.remainingTotal !== null) {
      return schedule.remainingTotal;
    }
    return historyList
      .filter((p) => !p.paid)
      .reduce((acc, row) => {
        const principalLeft = Math.max(0, (row.principalDue || 0) - (row.principalPaid || 0));
        const interestLeft = Math.max(0, (row.interestDue || 0) - (row.interestPaid || 0));
        const overdueP = row.overduePrincipalInterest || 0;
        const lateI = row.lateInterestOnUnpaidInterest || 0;
        return acc + principalLeft + interestLeft + overdueP + lateI;
      }, 0);
  }, [loan?.status, schedule, historyList]);

  const progressPercent = useMemo(() => {
    if (totalInstallments > 0) {
      return Math.min(100, Math.round((paidInstallments / totalInstallments) * 100));
    }
    return 0;
  }, [paidInstallments, totalInstallments]);

  // Filtered list
  const filteredList = useMemo(() => {
    if (activeFilter === 'PAID') {
      return historyList.filter((item) => item.paid);
    }
    if (activeFilter === 'UNPAID') {
      return historyList.filter((item) => !item.paid);
    }
    return historyList;
  }, [historyList, activeFilter]);

  const paidCount = useMemo(() => historyList.filter((item) => item.paid).length, [historyList]);
  const unpaidCount = useMemo(() => historyList.filter((item) => !item.paid).length, [historyList]);

  // Completion description
  const completionText = useMemo(() => {
    if (!loan) return 'Chưa hoàn tất';
    const isSettled = ['REPAID', 'SETTLED'].includes(loan.status);
    if (!isSettled) {
      return 'Chưa hoàn tất (Đang thực hiện lịch trả nợ)';
    }

    const type = loan.completion?.type;
    if (type === 'SCHEDULE_COMPLETED') {
      return `Trả đủ theo lịch (${loan.completion?.paidInstallments ?? paidInstallments}/${loan.completion?.totalInstallments ?? totalInstallments} kỳ)`;
    }
    if (type === 'EARLY_SETTLEMENT') {
      const dateStr = loan.completion?.completedAt ? ` ngày ${formatDate(loan.completion.completedAt, locale)}` : '';
      return `Tất toán trước hạn${dateStr}`;
    }
    if (type === 'MATURITY_FULL_PAYMENT') {
      return 'Hoàn tất tại ngày đáo hạn';
    }
    return 'Đã hoàn tất toàn bộ khoản vay';
  }, [loan, paidInstallments, totalInstallments, locale]);

  const loanCode = loan?.referenceCode || (loan?.id ? `#${loan.id.slice(-4).toUpperCase()}` : '#0000');
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  if (loading && !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={handleBack}
          subtitle="Đang tải dữ liệu thanh toán..."
          title="Lịch sử thanh toán"
        />
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 12 }}>
            Đang tải lịch sử thanh toán...
          </AppText>
        </View>
      </View>
    );
  }

  if (error && !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={handleBack}
          subtitle="Gặp sự cố kết nối"
          title="Lịch sử thanh toán"
        />
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Không thể tải lịch sử thanh toán
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11 }}>
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void loadData()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color={modernBankingColors.white} size={13} />
            <AppText style={styles.retryBtnText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={handleBack}
          subtitle="Không tìm thấy hồ sơ"
          title="Lịch sử thanh toán"
        />
        <View style={styles.centerContainer}>
          <FileText color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Không tìm thấy thông tin khoản vay
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleBack}
            style={[styles.retryBtn, { backgroundColor: theme.primary, marginTop: 14 }]}
          >
            <AppText style={styles.retryBtnText}>Quay lại danh sách</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isSettledLoan = ['REPAID', 'SETTLED'].includes(loan.status);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header chính */}
      <GradientHeader
        onBack={handleBack}
        subtitle={loanCode}
        title="Lịch sử thanh toán"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={onRefresh}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={refreshing}
            tintColor="transparent"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={refreshing} />

        <View style={styles.contentWrap}>
          {/* Card tóm tắt tiến độ */}
          <View style={[styles.topSummaryCard, { backgroundColor: theme.surface, borderColor: dividerColor }]}>
            <View style={styles.topCardHeaderRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <AppText style={[styles.summaryTitle, { color: theme.foreground }]}>
                  Tiến độ ({paidInstallments}/{totalInstallments} kỳ)
                </AppText>
                {isSettledLoan ? (
                  <AppText style={[styles.completionNote, { color: modernBankingColors.success }]}>
                    {completionText}
                  </AppText>
                ) : null}
              </View>

              <View
                style={[
                  styles.statusPillBadge,
                  {
                    backgroundColor: isSettledLoan
                      ? (isDark ? 'rgba(16, 185, 129, 0.14)' : modernBankingColors.successBackground)
                      : (isDark ? 'rgba(59, 130, 246, 0.14)' : modernBankingColors.primaryLight),
                    borderColor: isSettledLoan
                      ? (isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border)
                      : (isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE'),
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.statusPillText,
                    { color: isSettledLoan ? modernBankingColors.success : modernBankingColors.primary },
                  ]}
                >
                  {getVietnameseStatus(loan.status)}
                </AppText>
              </View>
            </View>

            <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(4, progressPercent)}%`, backgroundColor: isSettledLoan ? modernBankingColors.success : theme.primary },
                ]}
              />
            </View>

            <View style={[styles.moneyStatsRow, { borderColor: dividerColor }]}>
              <View style={[styles.moneyCol, styles.statBorderRight, { borderColor: dividerColor }]}>
                <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>ĐÃ TRẢ</AppText>
                <AppText style={[styles.moneyValueText, { color: modernBankingColors.success }]}>
                  {formatVnd(totalPaidAmount, locale)}
                </AppText>
              </View>

              <View style={styles.moneyCol}>
                <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>CÒN LẠI</AppText>
                <AppText style={[styles.moneyValueText, { color: totalRemainingAmount > 0 ? theme.primary : modernBankingColors.success }]}>
                  {formatVnd(totalRemainingAmount, locale)}
                </AppText>
              </View>
            </View>
          </View>

          {/* Filter Tabs */}
          <View style={styles.filterTabsRow}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setActiveFilter('ALL')}
              style={[
                styles.filterTabBtn,
                {
                  backgroundColor: activeFilter === 'ALL' ? theme.primary : (isDark ? 'rgba(255,255,255,0.04)' : theme.surface),
                  borderColor: activeFilter === 'ALL' ? theme.primary : dividerColor,
                },
              ]}
            >
              <AppText
                style={[
                  styles.filterTabText,
                  { color: activeFilter === 'ALL' ? modernBankingColors.white : theme.foreground },
                  activeFilter === 'ALL' && { fontWeight: '700' },
                ]}
              >
                Tất cả ({historyList.length})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setActiveFilter('PAID')}
              style={[
                styles.filterTabBtn,
                {
                  backgroundColor: activeFilter === 'PAID' ? theme.primary : (isDark ? 'rgba(255,255,255,0.04)' : theme.surface),
                  borderColor: activeFilter === 'PAID' ? theme.primary : dividerColor,
                },
              ]}
            >
              <AppText
                style={[
                  styles.filterTabText,
                  { color: activeFilter === 'PAID' ? modernBankingColors.white : theme.foreground },
                  activeFilter === 'PAID' && { fontWeight: '700' },
                ]}
              >
                Đã trả ({paidCount})
              </AppText>
            </TouchableOpacity>

            {unpaidCount > 0 ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setActiveFilter('UNPAID')}
                style={[
                  styles.filterTabBtn,
                  {
                    backgroundColor: activeFilter === 'UNPAID' ? theme.primary : (isDark ? 'rgba(255,255,255,0.04)' : theme.surface),
                    borderColor: activeFilter === 'UNPAID' ? theme.primary : dividerColor,
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.filterTabText,
                    { color: activeFilter === 'UNPAID' ? modernBankingColors.white : theme.foreground },
                    activeFilter === 'UNPAID' && { fontWeight: '700' },
                  ]}
                >
                  Chưa trả ({unpaidCount})
                </AppText>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Danh sách từng kỳ dạng card gọn */}
          <View style={styles.installmentListSection}>
            {filteredList.length === 0 ? (
              <View style={[styles.emptyContainer, { borderColor: dividerColor, backgroundColor: theme.surface }]}>
                <Info color={theme.mutedForeground} size={28} />
                <AppText style={[styles.emptyText, { color: theme.mutedForeground }]}>
                  Không có kỳ thanh toán nào trong mục này.
                </AppText>
              </View>
            ) : (
              filteredList.map((row) => {
                const statusCfg = getInstallmentStatusConfig(row.status, row.daysLate, isDark);
                const mainAmount = row.totalPaid > 0 ? row.totalPaid : row.principalDue + row.interestDue;
                const overdueTotal = (row.overduePrincipalInterest ?? 0) + (row.lateInterestOnUnpaidInterest ?? 0);

                return (
                  <View
                    key={`installment-${row.installmentNumber}`}
                    style={[
                      styles.installmentCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: statusCfg.isHighlighted
                          ? (isDark ? `${statusCfg.highlightColor}60` : `${statusCfg.highlightColor}80`)
                          : dividerColor,
                      },
                    ]}
                  >
                    {/* Dòng 1: Kỳ + Số tiền */}
                    <View style={styles.rowTop}>
                      <AppText style={[styles.rowTitle, { color: theme.foreground }]}>
                        Kỳ {row.installmentNumber}
                      </AppText>
                      <AppText
                        style={[
                          styles.rowAmount,
                          { color: row.paid ? modernBankingColors.success : theme.foreground },
                        ]}
                      >
                        {formatVnd(mainAmount, locale)}
                      </AppText>
                    </View>

                    {/* Dòng 2: Ngày + Trạng thái */}
                    <View style={styles.rowMeta}>
                      <AppText style={[styles.rowMetaText, { color: theme.mutedForeground }]}>
                        Hạn {formatDate(row.dueDate, locale)}
                        {row.actualPaidAt ? ` · Trả ${formatDate(row.actualPaidAt, locale)}` : ''}
                      </AppText>
                      <View
                        style={[
                          styles.statusPillBadge,
                          {
                            backgroundColor: statusCfg.bg,
                            borderColor: statusCfg.border,
                          },
                        ]}
                      >
                        <AppText style={[styles.statusPillText, { color: statusCfg.color }]}>
                          {statusCfg.badgeText}
                        </AppText>
                      </View>
                    </View>

                    {/* Dòng 3: Chi tiết gốc & lãi gọn */}
                    <View style={[styles.rowBreakdown, { borderTopColor: dividerColor }]}>
                      <AppText style={[styles.rowBreakdownText, { color: theme.mutedForeground }]}>
                        Gốc {formatVnd(row.paid ? row.principalPaid : row.principalDue, locale)} · Lãi {formatVnd(row.paid ? row.interestPaid : row.interestDue, locale)}
                      </AppText>
                      {overdueTotal > 0 ? (
                        <AppText style={[styles.rowOverdueText, { color: modernBankingColors.error }]}>
                          Lãi quá hạn: {formatVnd(overdueTotal, locale)}
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </View>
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
    paddingTop: 8,
    paddingHorizontal: 12,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 14,
  },
  retryBtnText: {
    color: modernBankingColors.white,
    fontSize: 13,
    fontWeight: '700',
  },

  /* Top Summary Card */
  topSummaryCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 11,
    marginBottom: 8,
  },
  topCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  completionNote: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 2,
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },

  statBorderRight: {
    borderRightWidth: 1,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 2,
  },

  /* Money Stats Row */
  moneyStatsRow: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
  },
  moneyCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  moneyValueText: {
    fontSize: 16,
    fontWeight: '800',
  },

  /* Filter Tabs */
  filterTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  filterTabBtn: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '500',
  },

  /* Installment List */
  installmentListSection: {
    gap: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
  },

  installmentCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 11,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowAmount: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 5,
  },
  rowMetaText: {
    fontSize: 12.5,
    flexShrink: 1,
  },
  statusPillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rowBreakdown: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingTop: 8,
    gap: 3,
  },
  rowBreakdownText: {
    fontSize: 12.5,
  },
  rowOverdueText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
