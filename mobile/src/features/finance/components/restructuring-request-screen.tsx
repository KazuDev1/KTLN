import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  CalendarClock,
  Check,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { AppInput } from '@/components/ui/app-input';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoanDetail,
  type ApiOfficialRepaymentInstallment,
  type ApiOfficialRepaymentSchedule,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

const DAY_MS = 86_400_000;

function dateOnlyUtc(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function todayUtc() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

function remainingPenalty(item: ApiOfficialRepaymentInstallment) {
  return Math.max(
    0,
    Number(item.penaltyRemaining ?? item.remainingOverdueCharges ?? item.penaltyDue ?? 0) || 0,
  );
}

export function RestructuringRequestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const isDark = mode === 'dark';
  const params = useLocalSearchParams<{ loanId?: string | string[] }>();
  const loanId = Array.isArray(params.loanId) ? params.loanId[0] : params.loanId;

  const [loan, setLoan] = useState<ApiLoanDetail | null>(null);
  const [schedule, setSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [paymentDay, setPaymentDay] = useState('');
  const [extensionMonths, setExtensionMonths] = useState('');
  const [reason, setReason] = useState('');
  const [requestPenaltyWaiver, setRequestPenaltyWaiver] = useState(false);
  const generationRef = useRef(0);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else if (loanId) router.replace(`/loans/${loanId}`);
    else router.replace('/(app)/(tabs)/loans');
  }, [loanId, router]);

  const fetchData = useCallback(async () => {
    if (!loanId) {
      setError(new Error('LOAN_ID_REQUIRED'));
      setLoading(false);
      return;
    }
    const generation = ++generationRef.current;
    setLoading(true);
    setError(null);
    try {
      const [loanData, scheduleData] = await Promise.all([
        financeApi.borrowerLoanDetail(loanId),
        financeApi.officialSchedule(loanId),
      ]);
      if (generation !== generationRef.current) return;
      setLoan(loanData);
      setSchedule(scheduleData);
      const dueDate = scheduleData.nextInstallment?.dueDate;
      const dueDay = dueDate?.match(/^\d{4}-\d{2}-(\d{2})/)?.[1];
      if (dueDay) setPaymentDay(String(Number(dueDay)));
    } catch (fetchError) {
      if (generation === generationRef.current) setError(fetchError);
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [loanId]);

  useFocusEffect(useCallback(() => {
    void fetchData();
  }, [fetchData]));

  const startInstallment = useMemo(() => {
    if (!schedule) return null;
    const unpaid = schedule.installments.filter((item) => item.status !== 'PAID');
    const overdue = unpaid
      .filter((item) => item.status === 'OVERDUE')
      .sort((a, b) => (dateOnlyUtc(b.dueDate) ?? 0) - (dateOnlyUtc(a.dueDate) ?? 0));
    return overdue[0] ?? schedule.nextInstallment ?? unpaid[0] ?? null;
  }, [schedule]);

  const eligibility = useMemo(() => {
    if (!startInstallment) return { eligible: false, message: 'Khoản vay không còn kỳ chưa thanh toán.' };
    const due = dateOnlyUtc(startInstallment.dueDate);
    if (due === null) return { eligible: false, message: 'Không xác định được ngày đến hạn của kỳ trả nợ.' };
    const daysFromDue = Math.floor((todayUtc() - due) / DAY_MS);
    if (startInstallment.status === 'OVERDUE' && daysFromDue > 7) {
      return { eligible: false, message: `Kỳ bắt đầu đã quá hạn ${daysFromDue} ngày, vượt thời hạn gửi yêu cầu 7 ngày.` };
    }
    return { eligible: true, message: 'Yêu cầu sẽ được chuyển đến các nhà đầu tư biểu quyết trong vòng 48h.' };
  }, [startInstallment]);

  const penalty = startInstallment ? remainingPenalty(startInstallment) : 0;
  const showPenaltyWaiver = startInstallment?.status === 'OVERDUE' && penalty > 0;
  const paymentDayNumber = Number(paymentDay);
  const extensionNumber = Number(extensionMonths);
  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader rightIcon={X} onRightPress={handleBack} title="Yêu cầu cơ cấu" />
        <View style={styles.center}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={styles.centerText}>Đang kiểm tra điều kiện cơ cấu...</AppText>
        </View>
      </View>
    );
  }

  if (error || !schedule || !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader rightIcon={X} onRightPress={handleBack} title="Yêu cầu cơ cấu" />
        <View style={styles.center}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={styles.errorTitle}>Không thể tải thông tin cơ cấu</AppText>
          <AppText color="mutedForeground" style={styles.errorMessage}>{apiErrorMessage(error)}</AppText>
          <TouchableOpacity onPress={() => void fetchData()} style={[styles.retryButton, { backgroundColor: theme.primary }]}>
            <RefreshCw color="#FFFFFF" size={14} />
            <AppText style={styles.whiteButtonText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const loanCode = loan.referenceCode || `#${loan.id.slice(-6).toUpperCase()}`;
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : theme.border;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <StatusBar style="light" />
      <GradientHeader
        rightIcon={X}
        onRightPress={handleBack}
        subtitle={`Khoản vay ${loanCode}`}
        title="Yêu cầu cơ cấu"
      />
      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.notice, { backgroundColor: isDark ? 'rgba(139,92,246,0.12)' : '#F5F3FF', borderColor: '#C4B5FD' }]}>
          <ShieldCheck color="#8B5CF6" size={19} />
          <View style={styles.flex}>
            <AppText style={[styles.noticeTitle, { color: '#8B5CF6' }]}>Thông tin cần biết</AppText>
            <AppText color="mutedForeground" style={styles.noticeText}>
              Gửi yêu cầu không đồng nghĩa với việc lịch trả nợ được thay đổi. Lịch mới chỉ có hiệu lực sau khi được phê duyệt.
            </AppText>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
          <View style={styles.cardHeading}>
            <CalendarClock color={theme.primary} size={18} />
            <AppText style={styles.cardTitle}>Kỳ bắt đầu cơ cấu</AppText>
          </View>
          {startInstallment ? (
            <>
              <View style={styles.infoRow}>
                <AppText color="mutedForeground" style={styles.infoLabel}>Kỳ thanh toán</AppText>
                <AppText style={styles.infoValue}>Kỳ {startInstallment.installmentNumber}</AppText>
              </View>
              <View style={styles.infoRow}>
                <AppText color="mutedForeground" style={styles.infoLabel}>Ngày đến hạn</AppText>
                <AppText style={styles.infoValue}>{formatLocaleDate(startInstallment.dueDate!, locale)}</AppText>
              </View>
              <View style={styles.infoRow}>
                <AppText color="mutedForeground" style={styles.infoLabel}>Số tiền cần thanh toán</AppText>
                <AppText style={styles.infoValue}>{formatVnd(startInstallment.remainingTotal, locale)}</AppText>
              </View>
            </>
          ) : null}
          <View style={[styles.eligibility, { backgroundColor: eligibility.eligible ? (isDark ? 'rgba(16,185,129,0.12)' : '#ECFDF5') : (isDark ? 'rgba(239,68,68,0.12)' : '#FEF2F2') }]}>
            {eligibility.eligible ? <Check color="#10B981" size={15} /> : <Clock3 color="#EF4444" size={15} />}
            <AppText style={[styles.eligibilityText, { color: eligibility.eligible ? '#059669' : '#DC2626' }]}>{eligibility.message}</AppText>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
          <AppText style={styles.cardTitle}>Nội dung đề nghị</AppText>
          <AppInput
            error={paymentDay !== '' && (!Number.isInteger(paymentDayNumber) || paymentDayNumber < 1 || paymentDayNumber > 28) ? 'Ngày trả nợ phải từ ngày 1 đến ngày 28.' : undefined}
            keyboardType="number-pad"
            label="Ngày trả nợ hằng tháng đề nghị"
            maxLength={2}
            onChangeText={setPaymentDay}
            placeholder="Ví dụ: 15"
            value={paymentDay}
          />
          <AppInput
            error={extensionMonths !== '' && (!Number.isInteger(extensionNumber) || extensionNumber < 1 || extensionNumber > 60) ? 'Số tháng gia hạn phải từ 1 đến 60.' : undefined}
            keyboardType="number-pad"
            label="Số tháng đề nghị gia hạn thêm"
            maxLength={2}
            onChangeText={setExtensionMonths}
            placeholder="Ví dụ: 3"
            value={extensionMonths}
          />
          <View style={styles.field}>
            <AppText style={styles.fieldLabel}>Lý do đề nghị</AppText>
            <TextInput
              maxLength={1000}
              multiline
              onChangeText={setReason}
              placeholder="Mô tả lý do và khả năng trả nợ dự kiến..."
              placeholderTextColor={theme.mutedForeground}
              style={[styles.reasonInput, { backgroundColor: theme.input, borderColor, color: theme.foreground }]}
              textAlignVertical="top"
              value={reason}
            />
            <AppText color="mutedForeground" style={styles.helperText}>Tối thiểu 10 ký tự · {reason.length}/1000</AppText>
          </View>

          {showPenaltyWaiver ? (
            <TouchableOpacity
              activeOpacity={0.75}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: requestPenaltyWaiver }}
              onPress={() => setRequestPenaltyWaiver((current) => !current)}
              style={[styles.checkboxRow, { borderColor }]}
            >
              {requestPenaltyWaiver ? <View style={styles.checkedBox}><Check color="#FFFFFF" size={14} /></View> : <Square color={theme.mutedForeground} size={20} />}
              <View style={styles.flex}>
                <AppText style={styles.checkboxTitle}>Đề nghị xem xét miễn tiền phạt</AppText>
                <AppText color="mutedForeground" style={styles.helperText}>Tiền phạt đang ghi nhận: {formatVnd(penalty, locale)}</AppText>
              </View>
            </TouchableOpacity>
          ) : null}
        </View>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  centerText: { fontSize: 12, marginTop: 12 },
  errorTitle: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  errorMessage: { fontSize: 11, marginTop: 5, textAlign: 'center' },
  content: { padding: 16, gap: 12 },
  notice: { flexDirection: 'row', gap: 10, borderRadius: 12, borderWidth: 1, padding: 12 },
  noticeTitle: { fontSize: 12.5, fontWeight: '700' },
  noticeText: { fontSize: 10.5, lineHeight: 15, marginTop: 2 },
  card: { borderRadius: 12, borderWidth: 1, gap: 12, padding: 14 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 13.5, fontWeight: '700' },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  infoLabel: { fontSize: 11.5 },
  infoValue: { fontSize: 11.5, fontWeight: '700', textAlign: 'right' },
  eligibility: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, borderRadius: 8, padding: 9 },
  eligibilityText: { flex: 1, fontSize: 10.5, fontWeight: '600', lineHeight: 14 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '600' },
  reasonInput: { minHeight: 110, borderRadius: 10, borderWidth: 1, fontSize: 13, padding: 11 },
  helperText: { fontSize: 10, lineHeight: 14 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 1, padding: 11 },
  checkedBox: { width: 20, height: 20, borderRadius: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#8B5CF6' },
  checkboxTitle: { fontSize: 11.5, fontWeight: '700' },
  retryButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, marginTop: 14, paddingHorizontal: 16, paddingVertical: 10 },
  whiteButtonText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
});
