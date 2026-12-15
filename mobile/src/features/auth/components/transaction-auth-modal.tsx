import { modernBankingColors } from '@/theme/tokens';
import { useEffect, useRef, useState } from 'react';
import {
ActivityIndicator,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LockKeyhole, ShieldCheck, X, Zap } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { startForegroundPolling } from '@/services/foreground-polling';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import {
generateSmartOtp,
} from '@/features/auth/services/smart-otp-generator';
import {
smartOtpStorage,
type SmartOtpCredentialLocalData,
} from '@/features/auth/services/smart-otp-storage';

// ============================================================================
// 1. REUSABLE TRANSACTION PIN MODAL (Step 1 - Matching existing App modal pattern)
// ============================================================================

export interface TransactionPinModalProps {
  working?: boolean;
  visible: boolean;
  onClose: () => void;
  onContinue: (pin: string) => void;
  title?: string;
  subtitle?: string;
  guideText?: string;
  continueButtonText?: string;
  errorMessage?: string | null;
}

export function TransactionPinModal({
  visible,
  onClose,
  onContinue,
  working = false,
  title = 'Nhập mã PIN giao dịch',
  subtitle = 'Nhập mã PIN gồm 6 chữ số để xác thực giao dịch',
  guideText = 'Mã PIN giúp bảo vệ và xác nhận bạn chính là người thực hiện giao dịch',
  continueButtonText = 'Tiếp tục',
  errorMessage = null,
}: TransactionPinModalProps) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { isCompact, sheetMaxWidth } = useResponsive();
  const pinInputRef = useRef<TextInput>(null);

  const [pin, setPin] = useState('');
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (visible) {
      const t = setTimeout(() => {
        setPin('');
        pinInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(t);
    }
  }, [visible]);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardHeight(e.endCoordinates.height),
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handlePinChange = (val: string) => {
    if (working || !visible) return;
    const cleaned = val.replace(/\D/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      Keyboard.dismiss();
      onContinue(cleaned);
    }
  };

  const handleContinue = () => {
    if (working || !visible || pin.length < 4) return;
    Keyboard.dismiss();
    onContinue(pin);
  };

  return (
    <Modal
      animationType="slide"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View
        style={[
          styles.pinModalBackdrop,
          { paddingBottom: keyboardHeight > 0 ? keyboardHeight : Math.max(insets.bottom, 16) },
        ]}
      >
        <Pressable onPress={onClose} style={StyleSheet.absoluteFill} />

        <View
          style={[
            styles.pinSheetCard,
            {
              backgroundColor: isDark ? '#1E293B' : theme.surface,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
              maxWidth: sheetMaxWidth,
              paddingHorizontal: isCompact ? 14 : 22,
            },
          ]}
        >
          {/* Sheet Handle */}
          <View style={styles.sheetHandleWrap}>
            <View
              style={[
                styles.sheetHandle,
                { backgroundColor: isDark ? '#475569' : modernBankingColors.disabled },
              ]}
            />
          </View>

          {/* Title Row */}
          <View style={styles.sheetTitleRow}>
            <View style={{ width: 32 }} />
            <AppText style={[styles.sheetTitle, { color: theme.foreground }]}>
              {title}
            </AppText>
            <TouchableOpacity hitSlop={10} onPress={onClose} style={styles.closeBtn}>
              <X color={theme.mutedForeground} size={20} />
            </TouchableOpacity>
          </View>

          {/* Subtitle */}
          <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
            {subtitle}
          </AppText>

          {/* Shield Icon Box */}
          <View style={styles.pinShieldWrap}>
            <View
              style={[
                styles.pinShieldIconBox,
                { backgroundColor: isDark ? 'rgba(217, 119, 6, 0.15)' : `${theme.primary}18` },
              ]}
            >
              <LockKeyhole color={theme.primary} size={24} />
            </View>
          </View>

          {/* 6-box PIN digit representation */}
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
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.input,
                        borderColor: isCurrent
                          ? theme.primary
                          : isFilled
                            ? theme.foreground
                            : theme.border,
                      },
                    ]}
                  >
                    {isFilled ? (
                      <View
                        style={[
                          styles.pinDot,
                          { backgroundColor: theme.foreground },
                        ]}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>

            {/* Hidden native input */}
            <TextInput
              autoFocus
              caretHidden
              inputMode="numeric"
              keyboardType={Platform.OS === 'ios' ? 'number-pad' : 'numeric'}
              maxLength={6}
              editable={!working}
              onChangeText={handlePinChange}
              ref={pinInputRef}
              showSoftInputOnFocus
              style={styles.realOverlayInput}
              value={pin}
            />
          </View>

          {errorMessage ? (
            <AppText style={styles.pinErrorMessage}>{errorMessage}</AppText>
          ) : (
            <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
              {guideText}
            </AppText>
          )}

          {/* Tiếp tục button */}
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={working || pin.length < 4}
            onPress={handleContinue}
            style={[
              styles.pinContinueBtn,
              {
                backgroundColor: pin.length >= 4 ? theme.primary : (isDark ? '#334155' : modernBankingColors.disabled),
              },
            ]}
          >
            <AppText
              style={[
                styles.pinContinueText,
                { color: pin.length >= 4 ? modernBankingColors.white : theme.mutedForeground },
              ]}
            >
              {working ? 'Đang xác thực…' : continueButtonText}
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

// ============================================================================
// 2. REUSABLE SMART OTP MODAL (Step 2 - Matching existing App modal pattern)
// ============================================================================

export interface TransactionSmartOtpModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (otp: string) => Promise<void> | void;
  title?: string;
  subtitle?: string;
  userId?: string | null;
  working?: boolean;
  errorMessage?: string | null;
  submitButtonText?: string;
}

export function TransactionSmartOtpModal({
  visible,
  onClose,
  onSubmit,
  title = 'Xác thực ký Smart OTP',
  subtitle = 'Xác nhận giao dịch an toàn',
  userId,
  working = false,
  errorMessage = null,
  submitButtonText = 'Xác nhận',
}: TransactionSmartOtpModalProps) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { horizontalPadding, isCompact, modalMaxWidth } = useResponsive();
  const otpInputRef = useRef<TextInput>(null);

  const [smartOtp, setSmartOtp] = useState('');
  const [otpTimer, setOtpTimer] = useState<number>(30);
  const [localError, setLocalError] = useState<string | null>(null);
  const autoFillLock = useRef(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [credential, setCredential] = useState<SmartOtpCredentialLocalData | null>(null);

  // Auto fetch Smart OTP and continuously reload when period window expires
  useEffect(() => {
    if (!visible) return;

    let isMounted = true;
    let localCred: SmartOtpCredentialLocalData | null = null;

    const updateTotpAndTimer = () => {
      if (!isMounted) return;
      const period = localCred?.period || 30;
      const epoch = Math.floor(Date.now() / 1000);
      const remaining = period - (epoch % period);
      // countdown value: 30, 29, ..., 2, 1, then loops smoothly
      setOtpTimer(remaining === 0 ? period : remaining);

      // Auto-reload continuous TOTP when credential is valid on device
      if (localCred) {
        const nextOtp = generateSmartOtp(localCred);
        if (nextOtp && /^\d{6}$/.test(nextOtp)) {
          setSmartOtp(nextOtp);
        }
      }
    };

    const loadAndStart = async () => {
      setLocalError(null);
      if (userId) {
        try {
          const cred = await smartOtpStorage.getSmartOtpSecret(userId);
          if (isMounted) {
            localCred = cred;
            setCredential(cred);
            if (cred) {
              const initialOtp = generateSmartOtp(cred);
              if (initialOtp && /^\d{6}$/.test(initialOtp)) {
                setSmartOtp(initialOtp);
              }
            }
          }
        } catch {
          // ignore error
        }
      }
      updateTotpAndTimer();
    };

    void loadAndStart();

    const stopPolling = startForegroundPolling(updateTotpAndTimer, 1000);

    const t = setTimeout(() => otpInputRef.current?.focus(), 150);

    return () => {
      isMounted = false;
      stopPolling();
      clearTimeout(t);
      setCredential(null);
      setSmartOtp('');
    };
  }, [visible, userId]);

  const handleManualAutoFill = async () => {
    if (working || autoFillLock.current) return;
    if (!userId) {
      setLocalError('Chưa xác định tài khoản người dùng.');
      return;
    }
    autoFillLock.current = true;
    setAutoFilling(true);
    try {
      const cred = await smartOtpStorage.getSmartOtpSecret(userId);
      if (!cred) {
        setLocalError(
          'Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.',
        );
        return;
      }
      setLocalError(null);
      setCredential(cred);
      const otp = generateSmartOtp(cred);
      setSmartOtp(otp);
      const period = cred.period || 30;
      const epoch = Math.floor(Date.now() / 1000);
      const remaining = period - (epoch % period);
      setOtpTimer(remaining === 0 ? period : remaining);
    } catch {
      setLocalError('Không thể tạo mã Smart OTP trên thiết bị.');
    } finally {
      autoFillLock.current = false;
      setAutoFilling(false);
    }
  };

  const handleConfirm = () => {
    if (smartOtp.length < 6 || working || autoFilling) return;
    Keyboard.dismiss();
    void onSubmit(smartOtp);
  };

  const displayError = localError || errorMessage;

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <KeyboardAvoidingView
        behavior={getSafeKeyboardBehavior(Platform.OS, true)}
        style={styles.otpKeyboardAvoidingView}
      >
        <View style={[styles.otpModalBackdrop, { paddingHorizontal: horizontalPadding }]}>
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              onClose();
            }}
            style={StyleSheet.absoluteFill}
          />
          <ScrollView
            bounces={false}
            contentContainerStyle={styles.otpModalScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={styles.otpModalScroll}
          >
            <Pressable
              onPress={(e) => e.stopPropagation()}
              style={[
                styles.otpCard,
                {
                  backgroundColor: isDark ? '#1E293B' : theme.surface,
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                  borderWidth: isDark ? 1 : 0,
                  maxWidth: modalMaxWidth,
                },
              ]}
            >
              {/* Header Bar */}
              <View style={[styles.otpHeaderBar, { backgroundColor: theme.primary }]}>
                <View style={styles.otpHeaderLeft}>
                  <View style={styles.otpShieldBox}>
                    <ShieldCheck color={modernBankingColors.white} size={18} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.otpHeaderTitle}>{title}</AppText>
                    <AppText numberOfLines={1} style={styles.otpHeaderSub}>
                      {subtitle}
                    </AppText>
                  </View>
                </View>

                <View style={styles.otpTimerBadge}>
                  <AppText style={styles.otpTimerBadgeText}>{otpTimer}</AppText>
                </View>
              </View>

              {/* Body */}
              <View style={styles.otpBody}>
                {/* Auto Fill Pill Button */}
                <TouchableOpacity
                  activeOpacity={0.7}
                  disabled={working || autoFilling}
                  onPress={() => void handleManualAutoFill()}
                  style={[
                    styles.autoFillPill,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.input },
                  ]}
                >
                  <Zap color={theme.primary} size={14} />
                  <AppText style={[styles.autoFillText, { color: theme.primary }]}>
                    {credential || smartOtp.length === 6
                      ? 'Mã Smart OTP tự động cập nhật liên tục'
                      : 'Lấy mã Smart OTP trên thiết bị'}
                  </AppText>
                </TouchableOpacity>

                <AppText style={[styles.otpActionLabel, { color: theme.mutedForeground }]}>
                  Nhập mã Smart OTP 6 chữ số hiển thị trên thiết bị
                </AppText>

                {/* 6 Digit Representation */}
                <TouchableOpacity
                  activeOpacity={1}
                  onPress={() => otpInputRef.current?.focus()}
                  style={styles.otpDigitsContainer}
                >
                  <View style={[styles.otpDigitsRow, isCompact && { gap: 5 }]}>
                    {Array.from({ length: 6 }, (_, idx) => smartOtp[idx] ?? '').map((digit, idx) => (
                      <View
                        key={idx}
                        style={[
                          styles.otpDigitBox,
                          isCompact && { height: 42 },
                          {
                            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.surface,
                            borderColor:
                              idx === smartOtp.length
                                ? theme.primary
                                : digit
                                  ? theme.foreground
                                  : theme.border,
                          },
                        ]}
                      >
                        <AppText style={[styles.otpDigitText, { color: theme.foreground }]}>
                          {digit}
                        </AppText>
                      </View>
                    ))}
                  </View>

                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!working && !autoFilling}
                    inputMode="numeric"
                    keyboardType="number-pad"
                    maxLength={6}
                    onChangeText={(value) => {
                      setSmartOtp(value.replace(/\D/g, '').slice(0, 6));
                      setLocalError(null);
                    }}
                    ref={otpInputRef}
                    style={styles.realOverlayInput}
                    value={smartOtp}
                  />
                </TouchableOpacity>

                {/* Progress bar */}
                <View
                  style={[
                    styles.otpProgressTrack,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.otpProgressFill,
                      {
                        backgroundColor: theme.primary,
                        width: `${Math.min(100, Math.max(0, (otpTimer / 30) * 100))}%`,
                      },
                    ]}
                  />
                </View>

                <AppText style={[styles.otpTimerText, { color: theme.mutedForeground }]}>
                  Mã xác thực có hiệu lực trong {otpTimer}s
                </AppText>

                {displayError ? (
                  <AppText style={styles.otpErrorMessage}>{displayError}</AppText>
                ) : null}

                {/* Action Buttons */}
                <View style={styles.otpActionButtons}>
                  <TouchableOpacity
                    disabled={working}
                    onPress={onClose}
                    style={[
                      styles.otpCancelBtn,
                      { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.input },
                    ]}
                  >
                    <AppText style={[styles.otpCancelText, { color: theme.mutedForeground }]}>
                      Hủy
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    disabled={working || autoFilling || smartOtp.length < 6}
                    onPress={handleConfirm}
                    style={[
                      styles.otpConfirmBtn,
                      {
                        backgroundColor:
                          smartOtp.length >= 6
                            ? theme.primary
                            : isDark
                              ? '#334155'
                              : modernBankingColors.disabled,
                      },
                    ]}
                  >
                    {working ? (
                      <ActivityIndicator color={modernBankingColors.white} size="small" />
                    ) : (
                      <AppText style={styles.otpConfirmText}>{submitButtonText}</AppText>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ============================================================================
// 3. COMBINED 2-STEP TRANSACTION AUTH MODAL (Step 1: PIN -> Step 2: Smart OTP)
// ============================================================================

export interface TransactionAuthModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (credentials: { pin: string; otp: string }) => Promise<void> | void;
  title?: string;
  description?: string;
  submitButtonText?: string;
  currentUserId?: string | null;
  working?: boolean;
  errorMessage?: string | null;
}

export function TransactionAuthModal({
  visible,
  onClose,
  onSubmit,
  title = 'Xác thực giao dịch',
  description,
  submitButtonText = 'Xác nhận',
  currentUserId,
  working = false,
  errorMessage = null,
}: TransactionAuthModalProps) {
  const [step, setStep] = useState<'PIN' | 'OTP'>('PIN');
  const [pin, setPin] = useState('');
  const [prevVisible, setPrevVisible] = useState(visible);

  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setStep('PIN');
      setPin('');
    }
  }

  const handlePinContinue = (enteredPin: string) => {
    setPin(enteredPin);
    setStep('OTP');
  };

  const handleOtpSubmit = async (enteredOtp: string) => {
    await onSubmit({ pin, otp: enteredOtp });
  };

  if (!visible) return null;

  return (
    <>
      <TransactionPinModal
        continueButtonText="Tiếp tục"
        guideText="Mã PIN giúp bảo vệ và xác nhận bạn chính là người thực hiện giao dịch"
        onClose={onClose}
        onContinue={handlePinContinue}
        subtitle={description || 'Nhập mã PIN gồm 6 chữ số để xác thực giao dịch'}
        title="Nhập mã PIN giao dịch"
        visible={step === 'PIN'}
      />

      <TransactionSmartOtpModal
        errorMessage={errorMessage}
        onClose={onClose}
        onSubmit={handleOtpSubmit}
        submitButtonText={submitButtonText}
        subtitle={title}
        title="Xác thực Smart OTP"
        userId={currentUserId}
        visible={step === 'OTP'}
        working={working}
      />
    </>
  );
}

