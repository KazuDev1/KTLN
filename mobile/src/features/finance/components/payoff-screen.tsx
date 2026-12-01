import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoanDetail,
  type ApiPayoffQuote,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { earlySettlementDisplayRows, isPayoffQuoteExpired } from '@/features/finance/utils/early-settlement-display';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { generateSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { FinancialExplanationSheet } from '@/features/finance/components/financial-explanation-sheet';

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
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((state) => state.currentUser?.id);

  const { loanId: rawLoanId } = useLocalSearchParams<{ loanId?: string }>();
  const [loanId, setLoanId] = useState<string | null>(rawLoanId || null);
  const [loanDetail, setLoanDetail] = useState<ApiLoanDetail | null>(null);

  const submittingRef = useRef(false);
  const [quoteExpired, setQuoteExpired] = useState(false);

  const pinInputRef = useRef<TextInput>(null);
  const idempotencyRef = useRef<{ quoteToken: string; key: string } | null>(null);

  const [quote, setQuote] = useState<ApiPayoffQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [noActiveLoan, setNoActiveLoan] = useState(false);

  const [pin, setPin] = useState('');
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [allocationPending, setAllocationPending] = useState(false);
  const [settlementAttempted, setSettlementAttempted] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  // Keyboard listener
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const fetchQuote = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    setLoadError(null);
    setNoActiveLoan(false);

    try {
      let targetLoanId = loanId;
      if (!targetLoanId) {
        const loansRes = await financeApi.borrowerLoans({ limit: 10 });
        const activeLoan = loansRes.items?.find((l) => ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(l.status));
        if (activeLoan) {
          targetLoanId = activeLoan.id;
          setLoanId(activeLoan.id);
        } else {
          setNoActiveLoan(true);
          setLoading(false);
          setRefreshing(false);
          return;
        }
      }

      const [quoteData, detailData] = await Promise.all([
        financeApi.payoffQuote(targetLoanId),
        financeApi.borrowerLoanDetail(targetLoanId).catch(() => null),
        isRefresh ? new Promise((resolve) => setTimeout(resolve, 400)) : Promise.resolve(),
      ]);

      setQuote(quoteData);
      setSettlementAttempted(false);
      if (detailData) setLoanDetail(detailData);

      if (idempotencyRef.current?.quoteToken !== quoteData.quoteToken) {
        idempotencyRef.current = { quoteToken: quoteData.quoteToken, key: secureUuid() };
      }
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loanId]);

  useEffect(() => {
    const timer = setTimeout(() => void fetchQuote(), 0);
    return () => clearTimeout(timer);
  }, [fetchQuote]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchQuote(true);
  }, [fetchQuote]);

  useEffect(() => {
    if (pinModalVisible) {
      const focus = setTimeout(() => pinInputRef.current?.focus(), 120);
      return () => clearTimeout(focus);
    }
  }, [pinModalVisible]);

  useEffect(() => {
    if (!quote) return;
    const update = () => setQuoteExpired(isPayoffQuoteExpired(quote.validUntil, Date.now()));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [quote]);

  const closePinModal = () => {
    if (submitting) return;
    Keyboard.dismiss();
    setPinModalVisible(false);
    setPin('');
    setMessage(null);
    setKeyboardHeight(0);
  };

  const submitPayoff = async (pinValue: string) => {
    const effectiveLoanId = loanId || quote?.loanId;
    if (!effectiveLoanId || !quote || submittingRef.current || !userId) return;
    submittingRef.current = true;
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
      setSettlementAttempted(true);
      const result = await financeApi.requestFullPayoff(effectiveLoanId, {
        idempotencyKey: requestKey,
        quoteToken: quote.quoteToken,
        smartOtp,
        transactionPin: pinValue,
      });
      if (!result.success) throw new Error('Giao dịch đang được đối soát. Vui lòng thử lại với cùng báo giá để kiểm tra kết quả.');
      setAllocationPending(result.allocationStatus !== 'COMPLETED');
      Keyboard.dismiss();
      setPinModalVisible(false);
      setPin('');
      setKeyboardHeight(0);
      setSuccess(true);
    } catch (error) {
      setPin('');
      if ((error as { code?: string })?.code === 'PAYOFF_QUOTE_STALE') {
        await fetchQuote();
        setPinModalVisible(false);
        setKeyboardHeight(0);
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
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handlePinChange = (value: string) => {
    const cleaned = value.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length < 6) setMessage(null);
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

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

  if (loading && !quote && !noActiveLoan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader rightIcon={X} onRightPress={handleBack} title="Tất toán khoản vay" subtitle="Đang tính nghĩa vụ còn lại..." />
        <View style={styles.center}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={styles.loadingText}>
            Đang lấy báo giá chính thức từ hệ thống...
          </AppText>
        </View>
      </View>
    );
  }

  if (noActiveLoan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader rightIcon={X} onRightPress={handleBack} title="Tất toán khoản vay" subtitle="Không có khoản vay cần tất toán" />
        <View style={styles.center}>
          <View style={[styles.emptyIconBox, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground }]}>
            <CheckCircle2 color={modernBankingColors.success} size={36} />
          </View>
          <AppText style={[styles.errorTitle, { color: theme.foreground }]}>Không có khoản vay cần tất toán</AppText>
          <AppText color="mutedForeground" style={styles.errorText}>
            Bạn hiện không có khoản vay nào đang hoạt động cần tất toán trước hạn.
          </AppText>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: theme.primary }]}
            onPress={() => router.replace('/(app)/(tabs)/loans')}
          >
            <AppText style={styles.retryText}>Xem danh sách khoản vay</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!quote) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader rightIcon={X} onRightPress={handleBack} title="Tất toán khoản vay" subtitle="Không thể lấy báo giá" />
        <View style={styles.center}>
          <AlertCircle color={theme.destructive} size={34} />
          <AppText style={[styles.errorTitle, { color: theme.foreground }]}>Không thể tính số tiền tất toán</AppText>
          <AppText color="mutedForeground" style={styles.errorText}>{apiErrorMessage(loadError)}</AppText>
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: theme.primary }]}
            onPress={() => void fetchQuote()}
          >
            <RefreshCw color={modernBankingColors.white} size={15} />
            <AppText style={styles.retryText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const expired = quoteExpired;
  const effectiveLoanId = loanId || quote.loanId;
  const loanCode = loanDetail?.referenceCode
    ? `#${loanDetail.referenceCode}`
    : effectiveLoanId
    ? `#${effectiveLoanId.slice(0, 8).toUpperCase()}`
    : '';
  const hasDistinctPurpose = Boolean(
    loanDetail?.purpose &&
    loanDetail.purpose.trim() !== '' &&
    loanDetail.purpose !== loanDetail.loanProductName,
  );
  const displayPurpose = hasDistinctPurpose
    ? loanDetail!.purpose
    : (loanDetail?.loanProductName || 'Tất toán khoản vay');
  const displaySubtitle = hasDistinctPurpose
    ? `${loanCode}${loanDetail?.loanProductName ? ` · ${loanDetail.loanProductName}` : ''}`
    : `${loanCode} · Hợp đồng vay P2P`;

  const payoffComponents = earlySettlementDisplayRows(quote);
  const payoffFormulaLines = payoffComponents.length > 0
    ? [
        `Tổng tất toán = ${payoffComponents.map((item) => item.label).join(' + ')}`,
        `${payoffComponents.map((item) => formatVnd(item.amount, locale)).join(' + ')} = ${formatVnd(quote.totalPayoffAmount, locale)}`,
      ]
    : [`Tổng tất toán = ${formatVnd(quote.totalPayoffAmount, locale)}`];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader
        rightIcon={X}
        onRightPress={handleBack}
        title="Tất toán khoản vay"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 68 },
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
          {/* Policy Notice Card (Thông báo quy định phí tất toán trước hạn) */}
          <View
            style={[
              styles.policyNoticeCard,
              {
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.08)' : modernBankingColors.primaryLight,
                borderColor: isDark ? 'rgba(59, 130, 246, 0.22)' : '#BFDBFE',
              },
            ]}
          >
            <View
              style={[
                styles.policyIconBox,
                { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.16)' : '#DBEAFE' },
              ]}
            >
              <Info color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={[styles.policyNoticeTitle, { color: isDark ? '#93C5FD' : modernBankingColors.primary }]}>
                Quy định phí tất toán trước hạn
              </AppText>
              <AppText style={[styles.policyNoticeText, { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textPrimary }]}>
                Phí trả nợ trước hạn được áp dụng nhằm bù đắp một phần lợi ích của nhà đầu tư khi khoản vay kết thúc trước ngày đáo hạn.
              </AppText>
            </View>
          </View>

          {/* Section 1: Tổng quan số tiền tất toán (Hero) */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15`,
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : `${theme.primary}30`,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <ShieldCheck color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <AppText numberOfLines={1} style={[styles.heroTitle, { color: theme.foreground }]}>
                    {displayPurpose}
                  </AppText>
                  <AppText
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[styles.heroSubTitle, { color: theme.mutedForeground }]}
                  >
                    {displaySubtitle}
                  </AppText>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: expired
                      ? (isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground)
                      : (isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground),
                    borderColor: expired
                      ? (isDark ? 'rgba(239, 68, 68, 0.28)' : modernBankingColors.border)
                      : (isDark ? 'rgba(16, 185, 129, 0.28)' : modernBankingColors.border),
                  },
                ]}
              >
                {expired ? (
                  <AlertCircle color={modernBankingColors.error} size={11} strokeWidth={2.4} />
                ) : (
                  <CheckCircle2 color={modernBankingColors.success} size={11} strokeWidth={2.4} />
                )}
                <AppText
                  style={[
                    styles.statusBadgeText,
                    { color: expired ? modernBankingColors.error : modernBankingColors.success },
                  ]}
                >
                  {expired ? 'Hết hiệu lực' : 'Báo giá hợp lệ'}
                </AppText>
              </View>
            </View>

            <View style={styles.amountDisplaySection}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                TỔNG TIỀN TẤT TOÁN TOÀN BỘ
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(quote.totalPayoffAmount, locale)}
              </AppText>
              <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
                {settlementAttempted ? 'Bạn có thể kiểm tra lại giao dịch với cùng báo giá; hệ thống sẽ trả kết quả đã xử lý.' : expired
                  ? 'Báo giá đã hết hạn. Vui lòng bấm Cập nhật báo giá bên dưới.'
                  : 'Báo giá có hiệu lực trong thời gian ngắn và sẽ được kiểm tra lại khi xác nhận.'}
              </AppText>
            </View>

            {/* Metrics Strip chuẩn màn hình chi tiết */}
            <View
              style={[
                styles.metricsStrip,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
                  borderColor: dividerColor,
                },
              ]}
            >
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>DƯ NỢ GỐC</AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {formatVnd(quote.outstandingPrincipal, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI CHƯA ĐẾN HẠN</AppText>
                <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>
                  {formatVnd(quote.accruedNotDueInterest ?? quote.accruedInterest, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN QUÁ HẠN</AppText>
                <AppText
                  style={[
                    styles.metricVal,
                    { color: quote.lateFees > 0 ? modernBankingColors.error : theme.foreground },
                  ]}
                >
                  {formatVnd(quote.lateFees, locale)}
                </AppText>
              </View>
            </View>
          </View>

          {/* Section 2: Bảng kê chi tiết tất toán */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <ReceiptText color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Bảng kê chi tiết tất toán
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    Cấu thành toàn bộ nghĩa vụ tài chính cần thanh toán
                  </AppText>
                </View>
              </View>
            </View>

            <View style={styles.detailList}>
              {payoffComponents.map((row) => <React.Fragment key={row.label}>
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{row.label}:</AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(row.amount, locale)}</AppText>
                </View>
                <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
              </React.Fragment>)}
              {/* Hàng tổng cộng nổi bật */}
              <View style={[styles.detailRow, { minHeight: 36, paddingTop: 6 }]}>
                <AppText style={[styles.detailKeyTotal, { color: theme.foreground }]}>
                  Tổng tiền tất toán:
                </AppText>
                <AppText style={[styles.detailValTotal, { color: theme.primary }]}>
                  {formatVnd(quote.totalPayoffAmount, locale)}
                </AppText>
              </View>
            </View>
            <FinancialExplanationSheet
              locale={locale}
              title="Cách tính số tiền tất toán"
              formulaLines={payoffFormulaLines}
              lines={[
                ...payoffComponents,
                { label: 'Tổng tất toán', amount: quote.totalPayoffAmount },
              ]}
              buttonLabel="Xem cách tính số tiền tất toán"
            />
          </View>

          {/* Section 3: Phương thức & Nguồn thanh toán */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <Wallet color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Phương thức thanh toán
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    Khấu trừ số dư khả dụng ví điện tử
                  </AppText>
                </View>
              </View>
            </View>

            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Nguồn tiền thanh toán:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>Ví PERA</AppText>
              </View>

              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương thức xác thực:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>Mã PIN + Smart OTP</AppText>
              </View>
            </View>
          </View>

          {/* Section 4: Lưu ý quan trọng */}
          <View style={[styles.sectionBlock, { borderBottomWidth: 0, paddingBottom: 6 }]}>
            <View
              style={[
                styles.aiNoteBox,
                {
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : modernBankingColors.warningBackground,
                  borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : modernBankingColors.border,
                },
              ]}
            >
              <AlertCircle color={isDark ? '#FBBF24' : modernBankingColors.warning} size={15} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <AppText
                  style={[
                    styles.aiNoteTitle,
                    { color: isDark ? '#FDE68A' : '#92400E' },
                  ]}
                >
                  Lưu ý khi tất toán khoản vay
                </AppText>
                <AppText
                  style={[
                    styles.aiNoteText,
                    { color: isDark ? '#E2E8F0' : modernBankingColors.warning },
                  ]}
                >
                  Sau khi tất toán thành công, hợp đồng vay sẽ được hoàn tất và đóng vĩnh viễn. Bạn không cần tiếp tục thanh toán các kỳ tiếp theo.
                </AppText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Floating Bottom Action Bar chuẩn màn hình chi tiết */}
      <View
        style={[
          styles.bottomActionBar,
          {
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)',
            borderTopColor: dividerColor,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={loading || submitting || (expired && !settlementAttempted)}
          onPress={() => {
            setMessage(null);
            setPin('');
            setKeyboardHeight(0);
            setPinModalVisible(true);
          }}
          style={[
            styles.primaryActionBtn,
            {
              backgroundColor: theme.primary,
              opacity: loading || submitting || (expired && !settlementAttempted) ? 0.55 : 1,
            },
          ]}
        >
          {loading || submitting ? (
            <ActivityIndicator color={modernBankingColors.white} size="small" />
          ) : (
            <CheckCircle2 color={modernBankingColors.white} size={16} />
          )}
          <AppText style={styles.primaryActionBtnText}>
            {submitting ? 'Đang xử lý...' : 'Xác nhận tất toán'}
          </AppText>
        </TouchableOpacity>
      </View>

      {/* ==================== MODAL XÁC THỰC MÃ PIN GIAO DỊCH 6 Ô ==================== */}
      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={closePinModal}
        statusBarTranslucent
        transparent
        visible={pinModalVisible}
      >
        <View
          style={[
            styles.pinModalBackdrop,
            { paddingBottom: keyboardHeight > 0 ? keyboardHeight : Math.max(insets.bottom, 16) },
          ]}
        >
          <Pressable onPress={closePinModal} style={StyleSheet.absoluteFill} />

          <View
            style={[
              styles.pinSheetCard,
              {
                backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              },
            ]}
          >
            {/* Sheet Handle */}
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: isDark ? '#475569' : modernBankingColors.disabled }]} />
            </View>

            <View style={styles.sheetTitleRow}>
              <View style={{ width: 28 }} />
              <AppText style={[styles.sheetTitle, { color: theme.foreground }]}>
                Mã PIN giao dịch
              </AppText>
              <TouchableOpacity hitSlop={10} onPress={closePinModal} style={styles.closeBtn}>
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              Nhập mã PIN gồm 6 chữ số để xác thực tất toán khoản vay
            </AppText>

            <View style={styles.pinShieldWrap}>
              <View
                style={[
                  styles.pinShieldIconBox,
                  { backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : modernBankingColors.warningBackground },
                ]}
              >
                <LockKeyhole color={theme.primary} size={22} />
              </View>
            </View>

            {/* 6-box PIN digit representation */}
            <View style={styles.pinBoxesContainer}>
              <View pointerEvents="none" style={styles.pinBoxesRow}>
                {[0, 1, 2, 3, 4, 5].map((index) => {
                  const char = pin[index];
                  const isFocused = pin.length === index;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        {
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary,
                          borderColor: isFocused
                            ? theme.primary
                            : char
                            ? modernBankingColors.success
                            : (message ? theme.destructive : (isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border)),
                        },
                      ]}
                    >
                      {char ? (
                        <View style={[styles.pinDot, { backgroundColor: theme.foreground }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              {/* Native hidden overlay input */}
              <TextInput
                autoFocus
                caretHidden
                editable={!submitting}
                inputMode="numeric"
                keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
                maxLength={6}
                onChangeText={handlePinChange}
                ref={pinInputRef}
                showSoftInputOnFocus
                style={styles.realOverlayInput}
                value={pin}
              />
            </View>

            {submitting ? (
              <View style={styles.verifyingRow}>
                <IosSpokesSpinner color={theme.primary} size={15} />
                <AppText style={[styles.verifyingText, { color: theme.primary }]}>
                  Đang xác thực PIN và Smart OTP...
                </AppText>
              </View>
            ) : null}

            {message ? (
              <AppText color="destructive" style={styles.pinErrorText}>
                {message}
              </AppText>
            ) : (
              <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
                Smart OTP được tạo an toàn trên thiết bị và không truyền qua mạng.
              </AppText>
            )}
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL TẤT TOÁN THÀNH CÔNG ==================== */}
      <Modal visible={success} transparent animationType="fade" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={[styles.successCard, { backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface, borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border }]}>
            <View style={styles.successIcon}><CheckCircle2 color={modernBankingColors.success} size={34} /></View>
            <AppText style={[styles.successTitle, { color: theme.foreground }]}>Tất toán thành công</AppText>
            <AppText color="mutedForeground" style={styles.successBody}>
              {allocationPending ? 'Khoản vay đã được thanh toán. Hệ thống đang hoàn tất đối soát và phân bổ cho nhà đầu tư.' : 'Khoản vay đã được thanh toán toàn bộ và hoàn tất thủ tục đóng hợp đồng.'}
            </AppText>
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: modernBankingColors.success, marginTop: 20, width: '100%' }]}
              onPress={() => {
                setSuccess(false);
                if (effectiveLoanId) router.replace(`/loans/${effectiveLoanId}`);
                else router.replace('/(app)/(tabs)/loans');
              }}
            >
              <AppText style={styles.primaryActionBtnText}>Xem chi tiết khoản vay</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: 12,
    fontSize: 12.5,
  },
  emptyIconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  errorTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: '700',
  },
  errorText: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 16,
    borderRadius: 10,
    paddingHorizontal: 16,
    height: 42,
  },
  retryText: {
    color: modernBankingColors.white,
    fontSize: 12,
    fontWeight: '700',
  },

  policyNoticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  policyIconBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  policyNoticeTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  policyNoticeText: {
    fontSize: 10.5,
    lineHeight: 15,
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroHeaderLeft: {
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
  heroTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  heroSubTitle: {
    fontSize: 10.5,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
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
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginVertical: 2,
  },
  originalAmountText: {
    fontSize: 10,
    marginTop: 1,
    lineHeight: 14,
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
    height: 18,
    marginHorizontal: 4,
    opacity: 0.6,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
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
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 10,
    marginTop: 0.5,
  },

  detailList: {
    paddingTop: 1,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 28,
    paddingVertical: 4.5,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  detailKey: {
    fontSize: 11,
  },
  detailVal: {
    fontSize: 11,
    fontWeight: '600',
  },
  detailKeyTotal: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  detailValTotal: {
    fontSize: 15,
    fontWeight: '800',
  },

  aiNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  aiNoteTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  aiNoteText: {
    fontSize: 10.5,
    lineHeight: 15,
  },

  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  primaryActionBtn: {
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },

  // Modal 1: 6-Box PIN Sheet Modal
  pinModalBackdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  pinSheetCard: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingBottom: 24,
    paddingHorizontal: 22,
    paddingTop: 12,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  sheetHandle: {
    borderRadius: 2,
    height: 4,
    width: 38,
  },
  sheetTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sheetTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  closeBtn: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  sheetSubtitle: {
    fontSize: 12.5,
    marginTop: 4,
    textAlign: 'center',
  },
  pinShieldWrap: {
    alignItems: 'center',
    marginBottom: 16,
    marginTop: 12,
  },
  pinShieldIconBox: {
    alignItems: 'center',
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  pinBoxesContainer: {
    alignItems: 'center',
    height: 56,
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
  },
  pinBoxesRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    width: '100%',
  },
  pinBox: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    height: 54,
    justifyContent: 'center',
    width: 46,
  },
  pinDot: {
    borderRadius: 6.5,
    height: 13,
    width: 13,
  },
  realOverlayInput: {
    backgroundColor: 'transparent',
    bottom: 0,
    color: 'transparent',
    left: 0,
    opacity: 0.01,
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
    height: '100%',
  },
  verifyingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 12,
  },
  verifyingText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pinGuideText: {
    fontSize: 11.5,
    marginTop: 12,
    textAlign: 'center',
  },
  pinErrorText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },

  // Success Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.58)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  successCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
  },
  successIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(16,185,129,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    marginTop: 14,
    fontSize: 18,
    fontWeight: '800',
  },
  successBody: {
    marginTop: 6,
    textAlign: 'center',
    fontSize: 12.5,
  },
});
