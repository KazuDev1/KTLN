import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AlertCircle, CheckCircle2, Clock3, RefreshCw, Scale, XCircle } from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { apiErrorMessage, financeApi, type ApiBorrowerRescheduleRequest, type ApiRescheduleScheduleItem, type ApiRescheduleStatus } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

const statusCopy: Record<ApiRescheduleStatus, { label: string; description: string; color: string }> = {
  PENDING_VOTE: { label: 'Đang biểu quyết', description: 'Nhà đầu tư đang xem xét phương án trong phiên biểu quyết 48 giờ.', color: modernBankingColors.primary },
  APPROVED: { label: 'Đã được thông qua', description: 'Phương án đã đạt ngưỡng và đang chờ hệ thống áp dụng.', color: '#0EA5E9' },
  APPLYING: { label: 'Đang áp dụng', description: 'Hệ thống đang đối chiếu và cập nhật lịch trả nợ mới.', color: modernBankingColors.warning },
  APPLIED: { label: 'Đã áp dụng', description: 'Lịch trả nợ mới đã được áp dụng thành công.', color: modernBankingColors.success },
  REJECTED: { label: 'Không được thông qua', description: 'Lịch trả nợ hiện tại vẫn được giữ nguyên.', color: modernBankingColors.error },
  APPLY_FAILED: { label: 'Đang chờ xử lý lại', description: 'Lịch hiện tại vẫn có hiệu lực trong khi hệ thống thử lại.', color: '#F97316' },
  CANCELLED: { label: 'Đã hủy', description: 'Yêu cầu cơ cấu đã được hủy.', color: modernBankingColors.textSecondary },
};

function remainingText(seconds: number) {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  return `${hours} giờ ${minutes} phút`;
}

function Schedule({ title, items }: { title: string; items: ApiRescheduleScheduleItem[] }) {
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const border = mode === 'dark' ? 'rgba(255,255,255,0.1)' : theme.border;
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: border }]}>
    <AppText style={styles.cardTitle}>{title}</AppText>
    {items.map((item) => <View key={`${title}-${item.installmentNumber}`} style={[styles.scheduleRow, { borderBottomColor: border }]}>
      <View style={styles.scheduleLeft}><AppText style={styles.installment}>Kỳ {item.installmentNumber}</AppText><AppText color="mutedForeground" style={styles.small}>{formatLocaleDate(item.dueDate, locale)}</AppText></View>
      <View style={styles.scheduleRight}><AppText style={styles.amount}>{formatVnd(item.principal, locale)} gốc</AppText><AppText color="mutedForeground" style={styles.small}>{formatVnd(item.interest, locale)} lãi · Tổng {formatVnd(item.total, locale)}</AppText></View>
    </View>)}
  </View>;
}

