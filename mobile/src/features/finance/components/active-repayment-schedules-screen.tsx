import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  WalletCards,
} from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoan,
  type ApiOfficialRepaymentSchedule,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

type LoanScheduleItem = {
  loan: ApiLoan;
  schedule: ApiOfficialRepaymentSchedule | null;
};

const ACTIVE_STATUSES = new Set(['ACTIVE', 'RESCHEDULED', 'OVERDUE']);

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
      const firstPage = await financeApi.borrowerLoans({ page: 1, limit: 50 });
      const remainingPages = Array.from(
        { length: Math.max(0, firstPage.pagination.totalPages - 1) },
        (_, index) => index + 2,
      );
      const additionalPages = await Promise.all(
        remainingPages.map((page) => financeApi.borrowerLoans({ page, limit: 50 })),
      );
      const loans = [firstPage, ...additionalPages].flatMap((page) => page.items);
      const activeLoans = loans.filter((loan) => ACTIVE_STATUSES.has(loan.status));
      const schedules = await Promise.allSettled(
        activeLoans.map((loan) => financeApi.officialSchedule(loan.id)),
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

  if (loading && items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader onBack={() => router.back()} subtitle="Các khoản vay đang hoạt động" />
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
        <GradientHeader onBack={() => router.back()} subtitle="Các khoản vay đang hoạt động" />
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
        subtitle={`${items.length} khoản vay đang hoạt động`}
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={onRefresh}
            refreshing={refreshing}
            tintColor="transparent"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={refreshing} />

        {items.length > 0 ? (
          <View style={[styles.summary, { backgroundColor: isDark ? '#1E293B' : modernBankingColors.warningBackground, borderColor: theme.borderWarm }]}>
            <View style={[styles.summaryIcon, { backgroundColor: isDark ? 'rgba(245,158,11,0.16)' : modernBankingColors.warningBackground }]}>
              <WalletCards color={theme.primary} size={22} />
            </View>
            <View style={styles.summaryText}>
              <AppText color="mutedForeground" style={styles.eyebrow}>TỔNG CÒN PHẢI TRẢ</AppText>
              <AppText style={[styles.total, { color: theme.foreground }]}>{formatVnd(totalRemaining, locale)}</AppText>
              <AppText color="mutedForeground" style={styles.summaryCaption}>Trên {items.length} khoản vay đang hoạt động</AppText>
            </View>
          </View>
        ) : null}

        {items.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <CalendarClock color={theme.mutedForeground} size={40} />
            <AppText style={styles.emptyTitle}>Chưa có lịch trả nợ</AppText>
            <AppText color="mutedForeground" style={styles.emptyText}>Bạn hiện không có khoản vay nào đang hoạt động.</AppText>
          </View>
        ) : (
          items.map(({ loan, schedule }) => {
            const next = schedule?.nextInstallment;
            const code = loan.referenceCode ? `#${loan.referenceCode}` : `#${loan.id.slice(-6).toUpperCase()}`;
            const overdue = loan.status === 'OVERDUE' || next?.status === 'OVERDUE';
            const accent = overdue ? theme.destructive : theme.primary;
            const remaining = schedule?.remainingTotal ?? Number(loan.outstandingPrincipal ?? loan.amount);

            return (
              <View key={loan.id} style={[styles.loanCard, { backgroundColor: theme.surface, borderColor: overdue ? `${theme.destructive}55` : theme.border }]}>
                <View style={[styles.cardAccent, { backgroundColor: accent }]} />
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleWrap}>
                    <AppText numberOfLines={1} style={styles.cardTitle}>{loan.loanProductName || loan.purpose || 'Khoản vay'}</AppText>
                    <AppText color="mutedForeground" style={styles.loanCode}>{code}</AppText>
                  </View>
                  <View style={[styles.badge, { backgroundColor: overdue ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)' }]}>
                    <AppText style={[styles.badgeText, { color: overdue ? theme.destructive : theme.success }]}>{overdue ? 'QUÁ HẠN' : 'ĐANG VAY'}</AppText>
                  </View>
                </View>

                <View style={[styles.remainingBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.035)' : modernBankingColors.surfaceSecondary }]}>
                  <AppText color="mutedForeground" style={styles.metricLabel}>Còn phải trả</AppText>
                  <AppText style={[styles.remainingValue, { color: accent }]}>{formatVnd(remaining, locale)}</AppText>
                  <AppText color="mutedForeground" style={styles.originalValue}>Khoản vay ban đầu: {formatVnd(Number(loan.amount), locale)}</AppText>
                </View>

                <View style={styles.nextRow}>
                  <View style={[styles.calendarIcon, { backgroundColor: isDark ? 'rgba(245,158,11,0.12)' : modernBankingColors.warningBackground }]}>
                    <CalendarClock color={accent} size={18} />
                  </View>
                  <View style={styles.nextDetails}>
                    <AppText color="mutedForeground" style={styles.metricLabel}>KỲ THANH TOÁN TIẾP THEO</AppText>
                    <AppText style={styles.nextDate}>{next?.dueDate ? formatLocaleDate(next.dueDate, locale) : 'Chưa có ngày đến hạn'}</AppText>
                    {next ? <AppText color="mutedForeground" style={styles.installmentNo}>Kỳ {next.installmentNumber}/{schedule?.numberOfRepayments}</AppText> : null}
                  </View>
                  <AppText style={[styles.nextAmount, { color: accent }]}>{next ? formatVnd(next.remainingTotal, locale) : '—'}</AppText>
                </View>

                {!schedule ? <AppText color="mutedForeground" style={styles.scheduleWarning}>Chưa đồng bộ được lịch chi tiết. Kéo xuống để thử lại.</AppText> : null}

                <View style={[styles.actions, { borderTopColor: theme.border }]}>
                  {next && next.remainingTotal > 0 ? (
                    <TouchableOpacity onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)} style={[styles.payButton, { backgroundColor: accent }]}>
                      <CreditCard color={modernBankingColors.white} size={15} />
                      <AppText style={styles.payText}>Thanh toán</AppText>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)} style={[styles.detailButton, { borderColor: theme.border }]}>
                    <AppText style={[styles.detailText, { color: theme.foreground }]}>Xem lịch chi tiết</AppText>
                    <ChevronRight color={theme.mutedForeground} size={15} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { fontSize: 12, marginTop: 12 },
  errorTitle: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  errorMessage: { fontSize: 11, marginTop: 5, textAlign: 'center' },
  retryButton: { alignItems: 'center', borderRadius: 9, flexDirection: 'row', gap: 6, marginTop: 16, paddingHorizontal: 16, paddingVertical: 10 },
  retryText: { color: modernBankingColors.white, fontSize: 12, fontWeight: '700' },
  summary: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', padding: 15 },
  summaryIcon: { alignItems: 'center', borderRadius: 12, height: 46, justifyContent: 'center', width: 46 },
  summaryText: { flex: 1, marginLeft: 12 },
  eyebrow: { fontSize: 9, fontWeight: '700', letterSpacing: 0.5 },
  total: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  summaryCaption: { fontSize: 10, marginTop: 2 },
  loanCard: { borderRadius: 14, borderWidth: 1, overflow: 'hidden', padding: 14, paddingTop: 16 },
  cardAccent: { height: 3, left: 0, position: 'absolute', right: 0, top: 0 },
  cardHeader: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  cardTitleWrap: { flex: 1, marginRight: 10 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  loanCode: { fontSize: 9.5, marginTop: 3 },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
  badgeText: { fontSize: 8.5, fontWeight: '800' },
  remainingBox: { borderRadius: 10, marginTop: 12, padding: 11 },
  metricLabel: { fontSize: 8.5, fontWeight: '700', letterSpacing: 0.35 },
  remainingValue: { fontSize: 19, fontWeight: '800', marginTop: 3 },
  originalValue: { fontSize: 9.5, marginTop: 2 },
  nextRow: { alignItems: 'center', flexDirection: 'row', marginTop: 13 },
  calendarIcon: { alignItems: 'center', borderRadius: 9, height: 38, justifyContent: 'center', width: 38 },
  nextDetails: { flex: 1, marginLeft: 10 },
  nextDate: { fontSize: 11.5, fontWeight: '700', marginTop: 2 },
  installmentNo: { fontSize: 9, marginTop: 1 },
  nextAmount: { fontSize: 12.5, fontWeight: '800', marginLeft: 8 },
  scheduleWarning: { fontSize: 9.5, marginTop: 10 },
  actions: { borderTopWidth: 1, flexDirection: 'row', gap: 8, marginTop: 13, paddingTop: 12 },
  payButton: { alignItems: 'center', borderRadius: 9, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 40, paddingHorizontal: 13 },
  payText: { color: modernBankingColors.white, fontSize: 11, fontWeight: '700' },
  detailButton: { alignItems: 'center', borderRadius: 9, borderWidth: 1, flex: 1, flexDirection: 'row', justifyContent: 'center', minHeight: 40 },
  detailText: { fontSize: 11, fontWeight: '700' },
  emptyCard: { alignItems: 'center', borderRadius: 14, borderWidth: 1, marginTop: 40, padding: 28 },
  emptyTitle: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  emptyText: { fontSize: 11, marginTop: 4, textAlign: 'center' },
});
