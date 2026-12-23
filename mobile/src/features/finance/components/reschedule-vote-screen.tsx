import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, Clock3, RefreshCw, Scale } from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { generateCurrentSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { apiErrorMessage, financeApi, type ApiRescheduleScheduleItem, type ApiRescheduleVoteDetail } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

function formatRemaining(seconds: number) {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function ScheduleCard({ title, items }: { title: string; items: ApiRescheduleScheduleItem[] }) {
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const borderColor = mode === 'dark' ? 'rgba(255,255,255,0.1)' : theme.border;
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
    <AppText style={styles.cardTitle}>{title}</AppText>
    <View style={[styles.scheduleHeader, { borderBottomColor: borderColor }]}>
      <AppText color="mutedForeground" style={[styles.scheduleCell, styles.periodCell]}>Kỳ</AppText>
      <AppText color="mutedForeground" style={[styles.scheduleCell, styles.dateCell]}>Ngày trả</AppText>
      <AppText color="mutedForeground" style={[styles.scheduleCell, styles.principalInterestCell]}>Gốc / Lãi</AppText>
      <AppText color="mutedForeground" style={[styles.scheduleCell, styles.totalCell]}>Tổng</AppText>
    </View>
    {items.map((item) => <View key={`${title}-${item.installmentNumber}`} style={[styles.scheduleRow, { borderBottomColor: borderColor }]}>
      <AppText style={[styles.scheduleCell, styles.periodCell, styles.installment]}>{item.installmentNumber}</AppText>
      <AppText style={[styles.scheduleCell, styles.dateCell, styles.date]}>{formatLocaleDate(item.dueDate, locale)}</AppText>
      <View style={[styles.scheduleCell, styles.principalInterestCell]}><AppText style={styles.amount}>{formatVnd(item.principal, locale)}</AppText><AppText color="mutedForeground" style={styles.interest}>{formatVnd(item.interest, locale)}</AppText></View>
      <AppText style={[styles.scheduleCell, styles.totalCell, styles.totalText]}>{formatVnd(item.total, locale)}</AppText>
    </View>)}
  </View>;
}

export function RescheduleVoteScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const requestId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [detail, setDetail] = useState<ApiRescheduleVoteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [pendingDecision, setPendingDecision] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [displayedOtp, setDisplayedOtp] = useState('');
  const isDark = mode === 'dark';

  const load = useCallback(async () => {
    if (!requestId) { setError('Thiếu mã phiên biểu quyết.'); setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const result = await financeApi.rescheduleVoteDetail(requestId);
      setDetail(result); setRemaining(result.remainingSeconds);
    } catch (loadError) { setError(apiErrorMessage(loadError)); }
    finally { setLoading(false); }
  }, [requestId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    if (!detail || detail.status !== 'PENDING_VOTE') return;
    const timer = setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [detail]);

  const sendVote = async (decision: 'APPROVE' | 'REJECT', smartOtp: string) => {
    if (!requestId || !userId || submitting) return;
    setSubmitting(true);
    try {
      const result = await financeApi.castRescheduleVote(requestId, decision, smartOtp);
      setDetail(result); setRemaining(result.remainingSeconds);
      setPendingDecision(null); setDisplayedOtp('');
      Alert.alert('Đã ghi nhận biểu quyết', decision === 'APPROVE' ? 'Bạn đã đồng ý phương án cơ cấu.' : 'Bạn đã từ chối phương án cơ cấu.');
    } catch (voteError) { Alert.alert('Không thể ghi nhận biểu quyết', apiErrorMessage(voteError)); }
    finally { setSubmitting(false); }
  };
  const confirmVote = async (decision: 'APPROVE' | 'REJECT') => {
    if (!userId) return;
    try {
      const otp = await generateCurrentSmartOtp(userId);
      if (!otp) throw new Error('Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.');
      setDisplayedOtp(otp); setPendingDecision(decision);
    } catch (otpError) { Alert.alert('Smart OTP chưa sẵn sàng', apiErrorMessage(otpError)); }
  };

  if (loading) return <View style={[styles.container, { backgroundColor: theme.background }]}><StatusBar style="light" /><GradientHeader onBack={() => router.back()} title="Biểu quyết cơ cấu" /><View style={styles.center}><IosSpokesSpinner color={theme.primary} size={36} /></View></View>;
  if (error || !detail) return <View style={[styles.container, { backgroundColor: theme.background }]}><StatusBar style="light" /><GradientHeader onBack={() => router.back()} title="Biểu quyết cơ cấu" /><View style={styles.center}><AlertCircle color={theme.destructive} size={36} /><AppText style={styles.errorText}>{error}</AppText><TouchableOpacity onPress={() => void load()} style={[styles.retry, { backgroundColor: theme.primary }]}><RefreshCw color="#FFF" size={14} /><AppText style={styles.whiteText}>Thử lại</AppText></TouchableOpacity></View></View>;

  const open = detail.status === 'PENDING_VOTE' && remaining > 0 && !detail.voter.decision;
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : theme.border;
  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <StatusBar style="light" /><GradientHeader onBack={() => router.back()} title="Biểu quyết cơ cấu" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 12) + (open ? 110 : 28) }]}>
      <View style={[styles.timerCard, { backgroundColor: isDark ? 'rgba(139,92,246,0.12)' : modernBankingColors.primaryLight, borderColor: modernBankingColors.border }]}><Clock3 color={modernBankingColors.primary} size={20} /><View><AppText style={styles.timerLabel}>{detail.status === 'PENDING_VOTE' ? 'Thời gian còn lại' : 'Phiên đã kết thúc'}</AppText><AppText style={styles.timer}>{detail.status === 'PENDING_VOTE' ? formatRemaining(remaining) : detail.status}</AppText></View></View>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}><View style={styles.heading}><Scale color={theme.primary} size={18} /><AppText style={styles.cardTitle}>Tiến độ biểu quyết</AppText></View>
        <AppText color="mutedForeground" style={styles.metaLabel}>Phiên {detail.requestId.slice(-8)}</AppText>
        <View style={styles.progressTrack}><View style={[styles.approveProgress, { width: `${Math.min(100, detail.approveWeight * 100)}%` }]} /></View>
        <View style={styles.progressLabels}><AppText style={styles.approveText}>Đồng ý {(detail.approveWeight * 100).toFixed(2)}%</AppText><AppText style={styles.rejectText}>Từ chối {(detail.rejectWeight * 100).toFixed(2)}%</AppText></View>
        <View style={styles.metaRow}><AppText color="mutedForeground" style={styles.metaLabel}>Quyền biểu quyết của bạn</AppText><AppText style={styles.metaValue}>{(detail.voter.votingWeight * 100).toFixed(2)}% · {formatVnd(detail.voter.votingPrincipal, locale)}</AppText></View>
        {detail.voter.decision ? <View style={[styles.voted, { backgroundColor: detail.voter.decision === 'APPROVE' ? modernBankingColors.successBackground : modernBankingColors.errorBackground }]}><AppText style={{ color: detail.voter.decision === 'APPROVE' ? modernBankingColors.success : modernBankingColors.error, fontSize: 12.5, fontWeight: '700' }}>Bạn đã {detail.voter.decision === 'APPROVE' ? 'ĐỒNG Ý' : 'TỪ CHỐI'}</AppText></View> : null}
      </View>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}><AppText style={styles.cardTitle}>So sánh phương án</AppText><View style={styles.metaRow}><AppText color="mutedForeground" style={styles.metaLabel}>Đáo hạn hiện tại</AppText><AppText style={styles.metaValue}>{formatLocaleDate(detail.currentMaturityDate, locale)}</AppText></View><View style={styles.metaRow}><AppText color="mutedForeground" style={styles.metaLabel}>Đáo hạn dự kiến</AppText><AppText style={[styles.metaValue, { color: theme.primary }]}>{formatLocaleDate(detail.proposedMaturityDate, locale)}</AppText></View><View style={styles.metaRow}><AppText color="mutedForeground" style={styles.metaLabel}>Tổng lãi hiện tại / mới</AppText><AppText style={styles.metaValue}>{formatVnd(detail.currentTotals.interest, locale)} / {formatVnd(detail.proposedTotals.interest, locale)}</AppText></View></View>
      <ScheduleCard items={detail.currentSchedule} title="Lịch hiện tại" /><ScheduleCard items={detail.proposedSchedule} title="Lịch dự kiến" />
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}><AppText style={styles.cardTitle}>Lý do của người vay</AppText><AppText color="mutedForeground" style={styles.reason}>{detail.reason}</AppText></View>
    </ScrollView>
    {open ?
      <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: borderColor, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity disabled={submitting} onPress={() => confirmVote('REJECT')} style={[styles.voteButton, { borderColor: modernBankingColors.error }]}><AppText numberOfLines={1} style={[styles.voteButtonText, styles.rejectText]}>Từ chối</AppText></TouchableOpacity>
        <TouchableOpacity disabled={submitting} onPress={() => confirmVote('APPROVE')} style={[styles.voteButton, { backgroundColor: modernBankingColors.success, borderColor: modernBankingColors.success }]}><AppText adjustsFontSizeToFit numberOfLines={1} style={[styles.voteButtonText, styles.whiteText]}>{submitting ? 'Đang gửi...' : 'Đồng ý'}</AppText></TouchableOpacity>
      </View> : null}
    <Modal animationType="fade" onRequestClose={() => !submitting && setPendingDecision(null)} transparent visible={pendingDecision !== null}>
      <View style={styles.modalBackdrop}><View style={[styles.otpModal, { backgroundColor: theme.surface, borderColor }]}>
        <AppText style={styles.otpTitle}>{pendingDecision === 'APPROVE' ? 'Xác nhận đồng ý' : 'Xác nhận từ chối'}</AppText>
        <AppText color="mutedForeground" style={styles.otpDescription}>{pendingDecision === 'APPROVE' ? 'Smart OTP xác nhận phiếu thuận và chấp thuận điện tử phương án đang hiển thị.' : 'Smart OTP xác nhận phiếu từ chối. Phiếu đã gửi không thể thay đổi.'}</AppText>
        <AppText color="mutedForeground" style={styles.otpLabel}>Mã Smart OTP hiện tại</AppText>
        <View style={styles.otpDigits}>{displayedOtp.split('').map((digit, index) => <View key={index} style={[styles.otpDigit, { backgroundColor: theme.background, borderColor }]}><AppText style={styles.otpDigitText}>{digit}</AppText></View>)}</View>
        <View style={styles.modalActions}>
          <TouchableOpacity disabled={submitting} onPress={() => { setPendingDecision(null); setDisplayedOtp(''); }} style={[styles.modalButton, { borderColor }]}><AppText style={styles.modalCancel}>Quay lại</AppText></TouchableOpacity>
          <TouchableOpacity disabled={submitting || displayedOtp.length !== 6 || !pendingDecision} onPress={() => pendingDecision && void sendVote(pendingDecision, displayedOtp)} style={[styles.modalButton, { backgroundColor: pendingDecision === 'REJECT' ? modernBankingColors.error : modernBankingColors.success, borderColor: pendingDecision === 'REJECT' ? modernBankingColors.error : modernBankingColors.success }]}><AppText adjustsFontSizeToFit numberOfLines={1} style={styles.whiteText}>{submitting ? 'Đang xác nhận...' : 'Xác nhận & gửi'}</AppText></TouchableOpacity>
        </View>
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 }, center: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 }, content: { alignSelf: 'center', gap: 8, maxWidth: 520, paddingHorizontal: 12, paddingTop: 8, width: '100%' }, errorText: { fontSize: 14, marginTop: 10, textAlign: 'center' },
  retry: { alignItems: 'center', borderRadius: 8, flexDirection: 'row', gap: 6, marginTop: 14, paddingHorizontal: 16, paddingVertical: 11 }, whiteText: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  timerCard: { alignItems: 'center', borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }, timerLabel: { color: modernBankingColors.primary, fontSize: 12.5 }, timer: { color: modernBankingColors.primary, fontSize: 19, fontWeight: '800', marginTop: 2 },
  card: { borderColor: modernBankingColors.border, borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, gap: 10, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }, cardTitle: { fontSize: 15, fontWeight: '700' }, heading: { alignItems: 'center', flexDirection: 'row', gap: 7 }, progressTrack: { backgroundColor: modernBankingColors.errorBackground, borderRadius: 5, height: 9, overflow: 'hidden' }, approveProgress: { backgroundColor: modernBankingColors.success, height: '100%' },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between' }, approveText: { color: modernBankingColors.success, fontSize: 12.5, fontWeight: '700' }, rejectText: { color: modernBankingColors.error, fontSize: 12.5, fontWeight: '700' }, metaRow: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' }, metaLabel: { fontSize: 13 }, metaValue: { fontSize: 13, fontWeight: '700', textAlign: 'right' }, voted: { alignItems: 'center', borderRadius: 8, padding: 9 },
  scheduleHeader: { borderBottomWidth: 1, flexDirection: 'row', paddingBottom: 7 }, scheduleRow: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingVertical: 9 }, scheduleCell: { flex: 1, fontSize: 12 }, periodCell: { flex: 0.3 }, dateCell: { flex: 0.85 }, principalInterestCell: { alignItems: 'flex-end', flex: 1.15, textAlign: 'right' }, totalCell: { flex: 1.05, textAlign: 'right' }, installment: { fontWeight: '700' }, date: { fontSize: 11.5 }, amount: { fontSize: 12, fontWeight: '600' }, interest: { fontSize: 11, marginTop: 2 }, totalText: { fontSize: 12, fontWeight: '700' }, reason: { fontSize: 13.5, lineHeight: 20 },
  footer: { borderTopWidth: 1, bottom: 0, flexDirection: 'row', gap: 10, left: 0, paddingHorizontal: 12, paddingTop: 10, position: 'absolute', right: 0 }, voteButton: { alignItems: 'center', borderRadius: 8, borderWidth: 1, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', minWidth: 0, paddingHorizontal: 12, paddingVertical: 12 }, voteButtonText: { flexShrink: 1, lineHeight: 18, textAlign: 'center' },
  modalBackdrop: { alignItems: 'center', backgroundColor: 'rgba(15,23,42,0.58)', flex: 1, justifyContent: 'center', padding: 22 }, otpModal: { borderRadius: 12, borderWidth: 1, padding: 18, width: '100%' }, otpTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center' }, otpDescription: { fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' }, otpLabel: { fontSize: 12.5, marginTop: 18, textAlign: 'center' }, otpDigits: { flexDirection: 'row', gap: 7, justifyContent: 'center', marginTop: 10 }, otpDigit: { alignItems: 'center', borderRadius: 8, borderWidth: 1, height: 48, justifyContent: 'center', width: 40 }, otpDigitText: { fontSize: 22, fontWeight: '800' }, modalActions: { flexDirection: 'row', gap: 10, marginTop: 20 }, modalButton: { alignItems: 'center', borderRadius: 8, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 46, minWidth: 0, paddingHorizontal: 10 }, modalCancel: { fontSize: 14, fontWeight: '700' },
});
