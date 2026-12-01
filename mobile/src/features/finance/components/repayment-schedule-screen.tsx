import { modernBankingColors } from '@/theme/tokens';
import { overdueObligationDisplayRows } from '../utils/overdue-obligation-display';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Layers,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/components/navigation/app-header';
import {
  apiErrorMessage,
  financeApi,
  type ApiOfficialRepaymentInstallment,
  type ApiOfficialRepaymentSchedule,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getOverdueTypeLabel, getRepaymentStatusLabel } from '@/features/finance/utils/overdue';
import { FinancialExplanationSheet, type FinancialExplanationLine } from '@/features/finance/components/financial-explanation-sheet';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

type FilterTab = 'ALL' | 'UNPAID' | 'PAID';

function getStatusConfig(status: ApiOfficialRepaymentInstallment['status'], isDark: boolean) {
  switch (status) {
    case 'PAID':
      return {
        label: 'Đã thanh toán',
        color: modernBankingColors.success,
        bg: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
        border: isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border,
      };
    case 'OVERDUE':
      return {
        label: 'Quá hạn',
        color: modernBankingColors.error,
        bg: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
        border: isDark ? 'rgba(239, 68, 68, 0.3)' : modernBankingColors.border,
      };
    case 'DUE':
      return {
        label: 'Đến hạn',
        color: modernBankingColors.warning,
        bg: isDark ? 'rgba(245, 158, 11, 0.12)' : modernBankingColors.warningBackground,
        border: isDark ? 'rgba(245, 158, 11, 0.3)' : modernBankingColors.border,
      };
    case 'PENDING':
    default:
      return {
        label: 'Chưa đến hạn',
        color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary,
        bg: isDark ? 'rgba(148, 163, 184, 0.1)' : modernBankingColors.surfaceSecondary,
        border: isDark ? 'rgba(148, 163, 184, 0.25)' : modernBankingColors.border,
      };
  }
}

