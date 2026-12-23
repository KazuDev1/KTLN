import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertTriangle, ArrowLeftRight, CalendarCheck, Info, Send } from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import type { ApiRescheduleScheduleItem } from '@/features/finance/api/finance.api';
import { apiErrorMessage, financeApi } from '@/features/finance/api/finance.api';
import { generateCurrentSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useReschedulePreviewStore } from '@/features/finance/stores/reschedule-preview.store';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

function ScheduleSection({ title, items }: { title: string; items: ApiRescheduleScheduleItem[] }) {
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const borderColor = mode === 'dark' ? 'rgba(255,255,255,0.1)' : theme.border;
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
    <AppText style={styles.cardTitle}>{title}</AppText>
    <View style={[styles.tableHeader, { borderBottomColor: borderColor }]}>
      <AppText color="mutedForeground" style={[styles.cell, styles.periodCell]}>Kỳ</AppText>
      <AppText color="mutedForeground" style={[styles.cell, styles.dateCell]}>Ngày trả</AppText>
      <AppText color="mutedForeground" style={[styles.cell, styles.moneyCell]}>Gốc / Lãi</AppText>
      <AppText color="mutedForeground" style={[styles.cell, styles.totalCell]}>Tổng</AppText>
    </View>
    {items.map((item) => <View key={`${title}-${item.installmentNumber}`} style={[styles.tableRow, { borderBottomColor: borderColor }]}>
      <AppText style={[styles.cell, styles.periodCell]}>{item.installmentNumber}</AppText>
      <AppText style={[styles.cell, styles.dateCell]}>{formatLocaleDate(item.dueDate, locale)}</AppText>
      <View style={[styles.cell, styles.moneyCell]}>
        <AppText style={styles.moneyText}>{formatVnd(item.principal, locale)}</AppText>
        <AppText color="mutedForeground" style={styles.interestText}>{formatVnd(item.interest, locale)}</AppText>
      </View>
      <AppText style={[styles.cell, styles.totalCell, styles.totalText]}>{formatVnd(item.total, locale)}</AppText>
    </View>)}
  </View>;
}

