import { modernBankingColors } from '@/theme/tokens';
import React, { useEffect, useRef, useState } from 'react';
import {
ActivityIndicator,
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
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
Check,
FileText,
Info,
LockKeyhole,
Pencil,
ShieldCheck,
X,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import {
AUTO_INVEST_RISK_OPTIONS,
type AutoInvestRiskLevel,
} from '@/features/investor/const/auto-invest.const';
import { AutoInvestMandateModal } from '@/features/investor/components/AutoInvestMandateModal';
import { useI18n } from '@/i18n';
import { useResponsive } from '@/hooks/use-responsive';
import { styles } from '@/styles/auto-invest-confirmation-screen.styles';
import { useAppTheme } from '@/theme/theme-provider';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { TransactionSmartOtpModal } from '@/features/auth/components/transaction-auth-modal';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';

type ConfirmationParams = {
  budget?: string;
  configVersion?: string;
  maximumRate?: string;
  minimumRate?: string;
  mode?: string;
  originalConfig?: string;
  perBorrower?: string;
  perLoan?: string;
  loanProductIds?: string;
  riskLevels?: string;
  signedMandate?: string;
  termRanges?: string;
};

type TermRange = {
  maxMonths: number;
  minMonths: number;
};

function parseStringArray(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function parseNumberArray(value: string | undefined): number[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is number => typeof item === 'number') : [];
  } catch {
    return [];
  }
}

function parseTermRanges(value: string | undefined): TermRange[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TermRange =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as TermRange).minMonths === 'number' &&
        typeof (item as TermRange).maxMonths === 'number',
    );
  } catch {
    return [];
  }
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <AppText style={styles.summaryLabel}>{label}</AppText>
      <AppText style={styles.summaryValue}>{value}</AppText>
    </View>
  );
}

function parseMoney(value: string | undefined): number {
  return Number((value ?? '').replace(/\D/g, '')) || 0;
}

