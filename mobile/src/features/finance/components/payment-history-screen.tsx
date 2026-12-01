import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useMemo, useState } from 'react';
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
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  FileText,
  History,
  Info,
  RefreshCw,
  ShieldCheck,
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

  const remainingInstallments = useMemo(() => {
    return Math.max(0, totalInstallments - paidInstallments);
  }, [totalInstallments, paidInstallments]);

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
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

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
        subtitle={`${loanCode} · ${loan.purpose || loan.loanProductName || 'Khoản vay tiêu dùng'}`}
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

        {/* Card Header & Hình thức hoàn tất */}
        <View style={[styles.topSummaryCard, { backgroundColor: theme.surface, borderColor: dividerColor }]}>
          <View style={styles.topCardHeaderRow}>
            <View style={{ flex: 1 }}>
              <AppText style={[styles.loanCodeLabel, { color: theme.mutedForeground }]}>
                MÃ HỢP ĐỒNG
              </AppText>
              <AppText style={[styles.loanCodeText, { color: theme.foreground }]}>
                {loanCode}
              </AppText>
            </View>

            {/* Trạng thái khoản vay */}
            <View
              style={[
                styles.loanStatusBadge,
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
              {isSettledLoan ? (
                <CheckCircle2 color={modernBankingColors.success} size={11} strokeWidth={2.4} />
              ) : (
                <ShieldCheck color={modernBankingColors.primary} size={11} strokeWidth={2.4} />
              )}
              <AppText
                style={[
                  styles.loanStatusText,
                  { color: isSettledLoan ? modernBankingColors.success : modernBankingColors.primary },
                ]}
              >
                {getVietnameseStatus(loan.status)}
              </AppText>
            </View>
          </View>

          {/* Dòng hình thức hoàn tất */}
          <View
            style={[
              styles.completionBanner,
              {
                backgroundColor: isSettledLoan
                  ? (isDark ? 'rgba(16, 185, 129, 0.08)' : modernBankingColors.successBackground)
                  : (isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary),
                borderColor: isSettledLoan
                  ? (isDark ? 'rgba(16, 185, 129, 0.25)' : modernBankingColors.border)
                  : dividerColor,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {isSettledLoan ? (
                <CheckCircle2 color={modernBankingColors.success} size={13} strokeWidth={2.2} />
              ) : (
                <History color={theme.primary} size={13} strokeWidth={2.2} />
              )}
              <AppText style={[styles.completionLabelText, { color: theme.foreground }]}>
                Hình thức hoàn tất:
              </AppText>
            </View>
            <AppText
              style={[
                styles.completionValText,
                { color: isSettledLoan ? modernBankingColors.success : theme.mutedForeground },
              ]}
            >
              {completionText}
            </AppText>
          </View>

          {/* Progress bar */}
          <View style={styles.progressRow}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>
                Tiến độ trả nợ
              </AppText>
              <AppText style={[styles.progressPercent, { color: theme.primary }]}>
                {progressPercent}% ({paidInstallments}/{totalInstallments} kỳ)
              </AppText>
            </View>
            <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(4, progressPercent)}%`, backgroundColor: isSettledLoan ? modernBankingColors.success : theme.primary },
                ]}
              />
            </View>
          </View>

          {/* Grid Summary 5 thông số */}
          <View style={[styles.statsGrid, { borderColor: dividerColor }]}>
            <View style={[styles.statCol, styles.statBorderRight, { borderColor: dividerColor }]}>
              <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>TỔNG SỐ KỲ</AppText>
              <AppText style={[styles.statNumber, { color: theme.foreground }]}>
                {totalInstallments}
              </AppText>
            </View>

            <View style={[styles.statCol, styles.statBorderRight, { borderColor: dividerColor }]}>
              <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>ĐÃ TRẢ</AppText>
              <AppText style={[styles.statNumber, { color: modernBankingColors.success }]}>
                {paidInstallments}
              </AppText>
            </View>

            <View style={styles.statCol}>
              <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>CÒN LẠI</AppText>
              <AppText style={[styles.statNumber, { color: remainingInstallments > 0 ? modernBankingColors.warning : theme.mutedForeground }]}>
                {remainingInstallments}
              </AppText>
            </View>
          </View>

          <View style={[styles.moneyStatsRow, { borderColor: dividerColor }]}>
            <View style={[styles.moneyCol, styles.statBorderRight, { borderColor: dividerColor }]}>
              <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>TỔNG ĐÃ THANH TOÁN</AppText>
              <AppText style={[styles.moneyValueText, { color: modernBankingColors.success }]}>
                {formatVnd(totalPaidAmount, locale)}
              </AppText>
            </View>

            <View style={styles.moneyCol}>
              <AppText style={[styles.statLabel, { color: theme.mutedForeground }]}>TỔNG CÒN PHẢI TRẢ</AppText>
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

        {/* Danh sách từng kỳ dạng card */}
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
              const StatusIcon = statusCfg.icon;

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
                    statusCfg.isHighlighted && styles.cardHighlightGlow,
                  ]}
                >
                  {/* Header của Card: Kỳ số + Badge Trạng thái */}
                  <View style={styles.cardHeaderRow}>
                    <View style={styles.installmentBadgeBox}>
                      <View style={[styles.periodNumberPill, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary }]}>
                        <Calendar color={theme.primary} size={12} />
                        <AppText style={[styles.periodNumberText, { color: theme.foreground }]}>
                          Kỳ {row.installmentNumber}
                        </AppText>
                      </View>
                    </View>

                    {/* Badge trạng thái */}
                    <View
                      style={[
                        styles.statusPillBadge,
                        {
                          backgroundColor: statusCfg.bg,
                          borderColor: statusCfg.border,
                        },
                      ]}
                    >
                      <StatusIcon color={statusCfg.color} size={11} strokeWidth={2.4} />
                      <AppText style={[styles.statusPillText, { color: statusCfg.color }]}>
                        {statusCfg.label}
                      </AppText>
                    </View>
                  </View>

                  {/* Thông tin thời gian */}
                  <View style={[styles.datesBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.02)' : modernBankingColors.surfaceSecondary, borderColor: dividerColor }]}>
                    <View style={styles.dateCol}>
                      <AppText style={[styles.dateLabel, { color: theme.mutedForeground }]}>HẠN THANH TOÁN</AppText>
                      <AppText style={[styles.dateValue, { color: theme.foreground }]}>
                        {formatDate(row.dueDate, locale)}
                      </AppText>
                    </View>

                    <View style={[styles.dateDivider, { backgroundColor: dividerColor }]} />

                    <View style={styles.dateCol}>
                      <AppText style={[styles.dateLabel, { color: theme.mutedForeground }]}>NGÀY TRẢ THỰC TẾ</AppText>
                      <AppText
                        style={[
                          styles.dateValue,
                          {
                            color: row.actualPaidAt
                              ? (statusCfg.isHighlighted && row.daysLate ? modernBankingColors.warning : modernBankingColors.success)
                              : theme.mutedForeground,
                          },
                        ]}
                      >
                        {row.actualPaidAt ? formatDate(row.actualPaidAt, locale) : 'Chưa ghi nhận'}
                      </AppText>
                    </View>
                  </View>

                  {/* Bảng chi tiết gốc & lãi */}
                  <View style={styles.specTableWrap}>
                    <View style={styles.specRow}>
                      <AppText style={[styles.specKey, { color: theme.mutedForeground }]}>Gốc phải trả / đã trả:</AppText>
                      <AppText style={[styles.specVal, { color: theme.foreground }]}>
                        {formatVnd(row.principalDue, locale)} / <AppText style={{ color: modernBankingColors.success, fontWeight: '700' }}>{formatVnd(row.principalPaid, locale)}</AppText>
                      </AppText>
                    </View>
                    <View style={[styles.dashedLine, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.specRow}>
                      <AppText style={[styles.specKey, { color: theme.mutedForeground }]}>Lãi phải trả / đã trả:</AppText>
                      <AppText style={[styles.specVal, { color: theme.foreground }]}>
                        {formatVnd(row.interestDue, locale)} / <AppText style={{ color: modernBankingColors.success, fontWeight: '700' }}>{formatVnd(row.interestPaid, locale)}</AppText>
                      </AppText>
                    </View>
                    <View style={[styles.dashedLine, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.specRow}>
                      <AppText style={[styles.specKey, { color: theme.mutedForeground }]}>Lãi trên gốc quá hạn:</AppText>
                      <AppText
                        style={[
                          styles.specVal,
                          { color: (row.overduePrincipalInterest ?? 0) > 0 ? modernBankingColors.error : theme.foreground },
                        ]}
                      >
                        {row.overduePrincipalInterest != null ? formatVnd(row.overduePrincipalInterest, locale) : '0 đ'}
                      </AppText>
                    </View>
                    <View style={[styles.dashedLine, { borderBottomColor: dashedBorderColor }]} />

                    <View style={styles.specRow}>
                      <AppText style={[styles.specKey, { color: theme.mutedForeground }]}>Lãi chậm trả trên tiền lãi:</AppText>
                      <AppText
                        style={[
                          styles.specVal,
                          { color: (row.lateInterestOnUnpaidInterest ?? 0) > 0 ? modernBankingColors.error : theme.foreground },
                        ]}
                      >
                        {row.lateInterestOnUnpaidInterest != null ? formatVnd(row.lateInterestOnUnpaidInterest, locale) : '0 đ'}
                      </AppText>
                    </View>
                  </View>

                  {/* Footer của Card: Tổng số tiền đã thanh toán */}
                  <View style={[styles.cardFooterWrap, { borderTopColor: dividerColor }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Coins color={row.totalPaid > 0 ? modernBankingColors.success : theme.mutedForeground} size={14} />
                      <AppText style={[styles.footerLabel, { color: theme.mutedForeground }]}>
                        Tổng đã thanh toán:
                      </AppText>
                    </View>
                    <AppText
                      style={[
                        styles.footerAmount,
                        { color: row.totalPaid > 0 ? modernBankingColors.success : theme.mutedForeground },
                      ]}
                    >
                      {formatVnd(row.totalPaid, locale)}
                    </AppText>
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
    paddingTop: 12,
    paddingHorizontal: 12,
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
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* Top Summary Card */
  topSummaryCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  topCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  loanCodeLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  loanCodeText: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  loanStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
  },
  loanStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },

  /* Completion Banner */
  completionBanner: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
    gap: 2,
  },
  completionLabelText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  completionValText: {
    fontSize: 11,
    fontWeight: '600',
    paddingLeft: 19,
  },

  /* Progress Row */
  progressRow: {
    marginBottom: 12,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },

  /* Stats Grid */
  statsGrid: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 8,
    marginBottom: 8,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statBorderRight: {
    borderRightWidth: 1,
  },
  statLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 2,
  },
  statNumber: {
    fontSize: 14,
    fontWeight: '800',
  },

  /* Money Stats Row */
  moneyStatsRow: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 8,
  },
  moneyCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  moneyValueText: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },

  /* Filter Tabs */
  filterTabsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  filterTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterTabText: {
    fontSize: 11,
    fontWeight: '500',
  },

  /* Installment List */
  installmentListSection: {
    gap: 10,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  emptyText: {
    fontSize: 12,
  },

  installmentCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  cardHighlightGlow: {
    shadowColor: modernBankingColors.warning,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  installmentBadgeBox: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  periodNumberPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  periodNumberText: {
    fontSize: 12,
    fontWeight: '800',
  },
  statusPillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },

  /* Dates Box */
  datesBox: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 7,
    marginBottom: 10,
  },
  dateCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDivider: {
    width: 1,
    height: '75%',
    alignSelf: 'center',
  },
  dateLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  dateValue: {
    fontSize: 11,
    fontWeight: '700',
  },

  /* Spec Table */
  specTableWrap: {
    gap: 5,
    marginBottom: 8,
  },
  specRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  specKey: {
    fontSize: 10.5,
  },
  specVal: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  dashedLine: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 2,
  },

  /* Footer */
  cardFooterWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 8,
    marginTop: 2,
  },
  footerLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  footerAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
});
