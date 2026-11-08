import { modernBankingColors } from '@/theme/tokens';
import { overdueObligationDisplayRows } from '../utils/overdue-obligation-display';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Modal,
  Platform,
  Pressable,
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
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/components/navigation/app-header';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoanDetail,
  type ApiOfficialRepaymentInstallment,
  type ApiOfficialRepaymentSchedule,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useAppTheme } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { generateSmartOtp } from '@/features/auth/services/smart-otp-generator';

function generateSecureUuid() {
  const secureCrypto = (globalThis as { crypto?: { getRandomValues?: (values: Uint8Array) => Uint8Array } }).crypto;
  if (!secureCrypto?.getRandomValues) {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  const bytes = secureCrypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getStatusConfig(status?: ApiOfficialRepaymentInstallment['status'], isDark = false) {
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
        label: 'Trong hạn',
        color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary,
        bg: isDark ? 'rgba(148, 163, 184, 0.1)' : modernBankingColors.surfaceSecondary,
        border: isDark ? 'rgba(148, 163, 184, 0.25)' : modernBankingColors.border,
      };
  }
}

export function MakePaymentScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((state) => state.currentUser?.id);

  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const idempotencyKeyRef = useRef<{ intent: string; key: string } | null>(null);

  // Data states
  const [schedule, setSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const [loanDetail, setLoanDetail] = useState<ApiLoanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const generationRef = useRef(0);

  // Verification & modal states
  const [pin, setPin] = useState('');
  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [pinVerifying, setPinVerifying] = useState(false);
  const pinInputRef = useRef<TextInput>(null);

  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);
  const [modalErrorMessage, setModalErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successModalVisible, setSuccessModalVisible] = useState(false);
  const [lastPaymentResult, setLastPaymentResult] = useState<{
    installmentNumber: number;
    amountPaid: number;
  } | null>(null);

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else if (loanId) {
      router.push(`/loans/${loanId}`);
    } else {
      router.push('/(app)/(tabs)/loans');
    }
  }, [router, loanId]);

  // Keyboard height listener
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const height = e?.endCoordinates?.height ?? 0;
      if (height > 0) setKeyboardHeight(height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Auto-focus PIN input when PIN modal opens
  useEffect(() => {
    if (pinModalVisible) {
      const t0 = setTimeout(() => pinInputRef.current?.focus(), 80);
      const t1 = setTimeout(() => pinInputRef.current?.focus(), 250);
      return () => {
        clearTimeout(t0);
        clearTimeout(t1);
      };
    }
  }, [pinModalVisible]);

  // Load schedule and loan metadata
  const fetchData = useCallback(async (isInitial = false) => {
    if (!loanId) {
      setError(new Error('LOAN_ID_REQUIRED'));
      setLoading(false);
      return;
    }
    const gen = ++generationRef.current;
    if (!isInitial) {
      setLoading(true);
      setError(null);
    }

    try {
      const [schedData, detailData] = await Promise.all([
        financeApi.officialSchedule(loanId),
        financeApi.borrowerLoanDetail(loanId).catch(() => null),
      ]);
      if (gen !== generationRef.current) return;
      setSchedule(schedData);
      if (detailData) setLoanDetail(detailData);
    } catch (err) {
      if (gen === generationRef.current) {
        setError(err);
      }
    } finally {
      if (gen === generationRef.current) {
        setLoading(false);
      }
    }
  }, [loanId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchData(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchData]);

  const installment = schedule?.nextInstallment;
  const loanCode =
    loanDetail?.referenceCode ||
    (schedule?.loanId ? `#${schedule.loanId.slice(-4).toUpperCase()}` : '#0000');

  const currentInstallmentIndex = useMemo(() => {
    const installments = schedule?.installments;
    const current = schedule?.nextInstallment;
    if (!installments || !current) return -1;
    return installments.findIndex(
      (item) => item.installmentNumber === current.installmentNumber,
    );
  }, [schedule]);

  const startDate = useMemo(() => {
    if (!installment) return null;
    // Kỳ 2 trở đi: Lấy ngày đến hạn của kỳ liền trước
    if (currentInstallmentIndex > 0) {
      const prev = schedule?.installments?.[currentInstallmentIndex - 1];
      if (prev?.dueDate) return prev.dueDate;
    }
    // Kỳ 1: Lấy chính ngày vay (ngày tạo hồ sơ vay) của khoản vay
    if (loanDetail?.createdAt) return loanDetail.createdAt;
    if (loanDetail?.actualDisbursementDate) return loanDetail.actualDisbursementDate;
    if (loanDetail?.expectedDisbursementDate) return loanDetail.expectedDisbursementDate;
    return null;
  }, [installment, currentInstallmentIndex, schedule?.installments, loanDetail]);

  // STEP 1: Open PIN Modal when user clicks "Xác nhận thanh toán"
  const handleOpenPinModal = () => {
    if (!installment || installment.remainingTotal <= 0) return;
    setPin('');
    setModalErrorMessage(null);
    setPinModalVisible(true);
  };

  const handleClosePinModal = () => {
    if (pinVerifying) return;
    Keyboard.dismiss();
    setPinModalVisible(false);
    setPin('');
    setModalErrorMessage(null);
    setKeyboardHeight(0);
  };

  // STEP 2: Verify PIN, generate Smart OTP locally, and submit repayment.
  const proceedToOtpAfterPin = async (pinValue: string) => {
    if (pinVerifying || submitting || !loanId || !installment) return;

    setPinVerifying(true);
    setSubmitting(true);
    setModalErrorMessage(null);
    let smartOtpSetupMessage: string | null = null;

    try {
      await accountSecurityApi.verifyTransactionPin(pinValue);

      if (!userId) {
        smartOtpSetupMessage = t('ui.investor.smartOtpCredentialMissing');
        throw new Error(smartOtpSetupMessage);
      }

      const securityStatus = await accountSecurityApi.getStatus();
      if (!securityStatus.smartOtpEnabled) {
        smartOtpSetupMessage = t('ui.investor.smartOtpNotActive');
        throw new Error(smartOtpSetupMessage);
      }

      const credential = await smartOtpStorage.getSmartOtpSecret(userId);
      if (!credential) {
        smartOtpSetupMessage = t('ui.investor.smartOtpCredentialMissing');
        throw new Error(smartOtpSetupMessage);
      }

      let currentOtp: string;
      try {
        currentOtp = generateSmartOtp(credential);
      } catch {
        smartOtpSetupMessage = t('ui.investor.smartOtpGenerationFailed');
        throw new Error(smartOtpSetupMessage);
      }
      if (!/^\d{6}$/.test(currentOtp)) {
        smartOtpSetupMessage = t('ui.investor.smartOtpGenerationFailed');
        throw new Error(smartOtpSetupMessage);
      }

      const intent = `${loanId}:${installment.installmentNumber}`;
      if (idempotencyKeyRef.current?.intent !== intent) {
        idempotencyKeyRef.current = { intent, key: generateSecureUuid() };
      }

      await financeApi.requestRepayment(
        loanId,
        installment.installmentNumber,
        pinValue,
        currentOtp,
        idempotencyKeyRef.current.key,
      );

      Keyboard.dismiss();
      setPinModalVisible(false);
      setKeyboardHeight(0);
      setPin('');
      setLastPaymentResult({
        installmentNumber: installment.installmentNumber,
        amountPaid: installment.remainingTotal,
      });
      setSuccessModalVisible(true);
    } catch (error) {
      setPin('');
      setModalErrorMessage(apiErrorMessage(error) || 'Transaction PIN không chính xác.');
      if (smartOtpSetupMessage) {
        setModalErrorMessage(smartOtpSetupMessage);
        Alert.alert(
          'Smart OTP chưa sẵn sàng',
          smartOtpSetupMessage,
          [
            { text: 'Để sau', style: 'cancel' },
            {
              text: 'Kích hoạt lại',
              onPress: () => {
                setPinModalVisible(false);
                setKeyboardHeight(0);
                router.push('/settings/smart-otp');
              },
            },
          ],
        );
      }
    } finally {
      setPinVerifying(false);
      setSubmitting(false);
    }
  };

  const handlePinChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length < 6) setModalErrorMessage(null);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      void proceedToOtpAfterPin(cleaned);
    }
  };


  const handleFinishSuccess = () => {
    setSuccessModalVisible(false);
    if (loanId) {
      router.replace(`/loans/${loanId}`);
    } else {
      router.back();
    }
  };

  // ==================== LOADING STATE ====================
  if (loading && !schedule) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Đang chuẩn bị dữ liệu kỳ thanh toán..."
          title="Thanh toán khoản vay"
        />
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 12 }}>
            Đang đồng bộ lịch Fineract Core Banking...
          </AppText>
        </View>
      </View>
    );
  }

  // ==================== ERROR STATE ====================
  if (error && !schedule) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Sự cố kết nối Core Banking"
          title="Thanh toán khoản vay"
        />
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Không thể tải thông tin thanh toán
          </AppText>
          <AppText
            color="mutedForeground"
            style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11 }}
          >
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void fetchData()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color={modernBankingColors.white} size={13} />
            <AppText style={styles.retryBtnText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ==================== ALL PAID / COMPLETED STATE ====================
  if (!schedule || !installment || installment.remainingTotal <= 0) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          title="Thanh toán khoản vay"
        />
        <View style={styles.centerContainer}>
          <View
            style={[
              styles.completedCircle,
              {
                backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
                borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : modernBankingColors.border,
              },
            ]}
          >
            <CheckCircle2 color={modernBankingColors.success} size={42} />
          </View>
          <AppText style={{ fontSize: 15, fontWeight: '700', marginTop: 16 }}>
            Khoản vay đã hoàn tất
          </AppText>
          <AppText
            color="mutedForeground"
            style={{ marginTop: 6, textAlign: 'center', paddingHorizontal: 36, fontSize: 11.5, lineHeight: 16 }}
          >
            Khoản vay hiện không còn kỳ nào cần thanh toán. Cảm ơn bạn đã luôn thực hiện nghĩa vụ đúng hạn!
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleBack}
            style={[styles.retryBtn, { backgroundColor: theme.primary, marginTop: 20 }]}
          >
            <AppText style={styles.retryBtnText}>Quay lại chi tiết</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const statusConfig = getStatusConfig(installment.status, isDark);
  const principalAmount = installment.principalDue - installment.principalPaid;
  const interestAmount = installment.interestDue - installment.interestPaid;
  const feePenaltyAmount =
    installment.feesDue -
    installment.feesPaid +
    (installment.penaltyDue - installment.penaltyPaid);
  const overdueDays = Math.max(0, Number(installment.overdueDays) || 0);
  const remainingOverdueCharges = Math.max(0, Number(installment.remainingOverdueCharges) || 0);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header chuẩn PERA */}
      <GradientHeader
        rightIcon={X}
        onRightPress={handleBack}
        title="Thanh toán khoản vay"
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 72 },
        ]}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
      >
        <View style={styles.contentWrap}>
          {/* ==================== PHẦN 1: TỔNG QUAN KỲ THANH TOÁN (HERO SECTION KHÔNG DẠNG CARD) ==================== */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroHeaderLeft}>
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
                    {loanDetail?.loanProductName || 'Khoản vay trả góp'}
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    Kỳ {installment.installmentNumber}/{schedule.numberOfRepayments} · Hạn {installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—'}
                  </AppText>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: statusConfig.bg,
                    borderColor: statusConfig.border,
                  },
                ]}
              >
                <AppText style={[styles.statusBadgeText, { color: statusConfig.color }]}>
                  {statusConfig.label}
                </AppText>
              </View>
            </View>

            {/* Big Amount */}
            <View style={styles.amountDisplaySection}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                SỐ TIỀN CẦN THANH TOÁN KỲ NÀY
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(installment.remainingTotal, locale)}
              </AppText>
              <View style={styles.coreTagRow}>
                <ShieldCheck color={modernBankingColors.success} size={11} />
                <AppText style={styles.coreTagText}>
                  Xác lập từ hệ thống Core Banking Fineract
                </AppText>
              </View>
            </View>

            {/* 3 Cột chỉ số: GỐC, LÃI, PHÍ/PHẠT */}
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
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  GỐC KỲ NÀY
                </AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {formatVnd(principalAmount, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  LÃI KỲ NÀY
                </AppText>
                <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>
                  {formatVnd(interestAmount, locale)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  PHÍ / KHOẢN QUÁ HẠN
                </AppText>
                <AppText
                  style={[
                    styles.metricVal,
                    { color: feePenaltyAmount > 0 ? modernBankingColors.error : theme.foreground },
                  ]}
                >
                  {formatVnd(feePenaltyAmount, locale)}
                </AppText>
              </View>
            </View>
          </View>

          {/* Cảnh báo quá hạn (nếu có) */}
          {(overdueDays > 0 || remainingOverdueCharges > 0) ? (
            <View style={{ marginHorizontal: 16, marginTop: 14, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: modernBankingColors.border, backgroundColor: isDark ? 'rgba(239, 68, 68, 0.10)' : modernBankingColors.errorBackground }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AlertCircle color={modernBankingColors.error} size={14} />
                <AppText style={{ color: modernBankingColors.error, fontSize: 12, fontWeight: '700' }}>
                  {overdueDays > 0 ? `Kỳ này quá hạn ${overdueDays} ngày` : 'Kỳ này có lãi và nghĩa vụ quá hạn'}
                </AppText>
              </View>
              {overdueObligationDisplayRows(installment.obligation).map(row => <AppText key={row.label} style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>{row.label}: {formatVnd(row.amount, locale)}</AppText>)}
              {remainingOverdueCharges > 0 ? (
                <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 5 }}>
                  {installment.overdueChargeCollectionStatus === 'POSTED'
                    ? `Khoản quá hạn đã ghi nhận trong lịch thanh toán: ${formatVnd(remainingOverdueCharges, locale)}`
                    : `Khoản quá hạn đang theo dõi riêng: ${formatVnd(remainingOverdueCharges, locale)}`}
                </AppText>
              ) : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 10, lineHeight: 15, marginTop: 5 }}>
                {installment.overdueChargeCollectionStatus === 'POSTED'
                  ? 'Khoản lãi đã được ghi nhận tại Core Banking và nằm trong số tiền kỳ.'
                  : 'Giao dịch này thanh toán số tiền kỳ theo Core Banking. Khoản lãi chưa ghi nhận tại Core Banking chưa nằm trong số tiền kỳ.'}
              </AppText>
            </View>
          ) : null}

          {/* ==================== PHẦN 2: CHI TIẾT KỲ THANH TOÁN (KHÔNG DÙNG CARD) ==================== */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    {
                      backgroundColor: isDark
                        ? 'rgba(59, 130, 246, 0.12)'
                        : 'rgba(37, 99, 235, 0.10)',
                    },
                  ]}
                >
                  <CalendarClock color={isDark ? '#60A5FA' : modernBankingColors.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    Chi tiết kỳ thanh toán #{installment.installmentNumber}
                  </AppText>
                  <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                    Bảng kê phân bổ gốc, lãi và hạn nộp Fineract
                  </AppText>
                </View>
              </View>
            </View>

            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Mã hồ sơ:
                </AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground, fontWeight: '700' }]}>
                  {loanCode}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Phương thức:
                </AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {schedule.repaymentType === 'BULLET'
                    ? 'Thanh toán 1 lần (Bullet)'
                    : 'Trả góp định kỳ (Amortized)'}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Ngày bắt đầu:
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Calendar color={theme.mutedForeground} size={11} />
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    {startDate ? formatLocaleDate(startDate, locale) : '—'}
                  </AppText>
                </View>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Ngày đến hạn:
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Clock color={theme.primary} size={11} />
                  <AppText style={[styles.detailVal, { color: theme.primary, fontWeight: '700' }]}>
                    {installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—'}
                  </AppText>
                </View>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Tiền gốc kỳ này:
                </AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatVnd(principalAmount, locale)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                  Tiền lãi kỳ này:
                </AppText>
                <AppText style={[styles.detailVal, { color: modernBankingColors.success, fontWeight: '600' }]}>
                  {formatVnd(interestAmount, locale)}
                </AppText>
              </View>

              {installment.feesRemaining != null && installment.feesRemaining > 0 ? <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Các phí khoản vay khác:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(installment.feesRemaining, locale)}</AppText>
              </View> : null}
              {feePenaltyAmount > 0 ? (
                <>
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                      Phí và khoản quá hạn phát sinh:
                    </AppText>
                    <AppText style={[styles.detailVal, { color: modernBankingColors.error, fontWeight: '600' }]}>
                      {formatVnd(feePenaltyAmount, locale)}
                    </AppText>
                  </View>
                </>
              ) : null}

              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
              <View style={[styles.detailRow, { paddingTop: 6, paddingBottom: 2 }]}>
                <AppText style={[styles.detailKeyTotal, { color: theme.foreground }]}>
                  Tổng thanh toán:
                </AppText>
                <AppText style={[styles.detailValTotal, { color: theme.primary }]}>
                  {formatVnd(installment.remainingTotal, locale)}
                </AppText>
              </View>
            </View>
          </View>

          {/* ==================== PHẦN 3: GHI CHÚ BẢO MẬT & HƯỚNG DẪN ==================== */}
          <View style={[styles.sectionBlock, { borderBottomWidth: 0, paddingBottom: 8 }]}>
            <View
              style={[
                styles.aiNoteBox,
                {
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : modernBankingColors.warningBackground,
                  borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : modernBankingColors.border,
                },
              ]}
            >
              <ShieldCheck color={theme.primary} size={15} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <AppText
                  style={[
                    styles.aiNoteTitle,
                    { color: isDark ? '#FDE68A' : '#92400E' },
                  ]}
                >
                  Bảo mật giao dịch đa tầng
                </AppText>
                <AppText
                  style={[
                    styles.aiNoteText,
                    { color: isDark ? '#E2E8F0' : modernBankingColors.warning },
                  ]}
                >
                  Bảo mật 2 lớp qua mã PIN giao dịch & Smart OTP Core Banking Fineract. Tiền thanh toán sẽ được trừ trực tiếp từ ví và ghi nhận tức thì trên lịch trả nợ.
                </AppText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* ==================== STICKY BOTTOM ACTION BAR ==================== */}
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
            Kỳ {installment.installmentNumber} • Hạn{' '}
            {installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—'}
          </AppText>
          <AppText
            style={[
              styles.bottomInfoAmount,
              { color: installment.status === 'OVERDUE' ? modernBankingColors.error : theme.primary },
            ]}
          >
            {formatVnd(installment.remainingTotal, locale)}
          </AppText>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          disabled={submitting}
          onPress={handleOpenPinModal}
          style={[
            styles.primaryActionBtn,
            {
              backgroundColor: installment.status === 'OVERDUE' ? modernBankingColors.error : theme.primary,
              opacity: submitting ? 0.6 : 1,
            },
          ]}
        >
          <CheckCircle2 color={modernBankingColors.white} size={15} />
          <AppText style={styles.primaryActionBtnText}>
            {submitting ? 'Đang xử lý...' : 'Xác nhận thanh toán'}
          </AppText>
        </TouchableOpacity>
      </View>

      {/* ==================== MODAL 1: NHẬP MÃ PIN GIAO DỊCH ==================== */}
      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={handleClosePinModal}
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
          <Pressable onPress={handleClosePinModal} style={StyleSheet.absoluteFill} />

          <View
            style={[
              styles.pinSheetCard,
              {
                backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
                borderColor: dividerColor,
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
              <TouchableOpacity hitSlop={10} onPress={handleClosePinModal} style={styles.closeBtn}>
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              Nhập mã PIN 6 chữ số để xác thực thanh toán kỳ {installment.installmentNumber}
            </AppText>

            <View style={styles.pinShieldWrap}>
              <View
                style={[
                  styles.pinShieldIconBox,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : modernBankingColors.surfaceSecondary },
                ]}
              >
                <LockKeyhole color={theme.foreground} size={22} />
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
                            : dividerColor,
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
                editable={!pinVerifying}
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

            {pinVerifying ? (
              <View style={styles.verifyingRow}>
                <IosSpokesSpinner color={theme.primary} size={15} />
                <AppText style={[styles.verifyingText, { color: theme.primary }]}>
                  Đang xác thực PIN và Smart OTP...
                </AppText>
              </View>
            ) : null}

            {modalErrorMessage ? (
              <AppText color="destructive" style={styles.pinErrorText}>
                {modalErrorMessage}
              </AppText>
            ) : (
              <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
                Mã PIN gồm 6 số được thiết lập trong cài đặt bảo mật tài khoản.
              </AppText>
            )}
          </View>
        </View>
      </Modal>


      {/* ==================== SUCCESS MODAL ==================== */}
      <Modal
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={handleFinishSuccess}
        statusBarTranslucent
        transparent
        visible={successModalVisible}
      >
        <View style={styles.successModalBackdrop}>
          <View
            style={[
              styles.successCard,
              {
                backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
                borderColor: dividerColor,
              },
            ]}
          >
            <View style={styles.successIconCircle}>
              <CheckCircle2 color={modernBankingColors.success} size={48} />
            </View>

            <AppText style={[styles.successTitle, { color: theme.foreground }]}>
              Thanh toán thành công!
            </AppText>
            <AppText style={[styles.successSub, { color: theme.mutedForeground }]}>
              Hệ thống Core Banking Fineract đã xác nhận trích nợ thành công cho kỳ trả nợ của bạn.
            </AppText>

            <View
              style={[
                styles.successSummaryBox,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary,
                  borderColor: dividerColor,
                },
              ]}
            >
              <View style={styles.successSummaryRow}>
                <AppText style={[styles.summaryKey, { color: theme.mutedForeground }]}>
                  Số tiền thanh toán:
                </AppText>
                <AppText style={[styles.summaryVal, { color: theme.primary, fontWeight: '800' }]}>
                  {lastPaymentResult ? formatVnd(lastPaymentResult.amountPaid, locale) : '—'}
                </AppText>
              </View>
              <View style={styles.successSummaryRow}>
                <AppText style={[styles.summaryKey, { color: theme.mutedForeground }]}>
                  Kỳ thanh toán:
                </AppText>
                <AppText style={[styles.summaryVal, { color: theme.foreground }]}>
                  Kỳ {lastPaymentResult?.installmentNumber}
                </AppText>
              </View>
              <View style={styles.successSummaryRow}>
                <AppText style={[styles.summaryKey, { color: theme.mutedForeground }]}>
                  Mã khoản vay:
                </AppText>
                <AppText style={[styles.summaryVal, { color: theme.foreground }]}>
                  {loanCode}
                </AppText>
              </View>
              <View style={styles.successSummaryRow}>
                <AppText style={[styles.summaryKey, { color: theme.mutedForeground }]}>
                  Trạng thái Core:
                </AppText>
                <AppText style={[styles.summaryVal, { color: modernBankingColors.success, fontWeight: '700' }]}>
                  Đã quyết toán ✓
                </AppText>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleFinishSuccess}
              style={[styles.finishBtn, { backgroundColor: theme.primary }]}
            >
              <AppText style={styles.finishBtnText}>Hoàn tất</AppText>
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
  centerContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  completedCircle: {
    alignItems: 'center',
    borderRadius: 36,
    borderWidth: 1.5,
    height: 72,
    justifyContent: 'center',
    width: 72,
  },
  retryBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    height: 38,
    justifyContent: 'center',
    marginTop: 16,
    paddingHorizontal: 16,
  },
  retryBtnText: {
    color: modernBankingColors.white,
    fontSize: 12,
    fontWeight: '700',
  },

  // Sections
  sectionBlock: {
    borderBottomWidth: 1,
    paddingBottom: 14,
    paddingHorizontal: 16,
    paddingTop: 14,
    width: '100%',
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 10,
    marginTop: 0.5,
  },

  // Hero Section
  heroTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 8,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 7,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  statusBadge: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  amountDisplaySection: {
    marginTop: 4,
    paddingVertical: 2,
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
  coreTagRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 2,
  },
  coreTagText: {
    color: modernBankingColors.success,
    fontSize: 11,
    fontWeight: '600',
  },

  // KPI Metrics Strip
  metricsStrip: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  metricCol: {
    flex: 1,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  metricDivider: {
    height: 18,
    marginHorizontal: 4,
    opacity: 0.6,
    width: 1,
  },

  // Detail List
  detailList: {
    paddingTop: 1,
  },
  detailRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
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

  // Security / AI Note Box
  aiNoteBox: {
    alignItems: 'flex-start',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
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

  // Sticky Bottom Action Bar
  bottomActionBar: {
    alignItems: 'center',
    borderTopWidth: 1,
    bottom: 0,
    elevation: 6,
    flexDirection: 'row',
    gap: 8,
    left: 0,
    paddingHorizontal: 12,
    paddingTop: 8,
    position: 'absolute',
    right: 0,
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
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 6,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },

  // PIN Sheet Modal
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
  successModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  successCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    maxWidth: 380,
    padding: 20,
    width: '100%',
  },
  successIconCircle: {
    marginBottom: 12,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  successSub: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
    textAlign: 'center',
  },
  successSummaryBox: {
    borderRadius: 8,
    borderWidth: 1,
    marginVertical: 16,
    padding: 10,
    width: '100%',
  },
  successSummaryRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  summaryKey: {
    fontSize: 10.5,
  },
  summaryVal: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  finishBtn: {
    alignItems: 'center',
    borderRadius: 8,
    height: 40,
    justifyContent: 'center',
    width: '100%',
  },
  finishBtnText: {
    color: modernBankingColors.white,
    fontSize: 12.5,
    fontWeight: '700',
  },
});
