import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, CalendarClock, Check, Clock3, RefreshCw, ShieldCheck, X } from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import {
  apiErrorMessage, financeApi, type ApiLoanDetail, type ApiOfficialRepaymentSchedule,
  type ApiRescheduleEligibility, type ReschedulePreviewInput,
} from '@/features/finance/api/finance.api';
import { RestructuringRequestForm } from '@/features/finance/components/restructuring-request-form';
import { useReschedulePreviewStore } from '@/features/finance/stores/reschedule-preview.store';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

const blockedMessages: Record<string, string> = {
  OPEN_REQUEST_EXISTS: 'Khoản vay đang có một yêu cầu cơ cấu chưa kết thúc.',
  DISBURSEMENT_DATE_UNAVAILABLE: 'Chưa xác định được ngày giải ngân của khoản vay.',
  NO_UNPAID_INSTALLMENT: 'Khoản vay không còn kỳ chưa thanh toán.',
  OVERDUE_LIMIT_EXCEEDED: 'Kỳ bắt đầu đã quá hạn hơn 7 ngày. Vui lòng liên hệ bộ phận hỗ trợ.',
  MAX_TERM_EXCEEDED: 'Không thể lập phương án trong giới hạn thời hạn khoản vay tối đa 24 tháng.',
};

export function RestructuringRequestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const params = useLocalSearchParams<{ loanId?: string | string[] }>();
  const loanId = Array.isArray(params.loanId) ? params.loanId[0] : params.loanId;
  const setPreview = useReschedulePreviewStore((state) => state.setPreview);
  const [loan, setLoan] = useState<ApiLoanDetail | null>(null);
  const [schedule, setSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const [eligibility, setEligibility] = useState<ApiRescheduleEligibility | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const isDark = mode === 'dark';

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else if (loanId) router.replace(`/loans/${loanId}`);
    else router.replace('/(app)/(tabs)/loans');
  }, [loanId, router]);

  const fetchData = useCallback(async () => {
    if (!loanId) { setError(new Error('LOAN_ID_REQUIRED')); setLoading(false); return; }
    const generation = ++generationRef.current;
    setLoading(true); setError(null); setPreviewError(null);
    try {
      const [loanData, scheduleData, eligibilityData] = await Promise.all([
        financeApi.borrowerLoanDetail(loanId), financeApi.officialSchedule(loanId),
        financeApi.rescheduleEligibility(loanId),
      ]);
      if (generation !== generationRef.current) return;
      setLoan(loanData); setSchedule(scheduleData); setEligibility(eligibilityData);
    } catch (fetchError) {
      if (generation === generationRef.current) setError(fetchError);
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [loanId]);

  useFocusEffect(useCallback(() => { void fetchData(); }, [fetchData]));

  const handlePreview = async (values: ReschedulePreviewInput) => {
    if (!loanId || !loan || !eligibility) return;
    setPreviewing(true); setPreviewError(null);
    try {
      const preview = await financeApi.previewReschedule(loanId, values);
      setPreview({ loanId, loanCode: loan.referenceCode || `#${loan.id.slice(-6).toUpperCase()}`, eligibility, input: values, preview });
      router.push({ pathname: '/loans/restructuring-preview' as never, params: { loanId } });
    } catch (previewFailure) {
      setPreviewError(apiErrorMessage(previewFailure));
    } finally {
      setPreviewing(false);
    }
  };

  if (loading) return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" /><GradientHeader rightIcon={X} onRightPress={handleBack} title="Yêu cầu cơ cấu" />
      <View style={styles.center}><IosSpokesSpinner color={theme.primary} size={36} />
        <AppText color="mutedForeground" style={styles.centerText}>Đang kiểm tra điều kiện cơ cấu...</AppText></View>
    </View>
  );

  if (error || !schedule || !loan || !eligibility) return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" /><GradientHeader rightIcon={X} onRightPress={handleBack} title="Yêu cầu cơ cấu" />
      <View style={styles.center}><AlertCircle color={theme.destructive} size={36} />
        <AppText style={styles.errorTitle}>Không thể tải thông tin cơ cấu</AppText>
        <AppText color="mutedForeground" style={styles.errorMessage}>{apiErrorMessage(error)}</AppText>
        <TouchableOpacity onPress={() => void fetchData()} style={[styles.retryButton, { backgroundColor: theme.primary }]}>
          <RefreshCw color={modernBankingColors.white} size={14} /><AppText style={styles.whiteButtonText}>Thử lại</AppText>
        </TouchableOpacity></View>
    </View>
  );

  const start = eligibility.startInstallment;
  const penalty = Math.max(0, schedule.remainingPenalties ?? schedule.remainingOverdueCharges ?? 0);
  const outstanding = schedule.actualOutstandingPrincipal ?? schedule.remainingPrincipal;
  const loanCode = loan.referenceCode || `#${loan.id.slice(-6).toUpperCase()}`;
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : theme.border;
  const message = eligibility.eligible
    ? 'Yêu cầu sẽ được chuyển đến các nhà đầu tư biểu quyết trong vòng 48 giờ.'
    : blockedMessages[eligibility.blockedReason ?? ''] ?? 'Khoản vay hiện không đủ điều kiện cơ cấu.';

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader rightIcon={X} onRightPress={handleBack} subtitle={`Khoản vay ${loanCode}`} title="Yêu cầu cơ cấu" />
      <ScrollView {...SMOOTH_SCROLL_PROPS} contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={[styles.notice, { backgroundColor: isDark ? 'rgba(139,92,246,0.12)' : modernBankingColors.primaryLight, borderColor: modernBankingColors.border }]}>
          <ShieldCheck color={modernBankingColors.primary} size={19} /><View style={styles.flex}>
            <AppText style={[styles.noticeTitle, { color: modernBankingColors.primary }]}>Thông tin cần biết</AppText>
            <AppText color="mutedForeground" style={styles.noticeText}>Lịch mới chỉ có hiệu lực sau khi được nhà đầu tư chấp thuận và áp dụng thành công.</AppText>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
          <View style={styles.cardHeading}><CalendarClock color={theme.primary} size={18} /><AppText style={styles.cardTitle}>Thông tin cơ cấu</AppText></View>
          <View style={styles.infoRow}><AppText color="mutedForeground" style={styles.infoLabel}>Kỳ bắt đầu</AppText><AppText style={styles.infoValue}>{start ? `Kỳ ${start.installmentNumber}` : '—'}</AppText></View>
          <View style={styles.infoRow}><AppText color="mutedForeground" style={styles.infoLabel}>Ngày đến hạn hiện tại</AppText><AppText style={styles.infoValue}>{formatLocaleDate(start?.dueDate, locale)}</AppText></View>
          <View style={styles.infoRow}><AppText color="mutedForeground" style={styles.infoLabel}>Dư nợ gốc còn lại</AppText><AppText style={styles.infoValue}>{formatVnd(outstanding, locale)}</AppText></View>
          <View style={styles.infoRow}><AppText color="mutedForeground" style={styles.infoLabel}>Số kỳ chưa thanh toán</AppText><AppText style={styles.infoValue}>{eligibility.unpaidPeriodCount} kỳ</AppText></View>
          <View style={styles.infoRow}><AppText color="mutedForeground" style={styles.infoLabel}>Có thể bổ sung tối đa</AppText><AppText style={styles.infoValue}>{eligibility.maxAdditionalPeriods} kỳ</AppText></View>
          <View style={[styles.eligibility, { backgroundColor: eligibility.eligible ? (isDark ? 'rgba(16,185,129,0.12)' : modernBankingColors.successBackground) : (isDark ? 'rgba(239,68,68,0.12)' : modernBankingColors.errorBackground) }]}>
            {eligibility.eligible ? <Check color={modernBankingColors.success} size={15} /> : <Clock3 color={modernBankingColors.error} size={15} />}
            <AppText style={[styles.eligibilityText, { color: eligibility.eligible ? modernBankingColors.success : modernBankingColors.error }]}>{message}</AppText>
          </View>
        </View>

        {penalty > 0 ? <View style={[styles.penaltyCard, { backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : modernBankingColors.warningBackground, borderColor: '#FCD34D' }]}>
          <AlertCircle color={modernBankingColors.warning} size={17} /><View style={styles.flex}>
            <AppText style={styles.penaltyTitle}>Tiền phạt đã phát sinh: {formatVnd(penalty, locale)}</AppText>
            <AppText style={styles.penaltyText}>Khoản này không nằm trong lịch mới, không được miễn và vẫn phải thanh toán riêng. Tiền phạt tiếp tục được tính cho đến khi phương án được áp dụng thành công.</AppText>
          </View>
        </View> : null}

        {eligibility.eligible ? <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
          <AppText style={styles.cardTitle}>Nội dung đề nghị</AppText>
          <RestructuringRequestForm eligibility={eligibility} defaultFirstDueDate={eligibility.earliestAllowedDate}
            loading={previewing} maxAdditionalPeriods={eligibility.maxAdditionalPeriods}
            onPreview={handlePreview} serverError={previewError} />
        </View> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 }, flex: { flex: 1 }, center: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  centerText: { fontSize: 12, marginTop: 12 }, errorTitle: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  errorMessage: { fontSize: 11, marginTop: 5, textAlign: 'center' }, content: { gap: 12, padding: 16 },
  notice: { borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 }, noticeTitle: { fontSize: 12.5, fontWeight: '700' },
  noticeText: { fontSize: 10.5, lineHeight: 15, marginTop: 2 }, card: { borderRadius: 12, borderWidth: 1, gap: 12, padding: 14 },
  cardHeading: { alignItems: 'center', flexDirection: 'row', gap: 8 }, cardTitle: { fontSize: 13.5, fontWeight: '700' },
  infoRow: { flexDirection: 'row', gap: 16, justifyContent: 'space-between' }, infoLabel: { fontSize: 11.5 },
  infoValue: { fontSize: 11.5, fontWeight: '700', textAlign: 'right' }, eligibility: { alignItems: 'flex-start', borderRadius: 8, flexDirection: 'row', gap: 7, padding: 9 },
  eligibilityText: { flex: 1, fontSize: 10.5, fontWeight: '600', lineHeight: 14 }, penaltyCard: { borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 9, padding: 12 },
  penaltyTitle: { color: modernBankingColors.warning, fontSize: 11.5, fontWeight: '700' }, penaltyText: { color: '#92400E', fontSize: 10.5, lineHeight: 15, marginTop: 3 },
  retryButton: { alignItems: 'center', borderRadius: 9, flexDirection: 'row', gap: 6, marginTop: 14, paddingHorizontal: 16, paddingVertical: 10 },
  whiteButtonText: { color: modernBankingColors.white, fontSize: 12.5, fontWeight: '700' },
});
