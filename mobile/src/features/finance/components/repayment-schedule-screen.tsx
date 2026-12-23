import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { overdueObligationDisplayRows } from '../utils/overdue-obligation-display';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
CreditCard,
Info,
RefreshCw,
X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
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
import { useResponsive } from '@/hooks/use-responsive';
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

const INITIAL_VISIBLE_INSTALLMENTS = 5;

export function RepaymentScheduleScreen() {
  const router = useRouter();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { contentMaxWidth, horizontalPadding, isCompact } = useResponsive();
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
  const [showAllInstallments, setShowAllInstallments] = useState(false);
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
        const data = await financeApi.officialSchedule(loanId);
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

  const visibleInstallments = useMemo(() => {
    if (showAllInstallments) return filteredInstallments;
    return filteredInstallments.slice(0, INITIAL_VISIBLE_INSTALLMENTS);
  }, [filteredInstallments, showAllInstallments]);

  const hiddenCount = Math.max(0, filteredInstallments.length - visibleInstallments.length);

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
          { paddingBottom: hasPendingOrDuePayment ? 110 : 36, paddingHorizontal: horizontalPadding },
        ]}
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

        <View style={[styles.contentWrap, { maxWidth: contentMaxWidth }]}>
          {(isDefaulted || overdueDays > 0 || remainingOverdueCharges > 0) ? (
            <View style={{ paddingHorizontal: 12, paddingVertical: 11, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: modernBankingColors.border, backgroundColor: isDark ? 'rgba(239, 68, 68, 0.10)' : modernBankingColors.errorBackground }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <AlertCircle color={modernBankingColors.error} size={16} />
                <AppText style={{ color: modernBankingColors.error, fontSize: 14, fontWeight: '700' }}>
                  {isDefaulted ? 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống' : overdueLabel ?? 'Khoản vay quá hạn'}
                </AppText>
              </View>
              {overdueDays > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 7 }}>Quá hạn {overdueDays} ngày.</AppText> : null}
              {(schedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Lãi kỳ đến hạn chưa trả: {formatVnd(schedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0, locale)}</AppText> : null}
              {overdueObligationDisplayRows(schedule.obligation).map(row => <AppText key={row.label} style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>{row.label}: {formatVnd(row.amount, locale)}</AppText>)}
              {(schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Khoản quá hạn đã ghi nhận: {formatVnd(schedule.overdueBreakdown?.providerPenaltyOutstanding ?? 0, locale)}</AppText> : null}
              {unpostedOverdueCharges > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Khoản quá hạn đang được xác nhận: {formatVnd(unpostedOverdueCharges, locale)}</AppText> : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 13, lineHeight: 19, marginTop: 6 }}>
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
          {/* ==================== PHẦN 1: TỔNG QUAN NGHĨA VỤ ==================== */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <FinancialExplanationSheet
                locale={locale}
                title="Các khoản còn lại"
                formulaLines={[
                  'Tổng nghĩa vụ còn lại = Gốc + Lãi + Phí + Khoản quá hạn',
                  `Tổng nghĩa vụ còn lại = ${formatVnd(currentBalanceTotal, locale)}`,
                ]}
                lines={currentBalanceLines}
                renderTrigger={(onPress) => (
                  <TouchableOpacity
                    accessibilityRole="button"
                    activeOpacity={0.75}
                    onPress={onPress}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                  >
                    <AppText numberOfLines={1} style={[styles.sectionTitle, { color: theme.foreground }]}>
                      Tổng dư nợ còn lại
                    </AppText>
                    <Info color={theme.primary} size={14} />
                  </TouchableOpacity>
                )}
              />
              <AppText style={[styles.sectionTypeText, { color: theme.mutedForeground }]}>
                {schedule.repaymentType === 'BULLET' ? 'Trả 1 lần' : 'Trả góp định kỳ'}
              </AppText>
            </View>

            <AppText adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={[styles.bigAmountText, { color: theme.primary }]}>
              {formatVnd(schedule.remainingTotal, locale)}
            </AppText>

            {/* Progress inline */}
            <View style={styles.progressSection}>
              <View style={styles.progressHeaderRow}>
                <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>
                  Tiến độ {paidCount}/{schedule.numberOfRepayments} kỳ · Đã trả{' '}
                  <AppText style={{ fontWeight: '700', color: theme.foreground, fontSize: 12.5 }}>
                    {formatVnd(paidAmount, locale)}
                  </AppText>
                </AppText>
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
            </View>

            {/* Metrics Strip inline */}
            <View style={[styles.metricsInline, { borderTopColor: dividerColor }]}>
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  GỐC CÒN LẠI
                </AppText>
                <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
                  {formatVnd(outstandingPrincipal, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  LÃI CÒN LẠI
                </AppText>
                <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: modernBankingColors.success }]}>
                  {formatVnd(schedule.remainingInterest, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  PHÍ / QUÁ HẠN
                </AppText>
                <AppText
                  style={[
                    styles.metricVal,
                    {
                      color:
                        (schedule.fineractOutstanding?.fees ?? schedule.remainingFees) + outstandingPenalties > 0
                          ? modernBankingColors.error
                          : theme.mutedForeground,
                    },
                  ]}
                >
                  {formatVnd((schedule.fineractOutstanding?.fees ?? schedule.remainingFees) + outstandingPenalties, locale)}
                </AppText>
              </View>
            </View>
          </View>

          {/* ==================== PHẦN 2: DẢI KỲ THANH TOÁN TIẾP THEO ==================== */}
          {next ? (
              <View
                style={[
                  styles.highlightBox,
                  {
                    backgroundColor:
                      next.status === 'OVERDUE'
                        ? isDark
                          ? 'rgba(239, 68, 68, 0.10)'
                          : modernBankingColors.errorBackground
                        : isDark
                        ? 'rgba(59, 130, 246, 0.10)'
                        : `${theme.primary}0D`,
                    borderColor:
                      next.status === 'OVERDUE'
                        ? isDark
                          ? 'rgba(239, 68, 68, 0.30)'
                          : modernBankingColors.border
                        : isDark
                        ? 'rgba(59, 130, 246, 0.30)'
                        : `${theme.primary}30`,
                  },
                ]}
              >
                <View style={styles.highlightHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}>
                    <Clock
                      color={next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary}
                      size={14}
                    />
                    <AppText numberOfLines={1} style={[styles.highlightSubText, { color: theme.foreground, fontWeight: '700' }]}>
                      Kỳ tiếp: {next.installmentNumber}/{schedule.numberOfRepayments} · Hạn{' '}
                      <AppText
                        style={{
                          fontWeight: '700',
                          color: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary,
                          fontSize: 13,
                        }}
                      >
                        {next.dueDate ? formatLocaleDate(next.dueDate, locale) : '—'}
                      </AppText>
                    </AppText>
                  </View>

                  <AppText
                    style={[
                      styles.highlightAmountInline,
                      { color: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary },
                    ]}
                  >
                    {formatVnd(next.remainingTotal, locale)}
                  </AppText>
                </View>

                <View style={styles.highlightMetaRow}>
                  <AppText style={[styles.highlightMetaText, { color: theme.mutedForeground }]}>
                    Gốc {formatVnd(next.principalRemaining ?? next.principalDue, locale)} · Lãi{' '}
                    {formatVnd(next.interestRemaining ?? next.interestDue, locale)}
                    {(next.feesRemaining ?? next.feesDue) > 0
                      ? ` · Phí ${formatVnd(next.feesRemaining ?? next.feesDue, locale)}`
                      : ''}
                    {next.totalPaid > 0 ? ` · Đã trả ${formatVnd(next.totalPaid, locale)}` : ''}
                  </AppText>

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

                {((next.penaltyRemaining ?? next.penaltyDue) > 0 || (next.overdueDays ?? 0) > 0 || (next.unpostedOverdueCharges ?? 0) > 0) ? (
                  <AppText style={[styles.installmentOverdueText, { color: modernBankingColors.error, marginTop: 4 }]}>
                    {[
                      (next.overdueDays ?? 0) > 0 ? `Quá hạn ${next.overdueDays} ngày` : null,
                      (next.penaltyRemaining ?? next.penaltyDue) > 0
                        ? `Phát sinh quá hạn +${formatVnd(next.penaltyRemaining ?? next.penaltyDue, locale)}`
                        : null,
                      (next.unpostedOverdueCharges ?? 0) > 0
                        ? `Chờ ghi nhận ${formatVnd(next.unpostedOverdueCharges ?? 0, locale)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </AppText>
                ) : null}
              </View>
          ) : isAllPaid ? (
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
          ) : null}

          {/* ==================== PHẦN 3: DANH SÁCH CHI TIẾT TẤT CẢ KỲ ==================== */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                Danh sách các kỳ
              </AppText>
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
                onPress={() => {
                  setActiveTab('ALL');
                  setShowAllInstallments(false);
                }}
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
                onPress={() => {
                  setActiveTab('UNPAID');
                  setShowAllInstallments(false);
                }}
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
                onPress={() => {
                  setActiveTab('PAID');
                  setShowAllInstallments(false);
                }}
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
              <>
                {visibleInstallments.map((installment, index) => {
                  const statusCfg = getStatusConfig(installment.status, isDark);
                  const isCurrent = next?.installmentNumber === installment.installmentNumber;
                  const isLast = index === visibleInstallments.length - 1;
                  const dueDateLabel = installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—';
                  const displayAmount = installment.remainingTotal > 0 ? installment.remainingTotal : installment.totalDue;
                  const amountColor =
                    installment.remainingTotal === 0
                      ? modernBankingColors.success
                      : installment.status === 'OVERDUE'
                      ? modernBankingColors.error
                      : isCurrent
                      ? theme.primary
                      : theme.foreground;

                  const extraParts: string[] = [];
                  if (installment.penaltyDue > 0) {
                    extraParts.push(`Phạt +${formatVnd(installment.penaltyDue, locale)}`);
                  } else if (installment.feesDue > 0) {
                    extraParts.push(`Phí ${formatVnd(installment.feesDue, locale)}`);
                  }
                  if ((installment.overdueDays ?? 0) > 0) {
                    extraParts.push(`Quá hạn ${installment.overdueDays} ngày`);
                  }
                  if ((installment.unpostedOverdueCharges ?? 0) > 0) {
                    extraParts.push(
                      installment.overdueChargeCollectionStatus === 'POSTED'
                        ? 'Phí quá hạn đã ghi nhận'
                        : `Chờ ghi nhận ${formatVnd(installment.unpostedOverdueCharges ?? 0, locale)}`,
                    );
                  }
                  const hasErrorExtra =
                    installment.penaltyDue > 0 ||
                    (installment.overdueDays ?? 0) > 0 ||
                    (installment.unpostedOverdueCharges ?? 0) > 0;

                  return (
                    <View
                      key={installment.installmentNumber}
                      style={[
                        isCurrent ? styles.installmentRowCurrent : styles.installmentRow,
                        isCurrent
                          ? {
                              backgroundColor:
                                installment.status === 'OVERDUE'
                                  ? isDark
                                    ? 'rgba(239, 68, 68, 0.08)'
                                    : modernBankingColors.errorBackground
                                  : isDark
                                  ? 'rgba(59, 130, 246, 0.08)'
                                  : `${theme.primary}08`,
                              borderColor:
                                installment.status === 'OVERDUE'
                                  ? modernBankingColors.error
                                  : theme.primary,
                            }
                          : !isLast && {
                              borderBottomWidth: StyleSheet.hairlineWidth,
                              borderBottomColor: dividerColor,
                            },
                      ]}
                    >
                      {/* Dòng 1: Kỳ + Hạn trả | Số tiền */}
                      <View style={styles.installmentRowTop}>
                        <AppText numberOfLines={1} style={[styles.installmentRowTitle, { color: theme.foreground }]}>
                          Kỳ {installment.installmentNumber}
                          {isCurrent ? (
                            <AppText style={{ color: theme.primary, fontSize: 12.5, fontWeight: '700' }}>
                              {' '}· Hiện tại
                            </AppText>
                          ) : null}
                          <AppText style={{ color: theme.mutedForeground, fontSize: 12.5, fontWeight: '400' }}>
                            {' '}· {dueDateLabel}
                          </AppText>
                        </AppText>
                        <AppText numberOfLines={1} style={[styles.installmentRowAmount, { color: amountColor }]}>
                          {displayAmount == null ? '—' : formatVnd(displayAmount, locale)}
                        </AppText>
                      </View>

                      {/* Dòng 2: Gốc · Lãi (+ Đã trả nếu > 0) | Trạng thái */}
                      <View style={styles.installmentRowMeta}>
                        <AppText numberOfLines={1} style={[styles.installmentRowMetaText, { color: theme.mutedForeground }]}>
                          Gốc {formatVnd(installment.principalDue, locale)} · Lãi {formatVnd(installment.interestDue, locale)}
                          {installment.totalPaid > 0 ? ` · Đã trả ${formatVnd(installment.totalPaid, locale)}` : ''}
                        </AppText>
                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: statusCfg.bg,
                              borderColor: statusCfg.border,
                            },
                          ]}
                        >
                          <AppText numberOfLines={1} style={[styles.statusBadgeText, { color: statusCfg.color }]}>
                            {statusCfg.label}
                          </AppText>
                        </View>
                      </View>

                      {/* Dòng phụ quá hạn / phí (chỉ hiện khi phát sinh) */}
                      {extraParts.length > 0 ? (
                        <AppText
                          style={[
                            styles.installmentOverdueText,
                            { color: hasErrorExtra ? modernBankingColors.error : theme.mutedForeground },
                          ]}
                        >
                          {extraParts.join(' · ')}
                        </AppText>
                      ) : null}
                    </View>
                  );
                })}

                {filteredInstallments.length > INITIAL_VISIBLE_INSTALLMENTS ? (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setShowAllInstallments((prev) => !prev)}
                    style={[styles.expandListBtn, { borderTopColor: dividerColor }]}
                  >
                    <AppText style={[styles.expandListBtnText, { color: theme.primary }]}>
                      {showAllInstallments ? 'Thu gọn danh sách' : `Xem thêm ${hiddenCount} kỳ`}
                    </AppText>
                  </TouchableOpacity>
                ) : null}
              </>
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
              paddingHorizontal: Math.max(horizontalPadding, insets.left, insets.right),
            },
          ]}
        >
          <View
            style={{
              alignItems: 'center',
              alignSelf: 'center',
              flexDirection: 'row',
              gap: isCompact ? 6 : 8,
              maxWidth: contentMaxWidth,
              width: '100%',
            }}
          >
            <View style={styles.bottomInfoCol}>
              <AppText numberOfLines={1} style={[styles.bottomInfoSub, { color: theme.mutedForeground }]}>
                Kỳ {next.installmentNumber} • Hạn{' '}
                {next.dueDate ? formatLocaleDate(next.dueDate, locale) : '—'}
              </AppText>
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                numberOfLines={1}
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
                isCompact && { paddingHorizontal: 12 },
                {
                  backgroundColor: next.status === 'OVERDUE' ? modernBankingColors.error : theme.primary,
                },
              ]}
            >
              <CreditCard color={modernBankingColors.white} size={15} />
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                numberOfLines={1}
                style={styles.primaryActionBtnText}
              >
                Thanh toán ngay
              </AppText>
            </TouchableOpacity>
          </View>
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
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    paddingBottom: 20,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: 8,
  },
  sectionBlock: {
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingTop: 10,
    paddingBottom: 10,
    width: '100%',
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
    fontSize: 14,
    fontWeight: '700',
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  sectionTypeText: {
    fontSize: 12.5,
    fontWeight: '600',
  },

  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },

  microLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 1,
  },
  bigAmountText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 8,
  },

  progressSection: {
    marginBottom: 0,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  progressLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  progressPercentText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },

  metricsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    marginTop: 9,
  },
  metricCol: {
    flex: 1,
    minWidth: 0,
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    marginHorizontal: 6,
  },
  metricVal: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },

  highlightBox: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  highlightHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  highlightSubText: {
    fontSize: 13,
  },
  highlightAmountInline: {
    fontSize: 15.5,
    fontWeight: '800',
  },
  highlightMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 5,
  },
  highlightMetaText: {
    fontSize: 12.5,
    flex: 1,
  },

  allPaidBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  allPaidTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  allPaidDesc: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },

  tabStrip: {
    flexDirection: 'row',
    padding: 2,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    marginBottom: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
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
    fontSize: 12.5,
  },

  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    paddingHorizontal: cardLayout.inset,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyCardText: {
    fontSize: 13,
  },

  installmentRow: {
    paddingVertical: 8,
  },
  installmentRowCurrent: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 4,
  },
  installmentRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  installmentRowTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '700',
  },
  installmentRowAmount: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 0,
    includeFontPadding: false,
  },
  installmentRowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  installmentRowMetaText: {
    fontSize: 12,
    flex: 1,
    minWidth: 0,
  },
  installmentOverdueText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  expandListBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
    paddingTop: 9,
    paddingBottom: 2,
  },
  expandListBtnText: {
    fontSize: 13,
    fontWeight: '700',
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
    minWidth: 0,
  },
  bottomInfoSub: {
    fontSize: 12.5,
  },
  bottomInfoAmount: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 1,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    gap: 6,
    minHeight: 46,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
  },
});