export function RepaymentScheduleScreen() {
  const router = useRouter();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams<{ loanId?: string | string[]; id?: string | string[] }>();
  const rawLoanId = params.loanId || params.id;
  const loanId = Array.isArray(rawLoanId) ? rawLoanId[0] : rawLoanId;

  const [schedule, setSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const generationRef = useRef(0);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else if (loanId) {
      router.push(`/loans/${loanId}`);
    } else {
      router.push('/(app)/(tabs)/loans');
    }
  }, [router, loanId]);

  const fetchSchedule = useCallback(
    async (isRefresh = false, isInitial = false) => {
      if (!loanId) {
        setError(new Error('LOAN_ID_REQUIRED'));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const gen = ++generationRef.current;
      if (!isRefresh && !isInitial) setLoading(true);
      if (!isInitial) setError(null);

      try {
        const [data] = await Promise.all([
          financeApi.officialSchedule(loanId),
          isRefresh ? new Promise((resolve) => setTimeout(resolve, 400)) : Promise.resolve(),
        ]);
        if (gen !== generationRef.current) return;
        setSchedule(data);
      } catch (err) {
        if (gen === generationRef.current) {
          setError(err);
        }
      } finally {
        if (gen === generationRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [loanId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSchedule(false, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchSchedule]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchSchedule(true);
  }, [fetchSchedule]);

  const handleMakePayment = useCallback(() => {
    if (!loanId) return;
    router.push(`/loans/make-payment?loanId=${loanId}`);
  }, [loanId, router]);

  const paidCount = useMemo(() => {
    if (!schedule?.installments) return 0;
    return schedule.installments.filter((item) => item.status === 'PAID').length;
  }, [schedule]);

  const unpaidCount = useMemo(() => {
    if (!schedule?.installments) return 0;
    return schedule.installments.filter((item) => item.status !== 'PAID').length;
  }, [schedule]);

  const filteredInstallments = useMemo(() => {
    if (!schedule?.installments) return [];
    if (activeTab === 'PAID') {
      return schedule.installments.filter((item) => item.status === 'PAID');
    }
    if (activeTab === 'UNPAID') {
      return schedule.installments.filter((item) => item.status !== 'PAID');
    }
    return schedule.installments;
  }, [schedule, activeTab]);

  const progressPercent = useMemo(() => {
    return schedule?.paymentProgressPercent ?? 0;
  }, [schedule]);

  const paidAmount = useMemo(() => {
    return schedule?.totalPaid ?? 0;
  }, [schedule]);

  // ==================== LOADING STATE ====================
  if (loading && !schedule) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Đang tải lịch trả nợ..."
          title="Lịch trả nợ"
        />
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 12 }}>
            Đang cập nhật lịch trả nợ...
          </AppText>
        </View>
      </View>
    );
  }

  // ==================== ERROR STATE ====================
  if (error && !schedule) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Gặp sự cố kết nối"
          title="Lịch trả nợ"
        />
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Không thể tải lịch trả nợ
          </AppText>
          <AppText
            color="mutedForeground"
            style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11 }}
          >
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void fetchSchedule()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color={modernBankingColors.white} size={13} />
            <AppText style={styles.retryBtnText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!schedule) {
    return null;
  }

  const next = schedule.nextInstallment;
  const overdueDays = Math.max(0, Number(schedule.overdueDays) || 0);
  const remainingOverdueCharges = Math.max(0, Number(schedule.remainingOverdueCharges) || 0);
  const unpostedOverdueCharges = Math.max(0, Number(schedule.unpostedOverdueCharges) || 0);
  const isAllPaid = (schedule.remainingTotal <= 0 || !next) && remainingOverdueCharges <= 0;
  const hasPendingOrDuePayment = next && next.remainingTotal > 0;
  const isDefaulted = schedule.repaymentStatus === 'DEFAULTED';
  const overdueLabel = getOverdueTypeLabel(schedule.overdueType) ??
    getRepaymentStatusLabel(schedule.overdueTier ?? schedule.repaymentStatus);
  const outstandingPrincipal = schedule.fineractOutstanding?.principal ?? schedule.actualOutstandingPrincipal ?? schedule.remainingPrincipal;
  const outstandingInterest = schedule.fineractOutstanding?.interest ?? schedule.remainingInterest;
  const outstandingFees = schedule.fineractOutstanding?.fees ?? schedule.remainingFees;
  const outstandingPenalties = schedule.fineractOutstanding?.penalties ?? schedule.remainingPenalties;
  const currentBalanceTotal = schedule.fineractOutstanding?.total ?? schedule.remainingTotal;
  const currentBalanceLines: FinancialExplanationLine[] = [
    ...(outstandingPrincipal > 0 ? [{ label: 'Gốc còn lại', amount: outstandingPrincipal }] : []),
    ...(outstandingInterest !== null && outstandingInterest > 0 ? [{ label: 'Lãi còn lại', amount: outstandingInterest }] : []),
    ...(outstandingFees !== null && outstandingFees > 0 ? [{ label: 'Phí còn nợ', amount: outstandingFees }] : []),
    ...(outstandingPenalties !== null && outstandingPenalties > 0 ? [{ label: 'Khoản quá hạn còn nợ', amount: outstandingPenalties }] : []),
    { label: 'Tổng nghĩa vụ còn lại', amount: currentBalanceTotal },
  ];
  const overduePenaltyLines: FinancialExplanationLine[] = [
    ...((schedule.overdueBreakdown?.penaltyBaseAmount ?? 0) > 0
      ? [{ label: 'Tổng cơ sở gốc và lãi áp dụng', amount: schedule.overdueBreakdown?.penaltyBaseAmount ?? 0 }]
      : []),
    ...((schedule.overdueBreakdown?.annualOverduePrincipalRate ?? 0) > 0
      ? [{ label: 'Lãi suất quá hạn theo năm', detail: `${(((schedule.overdueBreakdown?.annualOverduePrincipalRate ?? 0) * 100)).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 2 })}%` }]
      : []),
    ...(overdueDays > 0 ? [{ label: 'Số ngày quá hạn sau ân hạn nội bộ', detail: String(overdueDays) }] : []),
    ...((schedule.overdueBreakdown?.overduePrincipalInterest ?? 0) > 0
      ? [{ label: 'Lãi trên dư nợ gốc quá hạn (lũy kế)', amount: schedule.overdueBreakdown?.overduePrincipalInterest ?? 0 }]
      : []),
    ...((schedule.overdueBreakdown?.lateInterestOnUnpaidInterest ?? 0) > 0
      ? [{ label: 'Lãi chậm trả trên tiền lãi (lũy kế)', amount: schedule.overdueBreakdown?.lateInterestOnUnpaidInterest ?? 0 }]
      : []),
    ...((schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0) > 0
      ? [{ label: 'Khoản quá hạn đã ghi nhận', amount: schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0 }]
      : []),
  ];

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        rightIcon={X}
        onRightPress={handleBack}
        title="Lịch trả nợ"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: hasPendingOrDuePayment ? 110 : 36 },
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
          {(isDefaulted || overdueDays > 0 || remainingOverdueCharges > 0) ? (
            <View style={{ marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: modernBankingColors.border, backgroundColor: isDark ? 'rgba(239, 68, 68, 0.10)' : modernBankingColors.errorBackground }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <AlertCircle color={modernBankingColors.error} size={16} />
                <AppText style={{ color: modernBankingColors.error, fontSize: 13, fontWeight: '700' }}>
                  {isDefaulted ? 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống' : overdueLabel ?? 'Khoản vay quá hạn'}
                </AppText>
              </View>
              {overdueDays > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 7 }}>Quá hạn {overdueDays} ngày.</AppText> : null}
              {(schedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Lãi kỳ đến hạn chưa trả: {formatVnd(schedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0, locale)}</AppText> : null}
              {overdueObligationDisplayRows(schedule.obligation).map(row => <AppText key={row.label} style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>{row.label}: {formatVnd(row.amount, locale)}</AppText>)}
              {(schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Khoản quá hạn đã ghi nhận: {formatVnd(schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0, locale)}</AppText> : null}
              {unpostedOverdueCharges > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Khoản quá hạn đang được xác nhận: {formatVnd(unpostedOverdueCharges, locale)}</AppText> : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 10.5, lineHeight: 16, marginTop: 6 }}>
                {isDefaulted
                  ? schedule.overduePolicy
                    ? `Nợ xấu theo chính sách hệ thống không làm mất nghĩa vụ trả nợ. Lãi trong hạn ${schedule.overduePolicy.stopNormalInterestAtDefault ? 'đã dừng' : 'vẫn phát sinh'}; lãi và nghĩa vụ quá hạn ${schedule.overduePolicy.stopPenaltyAtDefault ? 'đã dừng' : 'vẫn phát sinh'}.`
                    : 'Nợ xấu theo chính sách hệ thống không làm mất nghĩa vụ trả nợ. Nghĩa vụ thanh toán vẫn còn.'
                  : unpostedOverdueCharges > 0
                    ? 'Khoản quá hạn đang được xác nhận và có thể chưa nằm trong số tiền kỳ này.'
                    : 'Khoản quá hạn đã ghi nhận được tính vào nghĩa vụ thanh toán.'}
              </AppText>
              {schedule.overdueBreakdown ? (
                <FinancialExplanationSheet
                  locale={locale}
                  title="Lãi và nghĩa vụ quá hạn"
                  formulaLines={['Lãi trên gốc quá hạn = Dư nợ gốc áp dụng × Lãi suất trên gốc quá hạn × Số ngày áp dụng / 365', 'Lãi chậm trả trên tiền lãi = Lãi đến hạn chưa trả × Tỷ lệ lãi chậm trả × Số ngày áp dụng / 365']}
                  lines={overduePenaltyLines}
                  buttonLabel="Xem cách tính lãi và nghĩa vụ quá hạn"
                />
              ) : null}
            </View>
          ) : null}
          {/* ==================== PHẦN 1: TỔNG QUAN NGHĨA VỤ TRẢ NỢ ==================== */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    {
                      backgroundColor: isDark
                        ? 'rgba(245, 158, 11, 0.12)'
                        : `${theme.primary}15`,
                    },
                  ]}
                >
                  <ReceiptText color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText numberOfLines={1} style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Tổng quan nghĩa vụ trả nợ
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    {schedule.repaymentType === 'BULLET'
                      ? 'Thanh toán một lần'
                      : 'Trả góp định kỳ'}
                  </AppText>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border,
                  },
                ]}
              >
                <ShieldCheck color={modernBankingColors.success} size={10} />
                <AppText style={[styles.statusBadgeText, { color: modernBankingColors.success }]}>
                  Lịch đã cập nhật
                </AppText>
              </View>
            </View>

            {/* Amount display */}
            <View style={styles.amountDisplaySection}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                TỔNG DƯ NỢ CÒN LẠI PHẢI TRẢ
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(schedule.remainingTotal, locale)}
              </AppText>
              <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
                Tổng nghĩa vụ toàn bộ kỳ: {formatVnd(schedule.totalRepayment, locale)}
              </AppText>
            </View>

            {/* Progress Bar */}
            <View
              style={[
                styles.progressCard,
                {
                  backgroundColor: isDark
                    ? 'rgba(245, 158, 11, 0.08)'
                    : `${theme.primary}08`,
                  borderColor: isDark
                    ? 'rgba(245, 158, 11, 0.2)'
                    : `${theme.primary}20`,
                },
              ]}
            >
              <View style={styles.progressHeaderRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Zap color={theme.primary} fill={theme.primary} size={11} />
                  <AppText style={[styles.progressLabel, { color: theme.foreground }]}>
                    Tiến độ hoàn thành nghĩa vụ ({paidCount}/{schedule.numberOfRepayments} kỳ)
                  </AppText>
                </View>
                <AppText style={[styles.progressPercentText, { color: theme.primary }]}>
                  {progressPercent}%
                </AppText>
              </View>

              <View
                style={[
                  styles.progressBarTrack,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border },
                ]}
              >
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${Math.max(3, progressPercent)}%`,
                      backgroundColor: progressPercent === 100 ? modernBankingColors.success : theme.primary,
                    },
                  ]}
                />
              </View>

              <View style={styles.progressSubRow}>
                <AppText style={[styles.progressSubText, { color: theme.mutedForeground }]}>
                  Đã trả:{' '}
                  <AppText style={{ fontWeight: '700', color: theme.foreground, fontSize: 9.5 }}>
                    {formatVnd(paidAmount, locale)}
                  </AppText>
                </AppText>
                <AppText style={[styles.progressSubText, { color: theme.mutedForeground }]}>
                  Còn lại: {formatVnd(schedule.remainingTotal, locale)}
                </AppText>
              </View>
            </View>

            {/* Metrics Strip */}
            <View
              style={[
                styles.metricsStrip,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                  borderColor: dividerColor,
                },
              ]}
            >
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  GỐC THỰC TẾ CÒN LẠI
                </AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {formatVnd(outstandingPrincipal, locale)}
                </AppText>
                <AppText style={[styles.metricSub, { color: theme.mutedForeground }]}>
                  Theo lịch: {formatVnd(schedule.remainingPrincipal, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  LÃI CÒN LẠI THEO LỊCH
                </AppText>
                <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>
                  {formatVnd(schedule.remainingInterest, locale)}
                </AppText>
                <AppText style={[styles.metricSub, { color: theme.mutedForeground }]}>
                  Tổng lãi dự kiến: {formatVnd(schedule.totalInterest, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  PHÍ CÒN LẠI
                </AppText>
                <AppText
                  style={[
                    styles.metricVal,
                    {
                      color:
                        schedule.remainingFees > 0
                          ? modernBankingColors.error
                          : theme.mutedForeground,
                    },
                  ]}
                >
                  {formatVnd(schedule.fineractOutstanding?.fees ?? schedule.remainingFees, locale)}
                </AppText>
                <AppText style={[styles.metricSub, { color: theme.mutedForeground }]}>
                  {outstandingPenalties > 0
                    ? `Khoản quá hạn còn lại: ${formatVnd(outstandingPenalties, locale)}`
                    : 'Không có lãi và nghĩa vụ quá hạn'}
                </AppText>
              </View>
            </View>
            <FinancialExplanationSheet
              locale={locale}
              title="Các khoản còn lại"
              formulaLines={[
                'Tổng nghĩa vụ còn lại = Gốc + Lãi + Phí + Khoản quá hạn',
                `Tổng nghĩa vụ còn lại = ${formatVnd(currentBalanceTotal, locale)}`,
              ]}
              lines={currentBalanceLines}
              buttonLabel="Cách hiểu các khoản còn lại"
            />
          </View>

          {/* ==================== PHẦN 2: CARD NỔI BẬT - KỲ THANH TOÁN TIẾP THEO ==================== */}
          {next ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View
                    style={[
                      styles.iconSquare,
                      {
                        backgroundColor:
                          next.status === 'OVERDUE'
                            ? 'rgba(239, 68, 68, 0.12)'
                            : isDark
                            ? 'rgba(245, 158, 11, 0.12)'
                            : `${theme.primary}15`,
                      },
                    ]}
                  >
                    <CalendarClock
                      color={next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary}
                      size={15}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                      Kỳ thanh toán tiếp theo
                    </AppText>
                    <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                      Kỳ {next.installmentNumber} trên tổng số {schedule.numberOfRepayments} kỳ
                    </AppText>
                  </View>
                </View>

                {(() => {
                  const cfg = getStatusConfig(next.status, isDark);
                  return (
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: cfg.bg, borderColor: cfg.border },
                      ]}
                    >
                      <AppText style={[styles.statusBadgeText, { color: cfg.color }]}>
                        {cfg.label}
                      </AppText>
                    </View>
                  );
                })()}
              </View>

              {/* Next installment container */}
              <View
                style={[
                  styles.highlightBox,
                  {
                    backgroundColor:
                      next.status === 'OVERDUE'
                        ? isDark
                          ? 'rgba(239, 68, 68, 0.08)'
                          : modernBankingColors.errorBackground
                        : isDark
                        ? 'rgba(245, 158, 11, 0.08)'
                        : modernBankingColors.warningBackground,
                    borderColor:
                      next.status === 'OVERDUE'
                        ? isDark
                          ? 'rgba(239, 68, 68, 0.28)'
                          : modernBankingColors.border
                        : isDark
                        ? 'rgba(245, 158, 11, 0.25)'
                        : modernBankingColors.border,
                  },
                ]}
              >
                {/* Due Date row */}
                <View style={styles.highlightHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Clock
                      color={next.status === 'OVERDUE' ? modernBankingColors.error : theme.mutedForeground}
                      size={13}
                    />
                    <AppText style={[styles.highlightSubText, { color: theme.mutedForeground }]}>
                      Hạn thanh toán:{' '}
                      <AppText
                        style={{
                          fontWeight: '700',
                          color: next.status === 'OVERDUE' ? modernBankingColors.error : theme.foreground,
                          fontSize: 11,
                        }}
                      >
                        {next.dueDate ? formatLocaleDate(next.dueDate, locale) : '—'}
                      </AppText>
                    </AppText>
                  </View>
                </View>

                {/* Amount */}
                <View style={styles.highlightAmountSection}>
                  <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                    SỐ TIỀN CẦN THANH TOÁN KỲ NÀY
                  </AppText>
                  <AppText
                    style={[
                      styles.highlightBigAmount,
                      { color: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary },
                    ]}
                  >
                    {formatVnd(next.remainingTotal, locale)}
                  </AppText>
                </View>

                {/* Breakdown List */}
                <View style={styles.detailList}>
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                      Gốc kỳ còn lại:
                    </AppText>
                    <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                      {formatVnd(next.principalRemaining ?? next.principalDue, locale)}
                    </AppText>
                  </View>
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                      Lãi kỳ còn lại:
                    </AppText>
                    <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                      {formatVnd(next.interestRemaining ?? next.interestDue, locale)}
                    </AppText>
                  </View>

                  {(next.feesRemaining ?? next.feesDue) > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                          Phí dịch vụ:
                        </AppText>
                        <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                          {formatVnd(next.feesRemaining ?? next.feesDue, locale)}
                        </AppText>
                      </View>
                    </>
                  ) : null}

                  {(next.penaltyRemaining ?? next.penaltyDue) > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: modernBankingColors.error }]}>
                          Khoản quá hạn:
                        </AppText>
                        <AppText style={[styles.detailVal, { color: modernBankingColors.error, fontWeight: '700' }]}>
                          +{formatVnd(next.penaltyRemaining ?? next.penaltyDue, locale)}
                        </AppText>
                      </View>
                    </>
                  ) : null}

                  {(next.overdueDays ?? 0) > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: modernBankingColors.error }]}>Số ngày quá hạn:</AppText>
                        <AppText style={[styles.detailVal, { color: modernBankingColors.error }]}>{next.overdueDays} ngày</AppText>
                      </View>
                    </>
                  ) : null}

                  {(next.unpostedOverdueCharges ?? 0) > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      {(next.overduePrincipalInterest ?? 0) > 0 ? (
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: modernBankingColors.error }]}>Lãi trên dư nợ gốc quá hạn (lũy kế):</AppText>
                          <AppText style={[styles.detailVal, { color: modernBankingColors.error }]}>{formatVnd(next.overduePrincipalInterest ?? 0, locale)}</AppText>
                        </View>
                      ) : null}
                      {(next.lateInterestOnUnpaidInterest ?? 0) > 0 ? (
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: modernBankingColors.error }]}>Lãi chậm trả trên tiền lãi (lũy kế):</AppText>
                          <AppText style={[styles.detailVal, { color: modernBankingColors.error }]}>{formatVnd(next.lateInterestOnUnpaidInterest ?? 0, locale)}</AppText>
                        </View>
                      ) : null}
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: modernBankingColors.error, fontWeight: '700' }]}>Khoản quá hạn chờ ghi nhận:</AppText>
                        <AppText style={[styles.detailVal, { color: modernBankingColors.error, fontWeight: '700' }]}>{formatVnd(next.unpostedOverdueCharges ?? 0, locale)}</AppText>
                      </View>
                    </>
                  ) : null}

                  {next.totalPaid > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: modernBankingColors.success }]}>
                          Đã thanh toán trước:
                        </AppText>
                        <AppText style={[styles.detailVal, { color: modernBankingColors.success, fontWeight: '700' }]}>
                          -{formatVnd(next.totalPaid, locale)}
                        </AppText>
                      </View>
                    </>
                  ) : null}
                </View>

                {/* Inline CTA Button */}
                {next.remainingTotal > 0 ? (
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={handleMakePayment}
                    style={[
                      styles.cardPayBtn,
                      {
                        backgroundColor: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary,
                      },
                    ]}
                  >
                    <CreditCard color={modernBankingColors.white} size={14} />
                    <AppText style={styles.cardPayBtnText}>
                      Thanh toán kỳ này ({formatVnd(next.remainingTotal, locale)})
                    </AppText>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : isAllPaid ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
              <View
                style={[
                  styles.allPaidBox,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.1)' : modernBankingColors.successBackground,
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : modernBankingColors.border,
                  },
                ]}
              >
                <CheckCircle2 color={modernBankingColors.success} size={24} />
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.allPaidTitle, { color: modernBankingColors.success }]}>
                    Đã hoàn tất toàn bộ nghĩa vụ trả nợ
                  </AppText>
                  <AppText style={[styles.allPaidDesc, { color: isDark ? '#A7F3D0' : modernBankingColors.success }]}>
                    Khoản vay này đã được thanh toán toàn bộ. Không còn kỳ trả nợ nào tồn đọng.
                  </AppText>
                </View>
              </View>
            </View>
          ) : null}

          {/* ==================== PHẦN 3: DANH SÁCH CHI TIẾT TẤT CẢ KỲ ==================== */}
          <View style={[styles.sectionBlock, { borderBottomColor: 'transparent', paddingBottom: 24 }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    {
                      backgroundColor: isDark
                        ? 'rgba(245, 158, 11, 0.12)'
                        : `${theme.primary}15`,
                    },
                  ]}
                >
                  <Layers color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Danh sách các kỳ trả nợ
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    {schedule.numberOfRepayments} kỳ thanh toán định kỳ
                  </AppText>
                </View>
              </View>
            </View>

            {/* Filter Tabs (Segmented control) */}
            <View
              style={[
                styles.tabStrip,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
                  borderColor: dividerColor,
                },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setActiveTab('ALL')}
                style={[
                  styles.tabItem,
                  activeTab === 'ALL' && [
                    styles.tabItemActive,
                    { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : modernBankingColors.surface },
                  ],
                ]}
              >
                <AppText
                  style={[
                    styles.tabItemText,
                    {
                      color: activeTab === 'ALL' ? theme.foreground : theme.mutedForeground,
                      fontWeight: activeTab === 'ALL' ? '700' : '500',
                    },
                  ]}
                >
                  Tất cả ({schedule.numberOfRepayments})
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setActiveTab('UNPAID')}
                style={[
                  styles.tabItem,
                  activeTab === 'UNPAID' && [
                    styles.tabItemActive,
                    { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : modernBankingColors.surface },
                  ],
                ]}
              >
                <AppText
                  style={[
                    styles.tabItemText,
                    {
                      color: activeTab === 'UNPAID' ? theme.foreground : theme.mutedForeground,
                      fontWeight: activeTab === 'UNPAID' ? '700' : '500',
                    },
                  ]}
                >
                  Chưa trả ({unpaidCount})
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setActiveTab('PAID')}
                style={[
                  styles.tabItem,
                  activeTab === 'PAID' && [
                    styles.tabItemActive,
                    { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : modernBankingColors.surface },
                  ],
                ]}
              >
                <AppText
                  style={[
                    styles.tabItemText,
                    {
                      color: activeTab === 'PAID' ? theme.foreground : theme.mutedForeground,
                      fontWeight: activeTab === 'PAID' ? '700' : '500',
                    },
                  ]}
                >
                  Đã trả ({paidCount})
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Installments List */}
            {filteredInstallments.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)',
                    borderColor: dividerColor,
                  },
                ]}
              >
                <AppText style={[styles.emptyCardText, { color: theme.mutedForeground }]}>
                  Không có kỳ trả nợ nào trong mục này.
                </AppText>
              </View>
            ) : (
              filteredInstallments.map((installment) => {
                const statusCfg = getStatusConfig(installment.status, isDark);
                const isCurrent = next?.installmentNumber === installment.installmentNumber;

                return (
                  <View
                    key={installment.installmentNumber}
                    style={[
                      styles.installmentRowCard,
                      {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.025)'
                          : 'rgba(0,0,0,0.015)',
                        borderColor: isCurrent
                          ? installment.status === 'OVERDUE'
                            ? modernBankingColors.error
                            : isDark
                            ? 'rgba(245, 158, 11, 0.4)'
                            : `${theme.primary}60`
                          : dividerColor,
                      },
                      isCurrent && { borderWidth: 1.5 },
                    ]}
                  >
                    {/* Top Row: Installment Number & Status Badge */}
                    <View style={styles.installmentTopRow}>
                      <View style={styles.installmentHeaderLeft}>
                        <View
                          style={[
                            styles.installmentNumPill,
                            {
                              backgroundColor: isCurrent
                                ? `${theme.primary}20`
                                : isDark
                                ? 'rgba(255,255,255,0.08)'
                                : modernBankingColors.surfaceSecondary,
                            },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.installmentNumText,
                              { color: isCurrent ? theme.primary : theme.foreground },
                            ]}
                          >
                            Kỳ {installment.installmentNumber}
                          </AppText>
                        </View>

                        {installment.dueDate ? (
                          <View style={styles.dueDateInline}>
                            <Calendar color={theme.mutedForeground} size={11} />
                            <AppText
                              style={[
                                styles.dueDateInlineText,
                                { color: theme.mutedForeground },
                              ]}
                            >
                              {formatLocaleDate(installment.dueDate, locale)}
                            </AppText>
                          </View>
                        ) : null}

                        {isCurrent ? (
                          <View
                            style={[
                              styles.currentTag,
                              { backgroundColor: `${theme.primary}18` },
                            ]}
                          >
                            <AppText style={[styles.currentTagText, { color: theme.primary }]}>
                              HIỆN TẠI
                            </AppText>
                          </View>
                        ) : null}
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: statusCfg.bg,
                            borderColor: statusCfg.border,
                          },
                        ]}
                      >
                        <AppText style={[styles.statusBadgeText, { color: statusCfg.color }]}>
                          {statusCfg.label}
                        </AppText>
                      </View>
                    </View>

                    {/* Metrics 3-Col Mini Strip */}
                    <View
                      style={[
                        styles.installmentMiniStrip,
                        {
                          backgroundColor: isDark
                            ? 'rgba(255,255,255,0.02)'
                            : 'rgba(0,0,0,0.02)',
                          borderColor: dividerColor,
                        },
                      ]}
                    >
                      <View style={styles.miniCol}>
                        <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                          TIỀN GỐC
                        </AppText>
                        <AppText style={[styles.miniVal, { color: theme.foreground }]}>
                          {formatVnd(installment.principalDue, locale)}
                        </AppText>
                      </View>

                      <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                      <View style={[styles.miniCol, { alignItems: 'center' }]}>
                        <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                          TIỀN LÃI
                        </AppText>
                        <AppText style={[styles.miniVal, { color: theme.foreground }]}>
                          {formatVnd(installment.interestDue, locale)}
                        </AppText>
                      </View>

                      <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                      <View style={[styles.miniCol, { alignItems: 'flex-end' }]}>
                        <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                          CÒN LẠI
                        </AppText>
                        <AppText
                          style={[
                            styles.miniVal,
                            {
                              color:
                                installment.remainingTotal === 0
                                  ? modernBankingColors.success
                                  : installment.status === 'OVERDUE'
                                  ? modernBankingColors.error
                                  : installment.status === 'DUE'
                                  ? modernBankingColors.warning
                                  : theme.primary,
                            },
                          ]}
                        >
                          {formatVnd(installment.remainingTotal, locale)}
                        </AppText>
                      </View>
                    </View>

                    {/* Footer Row: Đã trả vs Khoản quá hạn (nếu có) */}
                    <View style={styles.installmentFooterRow}>
                      <AppText style={[styles.installmentFooterText, { color: theme.mutedForeground }]}>
                        Đã thanh toán:{' '}
                        <AppText
                          style={{
                            fontWeight: '600',
                            color: installment.totalPaid > 0 ? modernBankingColors.success : theme.foreground,
                          }}
                        >
                          {formatVnd(installment.totalPaid, locale)}
                        </AppText>
                      </AppText>

                      {installment.penaltyDue > 0 ? (
                        <AppText style={{ fontSize: 9.5, color: modernBankingColors.error, fontWeight: '600' }}>
                          Khoản quá hạn: +{formatVnd(installment.penaltyDue, locale)}
                        </AppText>
                      ) : installment.feesDue > 0 ? (
                        <AppText style={{ fontSize: 9.5, color: theme.mutedForeground }}>
                          Phí: {formatVnd(installment.feesDue, locale)}
                        </AppText>
                      ) : null}
                    </View>
                    {((installment.overdueDays ?? 0) > 0 || (installment.unpostedOverdueCharges ?? 0) > 0) ? (
                      <View style={{ marginTop: 8, gap: 3 }}>
                        {(installment.overdueDays ?? 0) > 0 ? (
                          <AppText style={{ fontSize: 10, color: modernBankingColors.error }}>Quá hạn {installment.overdueDays} ngày</AppText>
                        ) : null}
                        {(installment.unpostedOverdueCharges ?? 0) > 0 ? (
                          <AppText style={{ fontSize: 10, color: modernBankingColors.error }}>
                            {installment.overdueChargeCollectionStatus === 'POSTED'
                              ? `Quá hạn ${installment.overdueDays ?? 0} ngày · phí đã ghi nhận`
                              : `Khoản quá hạn đang được xác nhận: ${formatVnd(installment.unpostedOverdueCharges ?? 0, locale)}`}
                          </AppText>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>

      {/* ==================== STICKY BOTTOM ACTION BAR ==================== */}
      {hasPendingOrDuePayment ? (
        <View
          style={[
            styles.bottomActionBar,
            {
              backgroundColor: isDark
                ? 'rgba(15, 23, 42, 0.96)'
                : 'rgba(255, 255, 255, 0.96)',
              borderTopColor: dividerColor,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <View style={styles.bottomInfoCol}>
            <AppText style={[styles.bottomInfoSub, { color: theme.mutedForeground }]}>
              Kỳ {next.installmentNumber} • Hạn{' '}
              {next.dueDate ? formatLocaleDate(next.dueDate, locale) : '—'}
            </AppText>
            <AppText
              style={[
                styles.bottomInfoAmount,
                { color: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary },
              ]}
            >
              {formatVnd(next.remainingTotal, locale)}
            </AppText>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleMakePayment}
            style={[
              styles.primaryActionBtn,
              {
                backgroundColor: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary,
              },
            ]}
          >
            <CreditCard color={modernBankingColors.white} size={15} />
            <AppText style={styles.primaryActionBtnText}>Thanh toán ngay</AppText>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  contentWrap: {
    width: '100%',
  },
  sectionBlock: {
    width: '100%',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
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

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  iconSquare: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 10,
    marginTop: 0.5,
  },

  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '600',
  },

  amountDisplaySection: {
    paddingVertical: 2,
    marginTop: 2,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 1,
  },
  bigAmountText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginVertical: 1,
  },
  originalAmountText: {
    fontSize: 9.5,
    marginTop: 1,
  },

  progressCard: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  progressPercentText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 3.5,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  progressSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 3,
  },
  progressSubText: {
    fontSize: 9.5,
  },

  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  metricCol: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    height: 20,
    marginHorizontal: 4,
    opacity: 0.6,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  metricSub: {
    fontSize: 8.5,
    marginTop: 1,
  },

  highlightBox: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 4,
  },
  highlightHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  highlightSubText: {
    fontSize: 10,
  },
  highlightAmountSection: {
    marginTop: 6,
    marginBottom: 4,
  },
  highlightBigAmount: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 1,
  },
  detailList: {
    marginTop: 4,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 26,
    paddingVertical: 3,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  detailKey: {
    fontSize: 10.5,
  },
  detailVal: {
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'right',
  },
  cardPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 8,
    marginTop: 10,
  },
  cardPayBtnText: {
    color: modernBankingColors.white,
    fontSize: 12,
    fontWeight: '700',
  },

  allPaidBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
  },
  allPaidTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  allPaidDesc: {
    fontSize: 10,
    marginTop: 2,
    lineHeight: 14,
  },

  tabStrip: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5.5,
    borderRadius: 6,
  },
  tabItemActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabItemText: {
    fontSize: 11,
  },

  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  emptyCardText: {
    fontSize: 11,
  },

  installmentRowCard: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
  },
  installmentTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  installmentHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  installmentNumPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  installmentNumText: {
    fontSize: 10,
    fontWeight: '700',
  },
  dueDateInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dueDateInlineText: {
    fontSize: 9.5,
  },
  currentTag: {
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  currentTagText: {
    fontSize: 7.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  installmentMiniStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    marginBottom: 6,
  },
  miniCol: {
    flex: 1,
  },
  miniVal: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 1,
  },

  installmentFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  installmentFooterText: {
    fontSize: 9.5,
  },

  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bottomInfoCol: {
    flex: 1,
  },
  bottomInfoSub: {
    fontSize: 9.5,
  },
  bottomInfoAmount: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
});