export default TransactionAuthModal;

// ============================================================================
// STYLES (Matching existing auto-invest-confirmation-screen and payoff-screen)
// ============================================================================

const styles = StyleSheet.create({
  // PIN Sheet Modal
  pinModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  pinSheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    elevation: 12,
    paddingBottom: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    width: '100%',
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
    flex: 1,
    height: 54,
    justifyContent: 'center',
    maxWidth: 46,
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
  pinGuideText: {
    fontSize: 11.5,
    marginTop: 12,
    textAlign: 'center',
  },
  pinErrorMessage: {
    color: modernBankingColors.error,
    fontSize: 12,
    marginTop: 10,
    textAlign: 'center',
  },
  pinContinueBtn: {
    alignItems: 'center',
    borderRadius: 14,
    height: 48,
    justifyContent: 'center',
    marginTop: 16,
    width: '100%',
  },
  pinContinueText: {
    fontSize: 14,
    fontWeight: '800',
  },

  // Smart OTP Modal
  otpKeyboardAvoidingView: {
    flex: 1,
  },
  otpModalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  otpModalScroll: {
    width: '100%',
  },
  otpModalScrollContent: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 20,
  },
  otpCard: {
    alignSelf: 'center',
    borderRadius: 24,
    elevation: 8,
    maxWidth: 380,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    width: '100%',
  },
  otpHeaderBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  otpHeaderLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 12,
  },
  otpShieldBox: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  otpHeaderTitle: {
    color: modernBankingColors.white,
    fontSize: 15.5,
    fontWeight: '800',
  },
  otpHeaderSub: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 11.5,
    marginTop: 1,
  },
  otpTimerBadge: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  otpTimerBadgeText: {
    color: modernBankingColors.textPrimary,
    fontSize: 13.5,
    fontWeight: '800',
  },
  otpBody: {
    alignItems: 'center',
    padding: 20,
  },
  autoFillPill: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  autoFillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  otpActionLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 14,
  },
  otpDigitsContainer: {
    alignItems: 'center',
    height: 52,
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
  },
  otpDigitsRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    width: '100%',
  },
  otpDigitBox: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    flex: 1,
    height: 48,
    justifyContent: 'center',
    maxWidth: 44,
  },
  otpDigitText: {
    fontSize: 20,
    fontWeight: '800',
  },
  otpProgressTrack: {
    borderRadius: 2,
    height: 3.5,
    marginTop: 18,
    overflow: 'hidden',
    width: '100%',
  },
  otpProgressFill: {
    height: '100%',
  },
  otpTimerText: {
    fontSize: 11.5,
    marginTop: 6,
  },
  otpErrorMessage: {
    color: modernBankingColors.error,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
  },
  otpActionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
    width: '100%',
  },
  otpCancelBtn: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    height: 48,
    justifyContent: 'center',
  },
  otpCancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  otpConfirmBtn: {
    alignItems: 'center',
    borderRadius: 14,
    flex: 1,
    height: 48,
    justifyContent: 'center',
  },
  otpConfirmText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '800',
  },
});