function parseOriginalConfig(value: string | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function expandsTermRanges(currentRanges: TermRange[], nextRanges: TermRange[]): boolean {
  const current = [...currentRanges].sort((left, right) => left.minMonths - right.minMonths);
  return nextRanges.some((next) => {
    let firstUncoveredMonth = next.minMonths;
    for (const existing of current) {
      if (existing.maxMonths < firstUncoveredMonth) continue;
      if (existing.minMonths > firstUncoveredMonth) return true;
      firstUncoveredMonth = existing.maxMonths + 1;
      if (firstUncoveredMonth > next.maxMonths) return false;
    }
    return firstUncoveredMonth <= next.maxMonths;
  });
}

export function AutoInvestConfirmationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const { contentMaxWidth, horizontalPadding, isCompact, sheetMaxWidth } = useResponsive();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const { t } = useI18n();
  const isDark = mode === 'dark';
  const params = useLocalSearchParams<ConfirmationParams>();
  const originalConfig = parseOriginalConfig(params.originalConfig);
  const signedMandate = parseOriginalConfig(params.signedMandate);
  const signatureBaseline =
    Object.keys(signedMandate).length > 0 ? signedMandate : originalConfig;
  const isEditMode = params.mode === 'edit';
  const riskLevels = parseStringArray(params.riskLevels).filter(
    (level): level is AutoInvestRiskLevel =>
      AUTO_INVEST_RISK_OPTIONS.some((option) => option === level),
  );
  const loanProductIds = parseNumberArray(params.loanProductIds);
  const termRanges = parseTermRanges(params.termRanges);
  const originalTermRanges = Array.isArray(originalConfig.termRanges)
    ? (originalConfig.termRanges as TermRange[])
    : [];
  const originalRiskLevels = Array.isArray(originalConfig.riskLevels)
    ? originalConfig.riskLevels.map(String)
    : [];
  const originalProductIds = Array.isArray(originalConfig.loanProductIds)
    ? originalConfig.loanProductIds.map(Number)
    : [];
  const baselineTermRanges = Array.isArray(signatureBaseline.termRanges)
    ? (signatureBaseline.termRanges as TermRange[])
    : [];
  const baselineRiskLevels = Array.isArray(signatureBaseline.riskLevels)
    ? signatureBaseline.riskLevels.map(String)
    : [];
  const baselineProductIds = Array.isArray(signatureBaseline.loanProductIds)
    ? signatureBaseline.loanProductIds.map(Number)
    : [];
  const requiresSignature =
    !isEditMode ||
    parseMoney(params.budget) > Number(signatureBaseline.totalBudget ?? 0) ||
    parseMoney(params.perLoan) > Number(signatureBaseline.perLoanAmount ?? 0) ||
    parseMoney(params.perBorrower) > Number(signatureBaseline.perBorrowerLimit ?? 0) ||
    Number(params.minimumRate ?? 0) < Number(signatureBaseline.minInterestRate ?? 0) ||
    Number(params.maximumRate ?? 0) > Number(signatureBaseline.maxInterestRate ?? 0) ||
    loanProductIds.some((productId) => !baselineProductIds.includes(productId)) ||
    riskLevels.some((riskLevel) => !baselineRiskLevels.includes(riskLevel)) ||
    expandsTermRanges(baselineTermRanges, termRanges);
  const loadProducts = React.useCallback(() => financeApi.investorLoanProducts(), []);
  const { data: products, loading: productsLoading } = useFinanceResource(loadProducts);
  const productNames = products
    ?.filter((product) => loanProductIds.includes(product.id))
    .map((product) => {
      const nameKey = getLoanProductNameTranslationKey(product.shortName);
      return nameKey ? t(nameKey) : product.name;
    }) ?? [];
  const originalProductNames = products
    ?.filter((product) => originalProductIds.includes(product.id))
    .map((product) => {
      const nameKey = getLoanProductNameTranslationKey(product.shortName);
      return nameKey ? t(nameKey) : product.name;
    }) ?? [];
  const termLabels = termRanges.map(
    ({ minMonths, maxMonths }) => `${minMonths}-${maxMonths} tháng`,
  );
  const originalTermLabels = originalTermRanges.length
    ? originalTermRanges.map(
        ({ minMonths, maxMonths }) => `${minMonths}-${maxMonths} tháng`,
      )
    : [];
  const riskLabel = (levels: string[]) =>
    levels
      .map((level) => ({ HIGH: 'Cao', LOW: 'Thấp', MEDIUM: 'Trung bình' })[level as AutoInvestRiskLevel])
      .filter(Boolean)
      .join(', ') || '—';

  // Mandate Agreement States (default to unselected so user deliberately accepts)
  const [agreed, setAgreed] = useState<boolean>(false);
  const [riskAcknowledged, setRiskAcknowledged] = useState<boolean>(false);
  const [docModalVisible, setDocModalVisible] = useState<boolean>(false);

  // Signing Verification States (PIN -> Smart OTP confirmation modal)
  const [pin, setPin] = useState<string>('');
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [pinModalVisible, setPinModalVisible] = useState<boolean>(false);
  const [otpModalVisible, setOtpModalVisible] = useState<boolean>(false);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);
  const pinInputRef = useRef<TextInput>(null);
  const otpOpenTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const height = e?.endCoordinates?.height ?? 0;
      if (height > 0) setKeyboardHeight(height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
      if (otpOpenTimeoutRef.current) clearTimeout(otpOpenTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!pinModalVisible) return;
    const t0 = setTimeout(() => pinInputRef.current?.focus(), 80);
    const t1 = setTimeout(() => pinInputRef.current?.focus(), 200);
    const t2 = setTimeout(() => pinInputRef.current?.focus(), 350);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [pinModalVisible]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/investments/auto-invest-setup');
  };

  const handleClosePinModal = () => {
    if (submitting) return;
    Keyboard.dismiss();
    setPinModalVisible(false);
    setPin('');
    setErrorMessage(null);
    setKeyboardHeight(0);
  };

  const handleCloseOtpModal = () => {
    if (submitting) return;
    Keyboard.dismiss();
    setOtpModalVisible(false);
    setVerifiedPin(null);
    setErrorMessage(null);
  };

  const handleStartSigning = () => {
    if (!requiresSignature) {
      void handleExecuteSigning(false);
      return;
    }
    if (!agreed || !riskAcknowledged) {
      Alert.alert(
        'Yêu cầu xác nhận điều khoản',
        'Vui lòng đọc và tích chọn đồng ý với Hợp đồng khung ủy quyền đầu tư tự động để tiếp tục.',
      );
      return;
    }

    setPin('');
    setVerifiedPin(null);
    setErrorMessage(null);
    setOtpModalVisible(false);
    setPinModalVisible(true);
    setTimeout(() => pinInputRef.current?.focus(), 120);
  };

  const handlePinChange = (val: string) => {
    if (submitting) return;
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length < 6) setErrorMessage(null);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      void handleVerifyPinForOtp(cleaned);
    }
  };

  async function handleVerifyPinForOtp(pinValue: string) {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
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
      setVerifiedPin(pinValue);
      setPin('');
      setPinModalVisible(false);
      setKeyboardHeight(0);
      if (otpOpenTimeoutRef.current) clearTimeout(otpOpenTimeoutRef.current);
      otpOpenTimeoutRef.current = setTimeout(() => setOtpModalVisible(true), 150);
    } catch (error) {
      setPin('');
      const message = smartOtpSetupMessage ?? apiErrorMessage(error);
      setErrorMessage(message);
      if (smartOtpSetupMessage) {
        Alert.alert(
          t('ui.investor.smartOtpUnavailableTitle'),
          smartOtpSetupMessage,
          [
            { text: t('ui.common.cancel'), style: 'cancel' },
            {
              text: t('ui.investor.smartOtpReactivate'),
              onPress: () => {
                setPinModalVisible(false);
                router.push('/settings/smart-otp');
              },
            },
          ],
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExecuteSigning(
    verifySignature = true,
    pinValue = verifiedPin ?? '',
    smartOtpValue = '',
  ) {
    if (submitting) return;
    const parsedConfigVersion = Number(params.configVersion);
    if (
      params.mode === 'edit' &&
      (!Number.isInteger(parsedConfigVersion) || parsedConfigVersion < 1)
    ) {
      setErrorMessage(
        'Không tải được phiên bản cấu hình. Vui lòng quay lại và mở lại màn hình chỉnh sửa.',
      );
      return;
    }
    if (verifySignature && (!pinValue || !/^\d{6}$/.test(smartOtpValue))) {
      setErrorMessage('Vui lòng nhập đầy đủ mã Smart OTP 6 chữ số.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const setupInput = {
        loanProductIds,
        maxInterestRate: Number(params.maximumRate ?? 0),
        minInterestRate: Number(params.minimumRate ?? 0),
        perBorrowerLimit: parseMoney(params.perBorrower),
        perLoanAmount: parseMoney(params.perLoan),
        riskLevels,
        termRanges,
        totalBudget: parseMoney(params.budget),
        ...(verifySignature
          ? { smartOtp: smartOtpValue, transactionPin: pinValue }
          : {}),
      };
      const config = params.mode === 'edit'
        ? await financeApi.updateAutoInvest({
            ...setupInput,
            configVersion: parsedConfigVersion,
          })
        : await financeApi.setupAutoInvest({
            ...setupInput,
            smartOtp: smartOtpValue,
            transactionPin: pinValue,
          });
      setPin('');
      setVerifiedPin(null);
      setPinModalVisible(false);
      setOtpModalVisible(false);
      setKeyboardHeight(0);

      const isOperationalChange =
        params.mode === 'edit' &&
        (config.requiresSignature === false ||
          (!config.changeType && !verifySignature));
      if (isOperationalChange) {
        Alert.alert(
          'Thay đổi thành công',
          'Cấu hình Auto Invest của bạn đã được cập nhật.',
          [
            {
              onPress: () => router.replace('/home'),
              text: 'Về trang chủ',
            },
          ],
          { cancelable: false },
        );
        return;
      }

      router.push({
        pathname: '/investments/auto-invest-completed',
        params: {
          ...params,
          mandateCode: config.mandateCode,
          signedAt: config.signedAt,
        },
      });
    } catch (error) {
      const message = apiErrorMessage(error);
      setErrorMessage(message);
      if (!verifySignature) {
        Alert.alert('Không thể cập nhật cấu hình', message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={handleBack}
        subtitle={requiresSignature ? 'Xác nhận và ký ủy quyền' : 'Kiểm tra thay đổi cấu hình'}
        title={
          isEditMode
            ? requiresSignature
              ? 'Xác nhận thay đổi phạm vi ủy quyền'
              : 'Xác nhận cập nhật cấu hình'
            : 'Xác nhận thiết lập'
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: contentMaxWidth,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.notice}>
          <Info color={theme.primary} size={18} />
          <AppText style={styles.noticeText}>
            {requiresSignature
              ? 'Các hạn mức được mở rộng. Vui lòng kiểm tra thay đổi và ký lại Thỏa thuận ủy quyền.'
              : 'Vui lòng kiểm tra các thay đổi trước khi lưu cấu hình.'}
          </AppText>
        </View>

        {/* Configuration Summary Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <AppText style={styles.cardTitle}>{isEditMode ? 'Tóm tắt thay đổi (Cũ → Mới)' : 'Thông tin cấu hình'}</AppText>
            <Pressable accessibilityLabel="Chỉnh sửa thiết lập" onPress={handleBack}>
              <Pencil color={theme.primary} size={18} />
            </Pressable>
          </View>
          <SummaryRow label="Hạn mức Auto Invest" value={isEditMode ? `${Number(originalConfig.totalBudget ?? 0).toLocaleString('vi-VN')} → ${params.budget ?? '—'} VND` : `${params.budget ?? '—'} VND`}/>
          <SummaryRow label="Mức tối đa mỗi khoản" value={isEditMode ? `${Number(originalConfig.perLoanAmount ?? 0).toLocaleString('vi-VN')} → ${params.perLoan ?? '—'} VND` : `${params.perLoan ?? '—'} VND`} />
          <SummaryRow label="Hạn mức mỗi người vay" value={isEditMode ? `${Number(originalConfig.perBorrowerLimit ?? 0).toLocaleString('vi-VN')} → ${params.perBorrower ?? '—'} VND` : `${params.perBorrower ?? '—'} VND`} />
          <SummaryRow label="Lãi suất kỳ vọng" value={`${isEditMode ? `${Number(originalConfig.minInterestRate ?? 0)}% - ${Number(originalConfig.maxInterestRate ?? 0)}% → ` : ''}${params.minimumRate ?? '—'}% - ${params.maximumRate ?? '—'}%`} />
          <SummaryRow label="Kỳ hạn cho vay" value={`${isEditMode ? `${originalTermLabels.join(', ') || '—'} → ` : ''}${termLabels.join(', ') || '—'}`} />
          <SummaryRow
            label="Mức độ rủi ro"
            value={`${isEditMode ? `${riskLabel(originalRiskLevels)} → ` : ''}${riskLabel(riskLevels)}`}
          />
          <SummaryRow
            label="Sản phẩm vay"
            value={productsLoading ? 'Đang tải...' : `${isEditMode ? `${originalProductNames.join(', ') || '—'} → ` : ''}${productNames.join(', ') || '—'}`}
          />
          <SummaryRow label="Cơ chế vốn" value="Tự động quay vòng trong hạn mức (không phong tỏa ví)" />
        </View>

        {requiresSignature ? (
        /* Master Mandate Agreement Card */
        <View style={styles.mandateCard}>
          <View style={styles.mandateHeader}>
            <View style={styles.mandateHeaderLeft}>
              <View style={[styles.mandateIconBox, { backgroundColor: `${theme.primary}18` }]}>
                <FileText color={theme.primary} size={18} />
              </View>
              <AppText style={styles.mandateTitle}>Hợp đồng ủy quyền đầu tư</AppText>
            </View>
          </View>

          <AppText style={styles.mandateDescription}>
            Bằng việc xác nhận thỏa thuận này, bạn ủy quyền cho hệ thống PERA tự động tìm kiếm, khớp lệnh và xác
            nhận hợp đồng vay trực tiếp với Bên vay khi thỏa mãn 100% tiêu chí đã cài đặt.
          </AppText>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setDocModalVisible(true)}
            style={styles.viewDocumentButton}
          >
            <FileText color={theme.primary} size={14} />
            <AppText style={[styles.viewDocumentText, { color: theme.primary }]}>
              Xem toàn văn Thỏa thuận ủy quyền & Điều khoản
            </AppText>
          </TouchableOpacity>

          {/* Agreement Checkbox */}
          <Pressable onPress={() => setAgreed(!agreed)} style={styles.agreementCheckRow}>
            <View
              style={[
                styles.checkbox,
                { borderColor: agreed ? theme.primary : modernBankingColors.border },
                agreed && { backgroundColor: theme.primary },
              ]}
            >
              {agreed && <Check color={modernBankingColors.white} size={12} strokeWidth={3} />}
            </View>
            <AppText style={styles.agreementLabel}>
              Tôi đã đọc, hiểu rõ và đồng ý với{' '}
              <AppText style={[styles.agreementHighlight, { color: theme.primary }]}>
                Thỏa thuận ủy quyền khớp lệnh tự động
              </AppText>
              .
            </AppText>
          </Pressable>
          <Pressable onPress={() => setRiskAcknowledged(!riskAcknowledged)} style={styles.agreementCheckRow}>
            <View style={[styles.checkbox, { borderColor: riskAcknowledged ? theme.primary : modernBankingColors.border }, riskAcknowledged && { backgroundColor: theme.primary }]}>
              {riskAcknowledged && <Check color={modernBankingColors.white} size={12} strokeWidth={3} />}
            </View>
            <AppText style={styles.agreementLabel}>Tôi hiểu rủi ro khi mở rộng phạm vi đầu tư.</AppText>
          </Pressable>
        </View>
        ) : (
          <View style={styles.notice}>
            <Check color={theme.primary} size={18} />
            <AppText style={styles.noticeText}>Thay đổi này không làm tăng hạn mức nên không cần ký lại thỏa thuận ủy quyền.</AppText>
          </View>
        )}

        {/* Platform Notes Card */}
        <View style={styles.notesCard}>
          <View style={styles.notesTitleRow}>
            <ShieldCheck color={modernBankingColors.textSecondary} size={19} />
            <AppText style={styles.notesTitle}>Lưu ý quan trọng</AppText>
          </View>
          {[
            'PERA cung cấp hạ tầng kết nối công nghệ; hợp đồng vay xác lập trực tiếp giữa bạn và người vay.',
            'Dòng tiền giải ngân được luân chuyển an toàn qua đối tác ngân hàng/trung gian thanh toán liên kết.',
            'Bạn có toàn quyền hủy ủy quyền hoặc tắt chế độ đầu tư tự động bất kỳ lúc nào.',
          ].map((note) => (
            <View key={note} style={styles.noteRow}>
              <View style={[styles.bullet, { backgroundColor: theme.primary }]} />
              <AppText style={styles.noteText}>{note}</AppText>
            </View>
          ))}
        </View>

        {/* Actions */}
        <Pressable
          disabled={submitting || (requiresSignature && (!agreed || !riskAcknowledged))}
          onPress={handleStartSigning}
          style={({ pressed }) => [
            styles.activateButton,
            { backgroundColor: theme.primary },
            (submitting || (requiresSignature && (!agreed || !riskAcknowledged))) && styles.activateButtonDisabled,
            pressed && styles.pressed,
          ]}
        >
          {requiresSignature ? <LockKeyhole color={modernBankingColors.white} size={16} /> : <Check color={modernBankingColors.white} size={16} />}
          <AppText style={styles.activateButtonText}>{submitting ? 'Đang lưu...' : requiresSignature ? 'Ký xác thực & Lưu thay đổi' : 'Lưu thay đổi'}</AppText>
        </Pressable>

        <Pressable
          onPress={() => router.replace('/home')}
          style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
        >
          <AppText style={styles.cancelButtonText}>Hủy thiết lập</AppText>
        </Pressable>
      </ScrollView>

      {/* 1. Full Master Mandate Agreement Modal (Separated Component) */}
      <AutoInvestMandateModal
        onClose={() => setDocModalVisible(false)}
        primaryColor={theme.primary}
        summary={{
          interestRateRange: `${params.minimumRate ?? '0'}% – ${params.maximumRate ?? '20'}%/năm`,
          loanProducts: productNames.join(', '),
          perBorrowerLimit: params.perBorrower,
          perLoanAmount: params.perLoan,
          risks: riskLabel(riskLevels),
          terms: termLabels.join(', '),
          totalBudget: params.budget,
        }}
        visible={docModalVisible}
      />

      {/* 2. PIN & Smart OTP Verification Modal (matching manual handwritten investment flow) */}
      <Modal
        animationType="slide"
        onRequestClose={handleClosePinModal}
        onShow={() => {
          pinInputRef.current?.focus();
          setTimeout(() => pinInputRef.current?.focus(), 120);
        }}
        statusBarTranslucent
        transparent
        visible={pinModalVisible}
      >
        <View
          style={[
            styles.modalBackdrop,
            keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
          ]}
        >
          <Pressable onPress={handleClosePinModal} style={StyleSheet.absoluteFill} />
          <View
            style={[
              styles.pinSheetCard,
              {
                backgroundColor: theme.surface,
                maxWidth: sheetMaxWidth,
                paddingHorizontal: isCompact ? 14 : 22,
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>

            <View style={styles.sheetTitleRow}>
              <View style={{ width: 32 }} />
              <AppText style={[styles.sheetTitle, { color: theme.foreground }]}>
                {t('ui.investor.pinTitle')}
              </AppText>
              <TouchableOpacity
                hitSlop={10}
                onPress={handleClosePinModal}
                style={styles.closeBtn}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              Nhập mã PIN để xác thực ký Hợp đồng ủy quyền đầu tư
            </AppText>

            <View style={styles.pinShieldWrap}>
              <View style={[styles.pinShieldIconBox, { backgroundColor: `${theme.primary}18` }]}>
                {submitting ? (
                  <ActivityIndicator color={theme.primary} />
                ) : (
                  <LockKeyhole color={theme.primary} size={24} />
                )}
              </View>
            </View>

            <View style={styles.pinBoxesContainer}>
              <View pointerEvents="none" style={[styles.pinBoxesRow, isCompact && { gap: 6 }]}>
                {Array.from({ length: 6 }).map((_, index) => {
                  const isFilled = index < pin.length;
                  const isCurrent = index === pin.length;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        isCompact && { height: 48 },
                        {
                          borderColor: isCurrent
                            ? theme.primary
                            : isFilled
                              ? theme.foreground
                              : theme.border,
                          backgroundColor: theme.input,
                        },
                      ]}
                    >
                      {isFilled ? (
                        <View style={[styles.pinDot, { backgroundColor: theme.foreground }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>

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

            {errorMessage ? (
              <AppText style={styles.otpErrorMessage}>{errorMessage}</AppText>
            ) : (
              <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
                {submitting ? 'Đang kiểm tra mã PIN...' : t('ui.investor.pinGuide')}
              </AppText>
            )}
          </View>
        </View>
      </Modal>

      <TransactionSmartOtpModal
        errorMessage={errorMessage}
        onClose={handleCloseOtpModal}
        onSubmit={(smartOtp) =>
          void handleExecuteSigning(true, verifiedPin ?? '', smartOtp)
        }
        submitButtonText="Xác nhận"
        subtitle="Ký Hợp đồng khung ủy quyền đầu tư"
        title="Xác thực ký Smart OTP"
        userId={userId}
        visible={otpModalVisible}
        working={submitting}
      />
    </View>
  );
}
