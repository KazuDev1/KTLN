import { startForegroundPolling } from '@/services/foreground-polling';
import { modernBankingColors } from '@/theme/tokens';
import React,{ useEffect, useRef, useState } from 'react';
import {
Alert,
Keyboard,
KeyboardAvoidingView,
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
Zap,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import {
AUTO_INVEST_RISK_OPTIONS,
type AutoInvestRiskLevel,
} from '@/features/investor/const/auto-invest.const';
import { AutoInvestMandateModal } from '@/features/investor/components/AutoInvestMandateModal';
import { useI18n } from '@/i18n';
import { useResponsive } from '@/hooks/use-responsive';
import { styles } from '@/styles/auto-invest-confirmation-screen.styles';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { generateCurrentSmartOtp } from '@/features/auth/services/smart-otp-generator';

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
  const { contentMaxWidth, horizontalPadding, isCompact, modalMaxWidth, sheetMaxWidth } = useResponsive();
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

  // Signing Verification States (PIN & Smart OTP)
  const [pin, setPin] = useState<string>('');
  const [pinModalVisible, setPinModalVisible] = useState<boolean>(false);
  const pinInputRef = useRef<TextInput>(null);

  const [smartOtp, setSmartOtp] = useState<string>('');
  const [otpModalVisible, setOtpModalVisible] = useState<boolean>(false);
  const [otpTimer, setOtpTimer] = useState<number>(30);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const otpInputRef = useRef<TextInput>(null);

  // OTP Timer countdown
  useEffect(() => {
    if (!otpModalVisible) return;
    const updateRemainingTime = () => {
      const epochSeconds = Math.floor(Date.now() / 1000);
      setOtpTimer(30 - (epochSeconds % 30));
    };
    return startForegroundPolling(updateRemainingTime, 1000, true);
  }, [otpModalVisible]);

  useEffect(() => {
    if (!otpModalVisible) return;
    const timeout = setTimeout(() => otpInputRef.current?.focus(), 80);
    return () => clearTimeout(timeout);
  }, [otpModalVisible]);

  useEffect(() => {
    if (pinModalVisible) {
      const t = setTimeout(() => pinInputRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [pinModalVisible]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/investments/auto-invest-setup');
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
    setPinModalVisible(true);
  };

  const handlePinChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      setTimeout(() => {
        setPinModalVisible(false);
        setSmartOtp('');
        setOtpTimer(30);
        setErrorMessage(null);
        setOtpModalVisible(true);
      }, 250);
    }
  };

  async function handleExecuteSigning(verifySignature = true) {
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
    if (verifySignature && !/^\d{6}$/.test(smartOtp)) {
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
          ? { smartOtp, transactionPin: pin }
          : {}),
      };
      const config = params.mode === 'edit'
        ? await financeApi.updateAutoInvest({
            ...setupInput,
            configVersion: parsedConfigVersion,
          })
        : await financeApi.setupAutoInvest({
            ...setupInput,
            smartOtp,
            transactionPin: pin,
          });
      setSubmitting(false);
      setPin('');
      setOtpModalVisible(false);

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
      setSubmitting(false);
      setErrorMessage(error instanceof Error ? error.message : 'Không thể kích hoạt Auto Invest.');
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

      {/* 2. PIN Verification Modal (Step 1 of Signing) */}
      <Modal
        animationType="slide"
        onRequestClose={() => setPinModalVisible(false)}
        transparent
        visible={pinModalVisible}
      >
        <View style={styles.modalBackdrop}>
          <Pressable onPress={() => setPinModalVisible(false)} style={StyleSheet.absoluteFill} />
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
                Nhập mã PIN giao dịch
              </AppText>
              <TouchableOpacity
                onPress={() => setPinModalVisible(false)}
                style={styles.closeBtn}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              Nhập mã PIN gồm 6 chữ số để xác thực ký hợp đồng
            </AppText>

            <View style={styles.pinShieldWrap}>
              <View style={[styles.pinShieldIconBox, { backgroundColor: `${theme.primary}18` }]}>
                <LockKeyhole color={theme.primary} size={24} />
              </View>
            </View>

            <View style={styles.pinBoxesContainer}>
              <View style={[styles.pinBoxesRow, isCompact && { gap: 6 }]}>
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

            <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
              Mã PIN giúp bảo vệ và xác nhận bạn chính là người ủy quyền
            </AppText>
          </View>
        </View>
      </Modal>

      {/* 3. Smart OTP Verification Modal (Step 2 of Signing - Non-repudiation) */}
      <Modal
        animationType="fade"
        onRequestClose={() => setOtpModalVisible(false)}
        transparent
        visible={otpModalVisible}
      >
        <KeyboardAvoidingView
          behavior={getSafeKeyboardBehavior(Platform.OS, true)}
          style={styles.otpKeyboardAvoidingView}
        >
          <View style={[styles.otpModalBackdrop, { paddingHorizontal: horizontalPadding }]}>
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                setOtpModalVisible(false);
              }}
              style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
            />
            <ScrollView
              bounces={false}
              contentContainerStyle={styles.otpModalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.otpModalScroll}
            >
              <Pressable style={[styles.otpCard, { backgroundColor: theme.surface, maxWidth: modalMaxWidth }]}>
                <View style={[styles.otpHeaderBar, { backgroundColor: theme.primary }]}>
                  <View style={styles.otpHeaderLeft}>
                    <View style={styles.otpShieldBox}>
                      <ShieldCheck color={modernBankingColors.white} size={18} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={styles.otpHeaderTitle}>Xác thực ký Smart OTP</AppText>
                      <AppText numberOfLines={1} style={styles.otpHeaderSub}>
                        Ký Hợp đồng khung ủy quyền đầu tư
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.otpTimerBadge}>
                    <AppText style={styles.otpTimerBadgeText}>{otpTimer}</AppText>
                  </View>
                </View>

                <View style={styles.otpBody}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={async () => {
                      const otp = userId ? await generateCurrentSmartOtp(userId) : null;
                      if (!otp) {
                        setErrorMessage(
                          'Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.',
                        );
                        return;
                      }
                      setErrorMessage(null);
                      setSmartOtp(otp);
                    }}
                    style={[styles.autoFillPill, { backgroundColor: theme.input }]}
                  >
                    <Zap color={theme.foreground} size={13} />
                    <AppText style={[styles.autoFillText, { color: theme.foreground }]}>
                      Lấy mã Smart OTP trên thiết bị
                    </AppText>
                  </TouchableOpacity>

                  <AppText style={[styles.otpActionLabel, { color: theme.mutedForeground }]}>
                    Nhập mã Smart OTP 6 chữ số hiển thị trên thiết bị
                  </AppText>

                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(value) => {
                      setSmartOtp(value.replace(/\D/g, '').slice(0, 6));
                      setErrorMessage(null);
                    }}
                    ref={otpInputRef}
                    secureTextEntry
                    style={[styles.otpInput, { borderColor: theme.border, color: theme.foreground }]}
                    value={smartOtp}
                  />

                  <View style={[styles.otpDigitsRow, isCompact && { gap: 5 }]}>
                    {Array.from({ length: 6 }, (_, idx) => smartOtp[idx] ?? '').map((digit, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.otpDigitBox,
                          isCompact && { height: 42 },
                          {
                            backgroundColor: theme.surface,
                            borderColor: idx === smartOtp.length ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <AppText style={[styles.otpDigitText, { color: theme.foreground }]}>
                          {digit}
                        </AppText>
                      </View>
                    ))}
                  </View>

                  <View style={[styles.otpProgressTrack, { backgroundColor: theme.border }]}>
                    <View
                      style={[
                        styles.otpProgressFill,
                        {
                          backgroundColor: theme.primary,
                          width: `${(otpTimer / 30) * 100}%`,
                        },
                      ]}
                    />
                  </View>

                  <AppText style={[styles.otpTimerText, { color: theme.mutedForeground }]}>
                    Mã xác thực có hiệu lực trong {otpTimer}s
                  </AppText>

                  {errorMessage ? (
                    <AppText style={styles.otpErrorMessage}>{errorMessage}</AppText>
                  ) : null}

                  <View style={styles.otpActionButtons}>
                    <TouchableOpacity
                      disabled={submitting}
                      onPress={() => setOtpModalVisible(false)}
                      style={[styles.otpCancelBtn, { backgroundColor: theme.input }]}
                    >
                      <AppText style={[styles.otpCancelText, { color: theme.mutedForeground }]}>
                        Hủy
                      </AppText>
                    </TouchableOpacity>

                    <TouchableOpacity
                      disabled={submitting || smartOtp.length !== 6 || otpTimer <= 0}
                      onPress={() => void handleExecuteSigning(true)}
                      style={[
                        styles.otpConfirmBtn,
                        {
                          backgroundColor:
                            smartOtp.length === 6 && otpTimer > 0 ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <AppText style={styles.otpConfirmText}>
                        {submitting ? 'Đang ký...' : 'Xác nhận'}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