export function RestructuringPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const params = useLocalSearchParams<{ loanId?: string | string[] }>();
  const routeLoanId = Array.isArray(params.loanId) ? params.loanId[0] : params.loanId;
  const state = useReschedulePreviewStore();
  const currentUserId = useAuthStore((auth) => auth.currentUser?.id);
  const [submitting, setSubmitting] = useState(false);
  const isDark = mode === 'dark';
  const valid = Boolean(routeLoanId && state.loanId === routeLoanId && state.preview && state.input && state.eligibility);
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else if (routeLoanId) router.replace(`/loans/restructuring-request?loanId=${routeLoanId}`);
    else router.replace('/(app)/(tabs)/loans');
  }, [routeLoanId, router]);

  if (!valid || !state.preview || !state.input || !state.eligibility) return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <StatusBar style="light" /><GradientHeader onBack={back} title="Phương án cơ cấu" />
    <View style={styles.empty}><AlertTriangle color={modernBankingColors.warning} size={38} />
      <AppText style={styles.emptyTitle}>Phương án không còn khả dụng</AppText>
      <AppText color="mutedForeground" style={styles.emptyText}>Vui lòng quay lại nhập thông tin và lập lại phương án mới.</AppText>
      <TouchableOpacity onPress={back} style={[styles.primaryButton, { backgroundColor: theme.primary }]}><AppText style={styles.primaryText}>Quay lại</AppText></TouchableOpacity>
    </View>
  </View>;

  const preview = state.preview;
  const currentTotals = preview.currentUnpaidSchedule.reduce((sum, item) => ({
    principal: sum.principal + item.principal, interest: sum.interest + item.interest,
  }), { principal: 0, interest: 0 });
  const borderColor = isDark ? 'rgba(255,255,255,0.1)' : theme.border;
  const submitRequest = async () => {
    if (submitting || !state.loanId || !state.preview || !state.input) return;
    setSubmitting(true);
    try {
      if (!currentUserId) throw new Error('Không xác định được tài khoản đang đăng nhập.');
      const smartOtp = await generateCurrentSmartOtp(currentUserId);
      if (!smartOtp) throw new Error('Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.');
      const submitted = await financeApi.submitRescheduleRequest(state.loanId, {
        proposalToken: state.preview.proposalToken,
        proposalHash: state.preview.proposalHash,
        reason: state.input.reason,
        smartOtp,
      });
      state.clear();
      Alert.alert('Đã gửi yêu cầu', 'Phiên biểu quyết 48 giờ đã được mở cho các nhà đầu tư có quyền biểu quyết.', [
        { text: 'Theo dõi yêu cầu', onPress: () => router.replace(`/loans/reschedule-status?loanId=${routeLoanId}&requestId=${submitted.id}`) },
      ]);
    } catch (error) {
      Alert.alert('Không thể gửi yêu cầu', apiErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return <View style={[styles.container, { backgroundColor: theme.background }]}>
    <StatusBar style="light" /><GradientHeader onBack={back} title="Phương án cơ cấu" />
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 100 }]}>
      <View style={[styles.notice, { backgroundColor: isDark ? 'rgba(245,158,11,0.1)' : modernBankingColors.warningBackground, borderColor: '#FCD34D' }]}>
        <Info color={modernBankingColors.warning} size={18} /><AppText style={styles.noticeText}>Đây là phương án dự kiến. Sau khi gửi, phương án phải được nhà đầu tư biểu quyết chấp thuận trước khi có hiệu lực.</AppText>
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
        <View style={styles.titleRow}><ArrowLeftRight color={theme.primary} size={18} /><AppText style={styles.cardTitle}>Tổng quan thay đổi</AppText></View>
        {state.loanCode ? <AppText color="mutedForeground" style={styles.caption}>Khoản vay {state.loanCode}</AppText> : null}
        <View style={styles.comparisonRow}><View style={styles.comparisonColumn}><AppText color="mutedForeground" style={styles.caption}>Đáo hạn hiện tại</AppText><AppText style={styles.value}>{formatLocaleDate(state.eligibility.currentMaturityDate, locale)}</AppText></View>
          <View style={styles.comparisonColumn}><AppText color="mutedForeground" style={styles.caption}>Đáo hạn mới</AppText><AppText style={[styles.value, { color: theme.primary }]}>{formatLocaleDate(preview.newMaturityDate, locale)}</AppText></View></View>
        <View style={styles.comparisonRow}><View style={styles.comparisonColumn}><AppText color="mutedForeground" style={styles.caption}>Số kỳ hiện tại</AppText><AppText style={styles.value}>{preview.currentUnpaidSchedule.length} kỳ</AppText></View>
          <View style={styles.comparisonColumn}><AppText color="mutedForeground" style={styles.caption}>Số kỳ sau cơ cấu</AppText><AppText style={[styles.value, { color: theme.primary }]}>{preview.resultingPeriodCount} kỳ</AppText></View></View>
      </View>

      <ScheduleSection items={preview.currentUnpaidSchedule} title="Lịch hiện tại chưa thanh toán" />
      <ScheduleSection items={preview.proposedSchedule} title="Lịch dự kiến sau cơ cấu" />

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}>
        <View style={styles.titleRow}><CalendarCheck color={theme.primary} size={18} /><AppText style={styles.cardTitle}>Tổng nghĩa vụ trong lịch</AppText></View>
        <View style={styles.summaryHeader}><AppText color="mutedForeground" style={styles.summaryLabel}>{' '}</AppText><AppText color="mutedForeground" style={styles.summaryValue}>Hiện tại</AppText><AppText color="mutedForeground" style={styles.summaryValue}>Dự kiến</AppText></View>
        <View style={styles.summaryRow}><AppText style={styles.summaryLabel}>Tổng gốc</AppText><AppText style={styles.summaryValue}>{formatVnd(currentTotals.principal, locale)}</AppText><AppText style={styles.summaryValue}>{formatVnd(preview.totals.principal, locale)}</AppText></View>
        <View style={styles.summaryRow}><AppText style={styles.summaryLabel}>Tổng lãi</AppText><AppText style={styles.summaryValue}>{formatVnd(currentTotals.interest, locale)}</AppText><AppText style={styles.summaryValue}>{formatVnd(preview.totals.interest, locale)}</AppText></View>
        {preview.legacyPenaltyOutstanding > 0 ? <View style={[styles.penalty, { backgroundColor: isDark ? 'rgba(239,68,68,0.1)' : modernBankingColors.errorBackground }]}><AppText style={styles.penaltyText}>Tiền phạt thanh toán riêng: {formatVnd(preview.legacyPenaltyOutstanding, locale)}</AppText></View> : null}
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor }]}><AppText style={styles.cardTitle}>Lý do đề nghị</AppText><AppText color="mutedForeground" style={styles.reason}>{state.input.reason}</AppText></View>
    </ScrollView>
    <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: borderColor, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <TouchableOpacity disabled={submitting} onPress={() => void submitRequest()} style={[styles.primaryButton, { backgroundColor: theme.primary, opacity: submitting ? 0.6 : 1 }]}>
        <Send color={modernBankingColors.white} size={16} /><AppText style={styles.primaryText}>{submitting ? 'Đang xác nhận...' : 'Xác nhận & gửi yêu cầu'}</AppText>
      </TouchableOpacity>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 }, content: { gap: 8, paddingHorizontal: 12, paddingTop: 8 }, empty: { alignItems: 'center', flex: 1, justifyContent: 'center', padding: 28 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginTop: 12 }, emptyText: { fontSize: 13.5, lineHeight: 20, marginBottom: 16, marginTop: 5, textAlign: 'center' },
  notice: { alignItems: 'flex-start', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 9, paddingHorizontal: 12, paddingVertical: 11 }, noticeText: { color: '#92400E', flex: 1, fontSize: 12.5, lineHeight: 18 },
  card: { borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, gap: 11, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }, cardTitle: { fontSize: 15, fontWeight: '700' }, titleRow: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  comparisonRow: { flexDirection: 'row', gap: 10 }, comparisonColumn: { flex: 1 }, caption: { fontSize: 12 }, value: { fontSize: 14, fontWeight: '700', marginTop: 3 },
  tableHeader: { borderBottomWidth: 1, flexDirection: 'row', paddingBottom: 8 }, tableRow: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingVertical: 9 },
  cell: { flex: 1, fontSize: 12 }, periodCell: { flex: 0.3 }, dateCell: { flex: 0.85 }, moneyCell: { alignItems: 'flex-end', flex: 1.15, textAlign: 'right' }, totalCell: { flex: 1.05, textAlign: 'right' }, totalText: { fontSize: 12.5, fontWeight: '700' }, moneyText: { fontSize: 12, fontWeight: '600' }, interestText: { fontSize: 11, marginTop: 2 },
  summaryHeader: { flexDirection: 'row' }, summaryRow: { flexDirection: 'row' }, summaryLabel: { flex: 1, fontSize: 12.5 }, summaryValue: { flex: 1.1, fontSize: 12.5, fontWeight: '600', textAlign: 'right' },
  penalty: { borderRadius: 8, padding: 10 }, penaltyText: { color: modernBankingColors.error, fontSize: 12.5, fontWeight: '600' }, reason: { fontSize: 13.5, lineHeight: 20 },
  footer: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 12, position: 'absolute', bottom: 0, left: 0, right: 0 }, primaryButton: { alignItems: 'center', borderRadius: 10, flexDirection: 'row', gap: 7, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 14 },
  primaryText: { color: modernBankingColors.white, fontSize: 15.5, fontWeight: '700' },
});
