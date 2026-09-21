import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronLeft,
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
import { AUTO_INVEST_TERM_OPTIONS } from '@/features/investor/const/auto-invest.const';
import { AutoInvestStepIndicator } from '@/features/investor/components/AutoInvestStepIndicator';
import { AutoInvestMandateModal } from '@/features/investor/components/AutoInvestMandateModal';
import { styles } from '@/styles/auto-invest-confirmation-screen.styles';
import { useAppTheme } from '@/theme/theme-provider';

type ConfirmationParams = {
  autoReinvest?: string;
  budget?: string;
  maximumRate?: string;
  minimumRate?: string;
  perBorrower?: string;
  perLoan?: string;
  productNames?: string;
  risks?: string;
  termClassifications?: string;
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

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <AppText style={styles.summaryLabel}>{label}</AppText>
      <AppText style={styles.summaryValue}>{value}</AppText>
    </View>
  );
}

export function AutoInvestConfirmationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
  const params = useLocalSearchParams<ConfirmationParams>();
  const risks = parseStringArray(params.risks);
  const productNames = parseStringArray(params.productNames);
  const classifications = parseNumberArray(params.termClassifications);
  const termLabels = AUTO_INVEST_TERM_OPTIONS
    .filter((option) => classifications.includes(option.classification))
    .map((option) => option.label);

  // Mandate Agreement States (default to unselected so user deliberately accepts)
  const [agreed, setAgreed] = useState<boolean>(false);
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
    let interval: ReturnType<typeof setInterval>;
    if (otpModalVisible && otpTimer > 0) {
      interval = setInterval(() => {
        setOtpTimer((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [otpModalVisible, otpTimer]);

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
    if (!agreed) {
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

  const handleExecuteSigning = () => {
    if (otpTimer <= 0 || !/^\d{6}$/.test(smartOtp)) {
      setErrorMessage('Mã Smart OTP không hợp lệ hoặc đã hết hạn.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    // Simulate signing process and generate Standing Mandate Evidence Reference
    setTimeout(() => {
      setSubmitting(false);
      setPin('');
      setOtpModalVisible(false);

      const mandateCode = `AUT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
        100000 + Math.random() * 900000,
      )}`;
      const signedAt = new Date().toISOString();

      router.push({
        pathname: '/investments/auto-invest-completed',
        params: {
          ...params,
          mandateCode,
          signedAt,
        },
      });
    }, 600);
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={[styles.navigationBar, { height: 48 + insets.top, paddingTop: insets.top }]}>
        <Pressable
          accessibilityLabel="Quay lại"
          accessibilityRole="button"
          hitSlop={10}
          onPress={handleBack}
          style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
        >
          <ChevronLeft color="#172033" size={22} strokeWidth={2} />
        </Pressable>
        <AppText style={styles.navigationTitle}>Xác nhận thiết lập</AppText>
        <View style={styles.headerAction} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <AutoInvestStepIndicator currentStep={2} primaryColor={theme.primary} />

        <View style={styles.notice}>
          <Info color={theme.primary} size={18} />
          <AppText style={styles.noticeText}>
            Vui lòng kiểm tra lại thông tin cấu hình và ký Hợp đồng ủy quyền đầu tư tự động trước khi kích hoạt.
          </AppText>
        </View>

        {/* Configuration Summary Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <AppText style={styles.cardTitle}>Thông tin cấu hình</AppText>
            <Pressable accessibilityLabel="Chỉnh sửa thiết lập" onPress={handleBack}>
              <Pencil color={theme.primary} size={18} />
            </Pressable>
          </View>
          <SummaryRow label="Tổng ngân sách" value={`${params.budget ?? '—'} VND`} />
          <SummaryRow label="Số tiền mỗi khoản" value={`${params.perLoan ?? '—'} VND`} />
          <SummaryRow label="Tối đa một người vay" value={`${params.perBorrower ?? '—'} VND`} />
          <SummaryRow label="Lãi suất kỳ vọng" value={`${params.minimumRate ?? '—'}% - ${params.maximumRate ?? '—'}%`} />
          <SummaryRow label="Kỳ hạn cho vay" value={termLabels.join(', ') || '—'} />
          <SummaryRow label="Mức độ rủi ro" value={risks.join(', ') || '—'} />
          <SummaryRow label="Loại khoản vay" value={productNames.join(', ') || '—'} />
          <SummaryRow label="Tái đầu tư gốc" value={params.autoReinvest === 'true' ? 'Có' : 'Không'} />
        </View>

        {/* Master Mandate Agreement Card */}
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
            Bằng việc xác nhận thỏa thuận này, bạn ủy quyền cho hệ thống LendMate tự động tìm kiếm, khớp lệnh và xác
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
                { borderColor: agreed ? theme.primary : '#94A3B8' },
                agreed && { backgroundColor: theme.primary },
              ]}
            >
              {agreed && <Check color="#FFFFFF" size={12} strokeWidth={3} />}
            </View>
            <AppText style={styles.agreementLabel}>
              Tôi đã đọc, hiểu rõ và đồng ý với{' '}
              <AppText style={[styles.agreementHighlight, { color: theme.primary }]}>
                Thỏa thuận ủy quyền khớp lệnh tự động
              </AppText>
              .
            </AppText>
          </Pressable>
        </View>

        {/* Platform Notes Card */}
        <View style={styles.notesCard}>
          <View style={styles.notesTitleRow}>
            <ShieldCheck color="#64748B" size={19} />
            <AppText style={styles.notesTitle}>Lưu ý quan trọng</AppText>
          </View>
          {[
            'LendMate cung cấp hạ tầng kết nối công nghệ; hợp đồng vay xác lập trực tiếp giữa bạn và người vay.',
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
          disabled={!agreed}
          onPress={handleStartSigning}
          style={({ pressed }) => [
            styles.activateButton,
            { backgroundColor: theme.primary },
            !agreed && styles.activateButtonDisabled,
            pressed && styles.pressed,
          ]}
        >
          <LockKeyhole color="#FFFFFF" size={16} />
          <AppText style={styles.activateButtonText}>Ký thỏa thuận & Bật đầu tư</AppText>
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
          <Pressable onPress={() => setPinModalVisible(false)} style={{ flex: 1 }} />
          <View style={[styles.pinSheetCard, { backgroundColor: theme.surface }]}>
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
              <View style={styles.pinBoxesRow}>
                {Array.from({ length: 6 }).map((_, index) => {
                  const isFilled = index < pin.length;
                  const isCurrent = index === pin.length;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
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
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.otpKeyboardAvoidingView}
        >
          <View style={styles.otpModalBackdrop}>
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
              <Pressable style={[styles.otpCard, { backgroundColor: theme.surface }]}>
                <View style={[styles.otpHeaderBar, { backgroundColor: theme.primary }]}>
                  <View style={styles.otpHeaderLeft}>
                    <View style={styles.otpShieldBox}>
                      <ShieldCheck color="#FFFFFF" size={18} />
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
                    onPress={() => setSmartOtp('123456')}
                    style={[styles.autoFillPill, { backgroundColor: theme.input }]}
                  >
                    <Zap color={theme.foreground} size={13} />
                    <AppText style={[styles.autoFillText, { color: theme.foreground }]}>
                      Chạm để điền mã OTP mẫu (123456)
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

                  <View style={styles.otpDigitsRow}>
                    {Array.from({ length: 6 }, (_, idx) => smartOtp[idx] ?? '').map((digit, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.otpDigitBox,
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
                      onPress={handleExecuteSigning}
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
