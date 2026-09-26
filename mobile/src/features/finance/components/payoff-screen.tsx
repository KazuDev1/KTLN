import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, CheckCircle2, LockKeyhole, RefreshCw, ShieldCheck, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  type ApiPayoffQuote,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { generateSmartOtp } from '@/features/auth/services/smart-otp-generator';

function secureUuid() {
  const secureCrypto = globalThis.crypto as Crypto | undefined;
  if (secureCrypto?.randomUUID) return secureCrypto.randomUUID();
  if (secureCrypto?.getRandomValues) {
    const bytes = secureCrypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `payoff-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function PayoffScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const pinInputRef = useRef<TextInput>(null);
  const idempotencyRef = useRef<{ quoteToken: string; key: string } | null>(null);
  const [quote, setQuote] = useState<ApiPayoffQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [pin, setPin] = useState('');
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const fetchQuote = useCallback(async () => {
    if (!loanId) {
      setLoadError(new Error('LOAN_ID_REQUIRED'));
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const next = await financeApi.payoffQuote(loanId);
      setQuote(next);
      if (idempotencyRef.current?.quoteToken !== next.quoteToken) {
        idempotencyRef.current = { quoteToken: next.quoteToken, key: secureUuid() };
      }
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useEffect(() => {
    void fetchQuote();
  }, [fetchQuote]);

  useEffect(() => {
    if (pinModalVisible) {
      const focus = setTimeout(() => pinInputRef.current?.focus(), 120);
      return () => clearTimeout(focus);
    }
  }, [pinModalVisible]);

  const closePinModal = () => {
    if (submitting) return;
    Keyboard.dismiss();
    setPinModalVisible(false);
    setPin('');
    setMessage(null);
  };

  const submitPayoff = async (pinValue: string) => {
    if (!loanId || !quote || submitting || !userId) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await accountSecurityApi.verifyTransactionPin(pinValue);
      const securityStatus = await accountSecurityApi.getStatus();
      if (!securityStatus.smartOtpEnabled) {
        throw new Error('Bạn cần kích hoạt Smart OTP trước khi tất toán khoản vay.');
      }
      const credential = await smartOtpStorage.getSmartOtpSecret(userId);
      if (!credential) {
        throw new Error('Không tìm thấy khóa Smart OTP trên thiết bị. Vui lòng kích hoạt lại Smart OTP.');
      }
      const smartOtp = generateSmartOtp(credential);
      const requestKey = idempotencyRef.current?.quoteToken === quote.quoteToken
        ? idempotencyRef.current.key
        : secureUuid();
      idempotencyRef.current = { quoteToken: quote.quoteToken, key: requestKey };
      await financeApi.requestFullPayoff(loanId, {
        idempotencyKey: requestKey,
        quoteToken: quote.quoteToken,
        smartOtp,
        transactionPin: pinValue,
      });
      Keyboard.dismiss();
      setPinModalVisible(false);
      setPin('');
      setSuccess(true);
    } catch (error) {
      setPin('');
      if ((error as { code?: string })?.code === 'PAYOFF_QUOTE_STALE') {
        await fetchQuote();
        setPinModalVisible(false);
        Alert.alert(
          'Báo giá đã thay đổi',
          'Số tiền tất toán mới đã được tải. Vui lòng kiểm tra lại bảng kê trước khi xác nhận.',
        );
      } else {
        setMessage(error instanceof Error && !(error as { code?: string }).code
          ? error.message
          : apiErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinChange = (value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      void submitPayoff(cleaned);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else if (loanId) router.replace(`/loans/${loanId}`);
    else router.replace('/(app)/(tabs)/loans');
  };

  if (loading && !quote) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader onBack={handleBack} title="Tất toán khoản vay" subtitle="Đang tính nghĩa vụ còn lại..." />
        <View style={styles.center}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={styles.loadingText}>Đang lấy báo giá chính thức từ Core Banking...</AppText>
        </View>
      </View>
    );
  }

  if (!quote) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader onBack={handleBack} title="Tất toán khoản vay" subtitle="Không thể lấy báo giá" />
        <View style={styles.center}>
          <AlertCircle color={theme.destructive} size={34} />
          <AppText style={styles.errorTitle}>Không thể tính số tiền tất toán</AppText>
          <AppText color="mutedForeground" style={styles.errorText}>{apiErrorMessage(loadError)}</AppText>
          <TouchableOpacity style={[styles.retryButton, { backgroundColor: theme.primary }]} onPress={() => void fetchQuote()}>
            <RefreshCw color="#FFFFFF" size={15} />
            <AppText style={styles.retryText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const expired = new Date(quote.validUntil).getTime() <= Date.now();
  const row = (label: string, amount: number, emphasized = false) => (
    <View style={styles.amountRow} key={label}>
      <AppText style={[styles.rowLabel, { color: emphasized ? theme.foreground : theme.mutedForeground, fontWeight: emphasized ? '700' : '500' }]}>{label}</AppText>
      <AppText style={[styles.rowValue, { color: theme.foreground, fontWeight: emphasized ? '700' : '600' }]}>{formatVnd(amount)}</AppText>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader onBack={handleBack} title="Tất toán khoản vay" subtitle="Kiểm tra số tiền cần thanh toán" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 18) + 28 }]}>
        <View style={[styles.quoteCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeading}>
            <ShieldCheck color="#10B981" size={18} />
            <AppText style={[styles.cardTitle, { color: theme.foreground }]}>Bảng kê tất toán</AppText>
          </View>
          {row('Dư nợ gốc', quote.outstandingPrincipal)}
          {row('Lãi đã phát sinh', quote.accruedInterest)}
          {row('Lãi quá hạn chưa trả', quote.overdueInterest)}
          {row('Phí phạt', quote.lateFees)}
          {row('Phí khác', quote.otherFees)}
          <View style={[styles.separator, { borderColor: theme.border }]} />
          {row('Tổng tiền tất toán', quote.totalPayoffAmount, true)}
          <AppText color="mutedForeground" style={styles.expiryText}>
            {expired ? 'Báo giá đã hết hạn. Tải lại để xem số tiền hiện tại.' : 'Báo giá có hiệu lực trong thời gian ngắn và sẽ được kiểm tra lại khi xác nhận.'}
          </AppText>
        </View>

        <View style={[styles.warningCard, { backgroundColor: isDark ? 'rgba(245,158,11,0.10)' : '#FFFBEB', borderColor: isDark ? 'rgba(245,158,11,0.25)' : '#FDE68A' }]}>
          <AlertCircle color="#D97706" size={17} />
          <AppText style={styles.warningText}>Sau khi tất toán thành công, khoản vay sẽ được hoàn tất và bạn không cần thanh toán các kỳ tiếp theo.</AppText>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          disabled={loading || submitting || expired}
          onPress={() => { setMessage(null); setPin(''); setPinModalVisible(true); }}
          style={[styles.confirmButton, { backgroundColor: theme.primary, opacity: loading || submitting || expired ? 0.55 : 1 }]}
        >
          {loading || submitting ? <ActivityIndicator color="#FFFFFF" /> : <CheckCircle2 color="#FFFFFF" size={17} />}
          <AppText style={styles.confirmText}>{submitting ? 'Đang xử lý...' : 'Xác nhận tất toán'}</AppText>
        </TouchableOpacity>
        <TouchableOpacity disabled={loading || submitting} onPress={() => void fetchQuote()} style={styles.refreshQuote}>
          <RefreshCw color={theme.mutedForeground} size={14} />
          <AppText color="mutedForeground" style={styles.refreshText}>Cập nhật báo giá</AppText>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={pinModalVisible} transparent animationType="slide" onRequestClose={closePinModal}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.modalHeading}>
              <View style={[styles.lockIcon, { backgroundColor: `${theme.primary}18` }]}><LockKeyhole color={theme.primary} size={18} /></View>
              <AppText style={[styles.modalTitle, { color: theme.foreground }]}>Xác thực giao dịch</AppText>
              <TouchableOpacity onPress={closePinModal} disabled={submitting} style={styles.closeButton}><X color={theme.mutedForeground} size={20} /></TouchableOpacity>
            </View>
            <AppText color="mutedForeground" style={styles.modalDescription}>Nhập Transaction PIN để xác nhận tất toán khoản vay.</AppText>
            <TextInput
              ref={pinInputRef}
              value={pin}
              onChangeText={handlePinChange}
              editable={!submitting}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              placeholder="••••••"
              placeholderTextColor={theme.mutedForeground}
              style={[styles.pinInput, { color: theme.foreground, borderColor: message ? theme.destructive : theme.border, backgroundColor: theme.background }]}
            />
            {message ? <AppText style={[styles.modalError, { color: theme.destructive }]}>{message}</AppText> : null}
            {submitting ? <ActivityIndicator color={theme.primary} style={{ marginTop: 12 }} /> : null}
            <AppText color="mutedForeground" style={styles.otpNote}>Smart OTP được tạo an toàn trên thiết bị và không truyền qua điều hướng.</AppText>
          </View>
        </View>
      </Modal>

      <Modal visible={success} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={[styles.successCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.successIcon}><CheckCircle2 color="#10B981" size={34} /></View>
            <AppText style={[styles.successTitle, { color: theme.foreground }]}>Tất toán thành công</AppText>
            <AppText color="mutedForeground" style={styles.successBody}>Khoản vay đã được thanh toán toàn bộ.</AppText>
            <TouchableOpacity
              style={[styles.confirmButton, { backgroundColor: '#10B981', marginTop: 20 }]}
              onPress={() => { setSuccess(false); if (loanId) router.replace(`/loans/${loanId}`); else router.back(); }}
            >
              <AppText style={styles.confirmText}>Xem khoản vay</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  loadingText: { textAlign: 'center', marginTop: 12, fontSize: 12.5 },
  errorTitle: { marginTop: 12, fontSize: 15, fontWeight: '700' },
  errorText: { marginTop: 6, textAlign: 'center', fontSize: 12 },
  retryButton: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 16, borderRadius: 10, paddingHorizontal: 16, height: 42 },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  scroll: { padding: 16, gap: 14 },
  quoteCard: { borderWidth: 1, borderRadius: 16, padding: 16 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 12 },
  rowLabel: { fontSize: 12.5, flex: 1 },
  rowValue: { fontSize: 13, textAlign: 'right' },
  separator: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: 8 },
  expiryText: { fontSize: 10.5, lineHeight: 16, marginTop: 8 },
  warningCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderWidth: 1, borderRadius: 12, padding: 12 },
  warningText: { flex: 1, color: '#92400E', fontSize: 11.5, lineHeight: 17 },
  confirmButton: { height: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  confirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  refreshQuote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 7 },
  refreshText: { fontSize: 11.5, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(2, 6, 23, 0.58)', justifyContent: 'center', paddingHorizontal: 24 },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 20 },
  modalHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lockIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  modalTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  closeButton: { padding: 3 },
  modalDescription: { marginTop: 14, fontSize: 12, lineHeight: 18 },
  pinInput: { borderWidth: 1, borderRadius: 12, height: 54, marginTop: 16, textAlign: 'center', fontSize: 22, letterSpacing: 10 },
  modalError: { marginTop: 9, fontSize: 11.5, textAlign: 'center' },
  otpNote: { marginTop: 14, fontSize: 10.5, lineHeight: 15, textAlign: 'center' },
  successCard: { borderWidth: 1, borderRadius: 18, padding: 22, alignItems: 'center' },
  successIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(16,185,129,0.12)', alignItems: 'center', justifyContent: 'center' },
  successTitle: { marginTop: 14, fontSize: 18, fontWeight: '800' },
  successBody: { marginTop: 6, textAlign: 'center', fontSize: 12.5 },
});