export function BorrowerRescheduleStatusScreen() {
  const router = useRouter();
  const { theme, mode } = useAppTheme();
  const params = useLocalSearchParams<{ loanId?: string | string[]; requestId?: string | string[] }>();
  const loanId = Array.isArray(params.loanId) ? params.loanId[0] : params.loanId;
  const requestId = Array.isArray(params.requestId) ? params.requestId[0] : params.requestId;
  const [detail, setDetail] = useState<ApiBorrowerRescheduleRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const border = mode === 'dark' ? 'rgba(255,255,255,0.1)' : theme.border;

  const load = useCallback(async () => {
    if (!loanId) { setError('Thiếu mã khoản vay.'); setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const value = await financeApi.borrowerRescheduleRequest(loanId, requestId);
      setDetail(value); setRemaining(value.remainingSeconds);
    } catch (loadError) { setError(apiErrorMessage(loadError)); }
    finally { setLoading(false); }
  }, [loanId, requestId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    if (detail?.status !== 'PENDING_VOTE') return;
    const timer = setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [detail?.status]);

  if (loading) return <View style={[styles.container, { backgroundColor: theme.background }]}><StatusBar style="light" /><GradientHeader onBack={() => router.back()} title="Yêu cầu cơ cấu" /><View style={styles.center}><IosSpokesSpinner color={theme.primary} size={36} /></View></View>;
  if (error || !detail) return <View style={[styles.container, { backgroundColor: theme.background }]}><StatusBar style="light" /><GradientHeader onBack={() => router.back()} title="Yêu cầu cơ cấu" /><View style={styles.center}><AlertCircle color={theme.destructive} size={38} /><AppText style={styles.error}>{error}</AppText><TouchableOpacity onPress={() => void load()} style={[styles.retry, { backgroundColor: theme.primary }]}><RefreshCw color="#FFF" size={15} /><AppText style={styles.white}>Thử lại</AppText></TouchableOpacity></View></View>;

  const copy = statusCopy[detail.status];
  const StatusIcon = detail.status === 'APPLIED' ? CheckCircle2 : detail.status === 'REJECTED' ? XCircle : Clock3;
  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <StatusBar style="light" /><GradientHeader onBack={() => router.back()} subtitle={`Yêu cầu ${detail.id.slice(-8)}`} title="Theo dõi cơ cấu" />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={[styles.statusCard, { backgroundColor: `${copy.color}14`, borderColor: `${copy.color}55` }]}><StatusIcon color={copy.color} size={23} /><View style={styles.flex}><AppText style={[styles.statusTitle, { color: copy.color }]}>{copy.label}</AppText><AppText color="mutedForeground" style={styles.description}>{detail.applicationMessage ?? copy.description}</AppText>{detail.status === 'PENDING_VOTE' ? <AppText style={[styles.remaining, { color: copy.color }]}>Còn {remainingText(remaining)}</AppText> : null}</View></View>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: border }]}><View style={styles.heading}><Scale color={theme.primary} size={18} /><AppText style={styles.cardTitle}>Tiến độ biểu quyết</AppText></View><View style={styles.progress}><View style={[styles.approve, { width: `${Math.min(100, detail.approveWeight * 100)}%` }]} /></View><View style={styles.spread}><AppText style={styles.approveText}>Đồng ý {(detail.approveWeight * 100).toFixed(2)}%</AppText><AppText style={styles.rejectText}>Từ chối {(detail.rejectWeight * 100).toFixed(2)}%</AppText></View><AppText color="mutedForeground" style={styles.privateNote}>Chỉ hiển thị tỷ lệ tổng hợp, không hiển thị lựa chọn của từng nhà đầu tư.</AppText></View>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: border }]}><AppText style={styles.cardTitle}>Nội dung yêu cầu</AppText><View style={styles.spread}><AppText color="mutedForeground" style={styles.small}>Ngày trả mới</AppText><AppText style={styles.amount}>{formatLocaleDate(detail.requestedFirstDueDate, 'vi')}</AppText></View><View style={styles.spread}><AppText color="mutedForeground" style={styles.small}>Số kỳ bổ sung</AppText><AppText style={styles.amount}>{detail.additionalPeriods} kỳ</AppText></View><AppText color="mutedForeground" style={styles.reason}>{detail.reason}</AppText></View>
      <Schedule items={detail.currentSchedule} title="Lịch hiện tại khi gửi yêu cầu" /><Schedule items={detail.proposedSchedule} title="Lịch dự kiến sau cơ cấu" />
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 }, flex: { flex: 1 }, center: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 }, content: { gap: 6, paddingHorizontal: cardLayout.gutter, paddingTop: 6, paddingBottom: 16 },
  statusCard: { alignItems: 'flex-start', borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 11, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }, statusTitle: { fontSize: 16, fontWeight: '800' }, description: { fontSize: 13.5, lineHeight: 20, marginTop: 4 }, remaining: { fontSize: 14, fontWeight: '700', marginTop: 8 },
  card: { borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, gap: 10, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }, cardTitle: { fontSize: 15, fontWeight: '700' }, heading: { alignItems: 'center', flexDirection: 'row', gap: 7 }, progress: { backgroundColor: modernBankingColors.errorBackground, borderRadius: 5, height: 9, overflow: 'hidden' }, approve: { backgroundColor: modernBankingColors.success, height: '100%' }, spread: { flexDirection: 'row', gap: 10, justifyContent: 'space-between' }, approveText: { color: modernBankingColors.success, fontSize: 12.5, fontWeight: '700' }, rejectText: { color: modernBankingColors.error, fontSize: 12.5, fontWeight: '700' }, privateNote: { fontSize: 12, lineHeight: 17 }, reason: { fontSize: 13.5, lineHeight: 20 },
  scheduleRow: { borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, paddingVertical: 10 }, scheduleLeft: { flex: 0.8 }, scheduleRight: { alignItems: 'flex-end', flex: 1.4 }, installment: { fontSize: 13.5, fontWeight: '700' }, amount: { fontSize: 13, fontWeight: '700' }, small: { fontSize: 12, marginTop: 2 },
  error: { fontSize: 14, marginTop: 10, textAlign: 'center' }, retry: { alignItems: 'center', borderRadius: 9, flexDirection: 'row', gap: 6, marginTop: 14, paddingHorizontal: 16, paddingVertical: 11 }, white: { color: '#FFF', fontSize: 14, fontWeight: '700' },
});
