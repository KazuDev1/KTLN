import { modernBankingColors } from '@/theme/tokens';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Phone,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useToast } from '@/components/ui/toast';
import { authService } from '@/features/auth/api/auth.api';
import {
  passwordResetStep1Schema,
  passwordResetStep2Schema,
  PasswordResetStep1SubmitValues,
  PasswordResetStep1Values,
  PasswordResetStep2SubmitValues,
  PasswordResetStep2Values,
} from '@/features/auth/schemas/password-reset.schema';
import { usePasswordResetStore } from '@/features/auth/stores/password-reset.store';
import { AuthError } from '@/features/auth/types/auth.types';
import {
  formatPhoneInputDisplay,
  maskPhoneNumber,
  sanitizePhoneInput,
} from '@/features/auth/utils/normalize-phone-number';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import type { TranslationKey } from '@/i18n/types';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;
const TEST_OTP_CODE = '123456';

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function resetErrorMessage(error: unknown, t: Translate) {
  if (!(error instanceof AuthError)) return t('ui.auth.requestFailed');
  if (error.code === 'INVALID_CREDENTIALS') return t('ui.auth.unregisteredPhone');
  if (error.code === 'INVALID_OTP') return t('ui.auth.invalidOtp');
  if (error.code === 'VALIDATION_ERROR') return t('ui.auth.invalidInfo');
  if (error.code === 'NETWORK_ERROR') return t('ui.auth.serverConnection');
  if (error.code === 'REQUEST_TIMEOUT') return t('ui.auth.requestTimeout');
  return error.message || t('ui.auth.requestFailed');
}

function formatCountdown(seconds: number) {
  return `00:${Math.max(seconds, 0).toString().padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// 6 Digit OTP Inputs Component (Matching Firebase OTP Screen)
// ---------------------------------------------------------------------------
function OtpInputs({
  digits,
  disabled,
  error,
  focusedIndex,
  onChange,
  onFocusChange,
}: {
  digits: string[];
  disabled: boolean;
  error: boolean;
  focusedIndex: number | null;
  onChange: (next: string[]) => void;
  onFocusChange: (index: number | null) => void;
}) {
  const { theme } = useAppTheme();
  const refs = useRef<(TextInput | null)[]>([]);

  function updateDigit(index: number, text: string) {
    const incoming = text.replace(/\D/g, '').slice(0, OTP_LENGTH - index);
    const next = [...digits];

    if (!incoming) {
      next[index] = '';
      onChange(next);
      return;
    }

    incoming.split('').forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    onChange(next);
    refs.current[Math.min(index + incoming.length, OTP_LENGTH - 1)]?.focus();
  }

  return (
    <View style={styles.otpRow}>
      {digits.map((digit, index) => {
        const isFocused = focusedIndex === index;
        const isFilled = Boolean(digit);
        return (
          <TextInput
            ref={(input) => {
              refs.current[index] = input;
            }}
            key={`forgot-step1-otp-${index}`}
            accessibilityLabel={`Chữ số OTP thứ ${index + 1}`}
            autoComplete="sms-otp"
            editable={!disabled}
            keyboardType="number-pad"
            maxLength={index === 0 ? OTP_LENGTH : 1}
            onBlur={() => onFocusChange(null)}
            onChangeText={(text) => updateDigit(index, text)}
            onFocus={() => onFocusChange(index)}
            onKeyPress={({ nativeEvent }) => {
              if (nativeEvent.key === 'Backspace' && !digit && index > 0) {
                refs.current[index - 1]?.focus();
              }
            }}
            placeholder="-"
            placeholderTextColor={modernBankingColors.textMuted}
            selectTextOnFocus
            style={[
              styles.otpDigit,
              isFilled && styles.otpDigitFilled,
              isFocused && [styles.otpDigitFocused, { borderColor: theme.primary }],
              error && styles.otpDigitError,
            ]}
            textAlign="center"
            value={digit}
          />
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// BƯỚC 1: PasswordResetRequestScreen (/forgot-password)
// Nhập số điện thoại + Xác thực mã OTP -> Chuyển sang Bước 2 Đổi mật khẩu
// ---------------------------------------------------------------------------
export function PasswordResetRequestScreen() {
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();

  const setResetVerification = usePasswordResetStore((state) => state.setResetVerification);

  const [digits, setDigits] = useState(() => TEST_OTP_CODE.split(''));
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isFocusedPhone, setIsFocusedPhone] = useState(false);
  const timerWidthAnim = useRef(new Animated.Value(1)).current;

  const schema = useMemo(() => passwordResetStep1Schema, []);
  const form = useForm<PasswordResetStep1Values, unknown, PasswordResetStep1SubmitValues>({
    defaultValues: {
      otpCode: TEST_OTP_CODE,
      phoneNumber: '0900000001',
    },
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  // Sync 6 digits with form.otpCode
  useEffect(() => {
    form.setValue('otpCode', digits.join(''), { shouldValidate: true });
  }, [digits, form]);

  // 1-minute countdown timer
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const interval = setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(interval);
  }, [secondsLeft]);

  // Animated progress bar fill
  useEffect(() => {
    Animated.timing(timerWidthAnim, {
      duration: 1000,
      toValue: Math.max(0, secondsLeft / RESEND_SECONDS),
      useNativeDriver: false,
    }).start();
  }, [secondsLeft, timerWidthAnim]);

  const timerWidthPercent = timerWidthAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  const phoneNumberValue = form.watch('phoneNumber');
  const isSubmitting = form.formState.isSubmitting;

  async function handleSendOtp() {
    if (isSendingOtp || isSubmitting) return;
    if (!phoneNumberValue || phoneNumberValue.length < 10) {
      form.setError('phoneNumber', { message: 'Vui lòng nhập số điện thoại hợp lệ trước khi gửi mã.' });
      return;
    }
    form.clearErrors('root');
    form.clearErrors('phoneNumber');
    setIsSendingOtp(true);
    try {
      await authService.requestPasswordReset(phoneNumberValue);
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      setSecondsLeft(RESEND_SECONDS);
      timerWidthAnim.setValue(1);
      toast.showSuccess({ message: 'Mã xác thực OTP mới đã được gửi.' });
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error, t) });
    } finally {
      setIsSendingOtp(false);
    }
  }

  async function submit(values: PasswordResetStep1SubmitValues) {
    form.clearErrors('root');
    try {
      // Lưu số điện thoại và mã OTP đã xác thực vào store
      setResetVerification(values.phoneNumber, values.otpCode);
      // Chuyển sang Bước 2 (Màn hình 2): Đặt lại mật khẩu mới
      router.push('/reset-password');
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error, t) });
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + 16,
              paddingBottom: Math.max(insets.bottom, 16) + 16,
            },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.formContainer}>
            <View style={[styles.formContent, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {/* Header: Bước 1/2 */}
              <View style={styles.header}>
                <View style={styles.topMetaRow}>
                  <View
                    style={[
                      styles.roleBadge,
                      { backgroundColor: modernBankingColors.warningBackground, borderColor: modernBankingColors.border },
                    ]}
                  >
                    <KeyRound color={modernBankingColors.warning} size={12} strokeWidth={2.4} />
                    <AppText style={[styles.roleBadgeText, { color: modernBankingColors.warning }]}>
                      {t('ui.auth.recoveryAccount')}
                    </AppText>
                  </View>
                  <AppText style={[styles.stepBadge, { color: theme.primaryDark }]}>
                    {t('ui.auth.stepOneOfTwo')}
                  </AppText>
                </View>

                <View style={styles.titleRow}>
                  <AppText style={styles.title}>{t('ui.auth.passwordResetTitle')}</AppText>
                </View>

                <View style={styles.progressBarBackground}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { backgroundColor: theme.primary, width: '50%' },
                    ]}
                  />
                </View>

                <AppText style={styles.subtitle}>
                  {t('ui.auth.recoveryDescription')}
                </AppText>
              </View>

              {/* Error Banner */}
              {form.formState.errors.root?.message ? (
                <View style={styles.errorBanner}>
                  <AppText style={styles.errorBannerText}>
                    {form.formState.errors.root.message}
                  </AppText>
                </View>
              ) : null}

              {/* Phone Number Field */}
              <View style={styles.fields}>
                <Controller
                  control={form.control}
                  name="phoneNumber"
                  render={({ field, fieldState }) => (
                    <View style={styles.fieldGroup}>
                      <View style={styles.labelRow}>
                        <AppText style={styles.label}>
                          {t('ui.auth.registeredPhone')} <AppText style={styles.asterisk}>*</AppText>
                        </AppText>
                        <Pressable
                          accessibilityRole="button"
                          disabled={secondsLeft > 0 || isSendingOtp || isSubmitting}
                          hitSlop={8}
                          onPress={handleSendOtp}
                          style={styles.inlineSendButton}
                        >
                          {isSendingOtp ? (
                            <ActivityIndicator color={theme.primary} size="small" />
                          ) : (
                            <View style={styles.inlineSendContent}>
                              <Send
                                color={secondsLeft > 0 ? modernBankingColors.textMuted : theme.primary}
                                size={12}
                                strokeWidth={2.4}
                              />
                              <AppText
                                style={[
                                  styles.inlineSendText,
                                  { color: secondsLeft > 0 ? modernBankingColors.textMuted : theme.primaryDark },
                                ]}
                              >
                                {secondsLeft > 0 ? t('ui.auth.sentCountdown', { seconds: secondsLeft }) : t('ui.auth.otpSend')}
                              </AppText>
                            </View>
                          )}
                        </Pressable>
                      </View>

                      <View
                        style={[
                          styles.inputWrapper,
                          isFocusedPhone && {
                            borderColor: theme.primary,
                            borderWidth: 1.5,
                          },
                          fieldState.error && styles.inputWrapperError,
                        ]}
                      >
                        <Phone
                          color={
                            isFocusedPhone
                              ? theme.primary
                              : fieldState.error
                                ? modernBankingColors.error
                                : modernBankingColors.textMuted
                          }
                          size={16}
                          strokeWidth={2}
                        />
                        <TextInput
                          editable={!isSubmitting}
                          keyboardType="phone-pad"
                          onBlur={() => {
                            field.onBlur();
                            setIsFocusedPhone(false);
                          }}
                          onChangeText={(text) => field.onChange(sanitizePhoneInput(text))}
                          onFocus={() => setIsFocusedPhone(true)}
                          placeholder="0900 000 000"
                          placeholderTextColor={modernBankingColors.textMuted}
                          returnKeyType="next"
                          style={styles.textInput}
                          value={formatPhoneInputDisplay(field.value || '')}
                        />
                      </View>
                      {fieldState.error?.message ? (
                        <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                      ) : null}
                    </View>
                  )}
                />
              </View>

              {/* Section: Mã xác thực OTP */}
              <View style={styles.otpSectionHeader}>
                <AppText style={styles.label}>
                  Mã xác thực OTP (6 chữ số) <AppText style={styles.asterisk}>*</AppText>
                </AppText>
              </View>

              {/* 6 OTP Input Boxes */}
              <OtpInputs
                digits={digits}
                disabled={isSubmitting}
                error={Boolean(form.formState.errors.otpCode)}
                focusedIndex={focusedIndex}
                onChange={setDigits}
                onFocusChange={setFocusedIndex}
              />

              {/* 1-Minute Countdown Progress Bar & Resend OTP */}
              {secondsLeft > 0 ? (
                <View
                  style={[
                    styles.timerCard,
                    secondsLeft <= 10 && styles.timerCardWarning,
                  ]}
                >
                  <View style={styles.timerHeader}>
                    <View style={styles.timerLabelRow}>
                      <View
                        style={[
                          styles.clockBadge,
                          secondsLeft <= 10 && styles.clockBadgeWarning,
                        ]}
                      >
                        <Clock
                          color={secondsLeft <= 10 ? modernBankingColors.error : modernBankingColors.warning}
                          size={12}
                          strokeWidth={2.4}
                        />
                      </View>
                      <AppText
                        style={[
                          styles.timerLabel,
                          secondsLeft <= 10 && { color: '#991B1B' },
                        ]}
                      >
                        Hiệu lực mã xác thực
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.timerBadge,
                        secondsLeft <= 10 && styles.timerBadgeWarning,
                      ]}
                    >
                      <AppText
                        style={[
                          styles.timerCountdown,
                          { color: secondsLeft <= 10 ? modernBankingColors.error : modernBankingColors.warning },
                        ]}
                      >
                        {formatCountdown(secondsLeft)}
                      </AppText>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.timerBarBackground,
                      secondsLeft <= 10 && styles.timerBarBackgroundWarning,
                    ]}
                  >
                    <Animated.View
                      style={[
                        styles.timerBarFill,
                        {
                          backgroundColor: secondsLeft <= 10 ? modernBankingColors.error : theme.primary,
                          width: timerWidthPercent,
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.resendCard}>
                  <View style={styles.resendLeft}>
                    <View style={styles.clockBadge}>
                      <RotateCcw color={modernBankingColors.warning} size={12} strokeWidth={2.4} />
                    </View>
              <AppText style={styles.resendPrompt}>{t('ui.auth.resendPrompt')}</AppText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSendingOtp || isSubmitting}
                    hitSlop={8}
                    onPress={handleSendOtp}
                    style={styles.resendLinkButton}
                  >
                    <AppText style={[styles.resendLinkText, { color: theme.primaryDark }]}>
                        {t('ui.auth.resendOtp')}
                    </AppText>
                  </Pressable>
                </View>
              )}

              {/* Primary Submit Button -> Nhảy sang Bước 2 (Màn hình 2) */}
              <AnimatedPressable
                accessibilityRole="button"
                disabled={!form.formState.isValid || isSubmitting}
                onPress={form.handleSubmit(submit)}
                scaleTo={0.98}
                style={styles.buttonWrapper}
              >
                <View
                  style={[
                    styles.primaryButton,
                    { backgroundColor: theme.primary },
                    (!form.formState.isValid || isSubmitting) && styles.buttonDisabled,
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color={modernBankingColors.white} size="small" />
                  ) : (
                    <AppText style={styles.primaryButtonText}>{t('ui.auth.continue')}</AppText>
                  )}
                </View>
              </AnimatedPressable>

              {/* Back to Login Link */}
              <View style={styles.loginRow}>
                  <AppText style={styles.loginPrompt}>{t('ui.auth.rememberedPassword')}</AppText>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.replace('/login')}
                  style={styles.linkButton}
                >
                  <AppText style={[styles.loginLink, { color: theme.primaryDark }]}>
                    {t('ui.auth.loginNow')}
                  </AppText>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// BƯỚC 2: PasswordResetConfirmScreen (/reset-password)
// Màn hình 2: Thiết lập mật khẩu mới & xác nhận mật khẩu mới
// ---------------------------------------------------------------------------
export function PasswordResetConfirmScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();

  const phoneNumber = usePasswordResetStore((state) => state.phoneNumber);
  const otpCode = usePasswordResetStore((state) => state.otpCode);
  const clear = usePasswordResetStore((state) => state.clear);

  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);

  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'password' | 'confirmPassword' | null>(null);
  const [success, setSuccess] = useState(false);
  const [successScale] = useState(() => new Animated.Value(0.8));

  const schema = useMemo(() => passwordResetStep2Schema, []);
  const form = useForm<PasswordResetStep2Values, unknown, PasswordResetStep2SubmitValues>({
    defaultValues: {
      confirmPassword: '',
      password: '',
    },
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  // Guard: Nếu chưa hoàn tất Bước 1 (nhập SĐT và OTP)
  if (!phoneNumber || !otpCode) {
    return (
      <View style={[styles.container, { backgroundColor: theme.surface }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View
          style={[
            styles.fallbackContent,
            {
              paddingTop: insets.top + 40,
              paddingBottom: Math.max(insets.bottom, 16) + 20,
            },
          ]}
        >
          <View style={[styles.fallbackIconCircle, { backgroundColor: modernBankingColors.errorBackground, borderColor: modernBankingColors.border }]}>
            <ShieldAlert color={modernBankingColors.error} size={38} strokeWidth={2} />
          </View>
          <AppText style={styles.fallbackTitle}>{t('ui.auth.otpNotVerifiedTitle')}</AppText>
          <AppText style={styles.fallbackDesc}>
            {t('ui.auth.otpNotVerifiedMessage')}
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/forgot-password')}
            style={[styles.primaryButton, { backgroundColor: theme.primary, marginTop: 20 }]}
          >
            <AppText style={styles.primaryButtonText}>{t('ui.auth.backToStepOne')}</AppText>
          </Pressable>
        </View>
      </View>
    );
  }

  const verifiedPhoneNumber = phoneNumber;
  const verifiedOtpCode = otpCode;

  async function submit(values: PasswordResetStep2SubmitValues) {
    form.clearErrors('root');
    try {
      await authService.resetPassword({
        otpCode: verifiedOtpCode,
        password: values.password,
        phoneNumber: verifiedPhoneNumber,
      });
      clear();
      setSuccess(true);
      Animated.spring(successScale, { friction: 6, toValue: 1, useNativeDriver: true }).start();
      setTimeout(() => router.replace('/login'), 1200);
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error, t) });
    }
  }

  const password = form.watch('password') || '';
  const confirmPassword = form.watch('confirmPassword') || '';
  const isSubmitting = form.formState.isSubmitting;

  const passwordRules = [
    {
      id: 'length',
      label: t('ui.auth.minPassword'),
      passed: password.length >= 12,
    },
    {
      id: 'uppercase',
      label: t('ui.auth.uppercasePassword'),
      passed: /[A-Z]/.test(password),
    },
    {
      id: 'lowercase',
      label: t('ui.auth.lowercasePassword'),
      passed: /[a-z]/.test(password),
    },
    {
      id: 'number',
      label: t('ui.auth.numberPassword'),
      passed: /[0-9]/.test(password),
    },
    {
      id: 'special',
      label: t('ui.auth.specialPassword'),
      passed: /[^A-Za-z0-9]/.test(password),
    },
    {
      id: 'match',
      label: t('ui.auth.matchingPassword'),
      passed: confirmPassword.length > 0 && password === confirmPassword,
    },
  ];

  const allRulesPassed = passwordRules.every((rule) => rule.passed);

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: insets.top + 16,
              paddingBottom: Math.max(insets.bottom, 16) + 16,
            },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {success ? (
            /* Success Feedback State */
            <View style={styles.successContainer}>
              <Animated.View
                style={[
                  styles.successIconCircle,
                  {
                    transform: [{ scale: successScale }],
                  },
                ]}
              >
                <CheckCircle2 color={modernBankingColors.success} size={48} strokeWidth={2.2} />
              </Animated.View>
              <AppText style={styles.successTitle}>{t('ui.auth.passwordResetSuccess')}</AppText>
              <AppText style={styles.successSubtitle}>
                {t('ui.auth.resetSuccessMessage')}
              </AppText>
              <ActivityIndicator color={theme.primary} size="small" style={{ marginTop: 20 }} />
            </View>
          ) : (
            <View style={styles.formContainer}>
              <View style={[styles.formContent, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {/* Header: Bước 2/2 */}
                <View style={styles.header}>
                  <View style={styles.topMetaRow}>
                    <View
                      style={[
                        styles.roleBadge,
                        { backgroundColor: modernBankingColors.warningBackground, borderColor: modernBankingColors.border },
                      ]}
                    >
                      <LockKeyhole color={modernBankingColors.warning} size={12} strokeWidth={2.4} />
                      <AppText style={[styles.roleBadgeText, { color: modernBankingColors.warning }]}>
                        {t('ui.auth.newPasswordSetup')}
                      </AppText>
                    </View>
                    <AppText style={[styles.stepBadge, { color: theme.primaryDark }]}>
                      {t('ui.auth.stepTwoOfTwo')}
                    </AppText>
                  </View>

                  <View style={styles.titleRow}>
                    <AppText style={styles.title}>{t('ui.auth.passwordResetTitle')}</AppText>
                  </View>

                  <View style={styles.progressBarBackground}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { backgroundColor: theme.primary, width: '100%' },
                      ]}
                    />
                  </View>

                  <AppText style={styles.subtitle}>
                    {t('ui.auth.otpApprovedPassword')}{' '}
                    <Text style={[styles.phoneHighlight, { color: theme.primaryDark }]}>
                      {maskPhoneNumber(verifiedPhoneNumber)}
                    </Text>
                  </AppText>
                </View>

                {/* Error Banner */}
                {form.formState.errors.root?.message ? (
                  <View style={styles.errorBanner}>
                    <AppText style={styles.errorBannerText}>
                      {form.formState.errors.root.message}
                    </AppText>
                  </View>
                ) : null}

                {/* Password Fields */}
                <View style={styles.fields}>
                  <Controller
                    control={form.control}
                    name="password"
                    render={({ field, fieldState }) => (
                      <View style={styles.fieldGroup}>
                        <AppText style={styles.label}>
                          {t('ui.auth.newPassword')} <AppText style={styles.asterisk}>*</AppText>
                        </AppText>
                        <View
                          style={[
                            styles.inputWrapper,
                            focusedField === 'password' && {
                              borderColor: theme.primary,
                              borderWidth: 1.5,
                            },
                            fieldState.error && styles.inputWrapperError,
                          ]}
                        >
                          <LockKeyhole
                            color={
                              focusedField === 'password'
                                ? theme.primary
                                : fieldState.error
                                  ? modernBankingColors.error
                                  : modernBankingColors.textMuted
                            }
                            size={16}
                            strokeWidth={2}
                          />
                          <TextInput
                            ref={passwordRef}
                            autoCapitalize="none"
                            autoFocus
                            editable={!isSubmitting}
                            onBlur={() => {
                              field.onBlur();
                              setFocusedField(null);
                            }}
                            onChangeText={field.onChange}
                            onFocus={() => setFocusedField('password')}
                            onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                            placeholder={t('ui.auth.newPasswordPlaceholder')}
                            placeholderTextColor={modernBankingColors.textMuted}
                            returnKeyType="next"
                            secureTextEntry={!passwordVisible}
                            style={styles.textInput}
                            value={field.value}
                          />
                          <Pressable
                            accessibilityLabel={passwordVisible ? t('ui.auth.hidePassword') : t('ui.auth.showPassword')}
                            accessibilityRole="button"
                            onPress={() => setPasswordVisible(!passwordVisible)}
                            style={styles.eyeButton}
                          >
                            {passwordVisible ? (
                              <EyeOff color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                            ) : (
                              <Eye color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                            )}
                          </Pressable>
                        </View>
                        {fieldState.error?.message ? (
                          <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                        ) : null}
                      </View>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="confirmPassword"
                    render={({ field, fieldState }) => (
                      <View style={styles.fieldGroup}>
                        <AppText style={styles.label}>
                          {t('ui.auth.confirmNewPassword')} <AppText style={styles.asterisk}>*</AppText>
                        </AppText>
                        <View
                          style={[
                            styles.inputWrapper,
                            focusedField === 'confirmPassword' && {
                              borderColor: theme.primary,
                              borderWidth: 1.5,
                            },
                            fieldState.error && styles.inputWrapperError,
                          ]}
                        >
                          <ShieldCheck
                            color={
                              focusedField === 'confirmPassword'
                                ? theme.primary
                                : fieldState.error
                                  ? modernBankingColors.error
                                  : modernBankingColors.textMuted
                            }
                            size={16}
                            strokeWidth={2}
                          />
                          <TextInput
                            ref={confirmPasswordRef}
                            autoCapitalize="none"
                            editable={!isSubmitting}
                            onBlur={() => {
                              field.onBlur();
                              setFocusedField(null);
                            }}
                            onChangeText={field.onChange}
                            onFocus={() => setFocusedField('confirmPassword')}
                            onSubmitEditing={form.handleSubmit(submit)}
                            placeholder={t('ui.auth.confirmPasswordPlaceholder')}
                            placeholderTextColor={modernBankingColors.textMuted}
                            returnKeyType="done"
                            secureTextEntry={!confirmPasswordVisible}
                            style={styles.textInput}
                            value={field.value}
                          />
                          <Pressable
                            accessibilityLabel={confirmPasswordVisible ? t('ui.auth.hidePassword') : t('ui.auth.showPassword')}
                            accessibilityRole="button"
                            onPress={() => setConfirmPasswordVisible(!confirmPasswordVisible)}
                            style={styles.eyeButton}
                          >
                            {confirmPasswordVisible ? (
                              <EyeOff color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                            ) : (
                              <Eye color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                            )}
                          </Pressable>
                        </View>
                        {fieldState.error?.message ? (
                          <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                        ) : null}
                      </View>
                    )}
                  />
                </View>

                {/* 6 Password Requirements Box (Auto-hides when allRulesPassed) */}
                {!allRulesPassed && (
                  <View style={styles.requirementsBox}>
                    {passwordRules.map((rule) => (
                      <View key={rule.id} style={styles.requirementRow}>
                        <View
                          style={[
                            styles.requirementDot,
                            { backgroundColor: rule.passed ? modernBankingColors.success : modernBankingColors.error },
                          ]}
                        >
                          {rule.passed ? (
                            <Check color={modernBankingColors.white} size={9} strokeWidth={3} />
                          ) : (
                            <X color={modernBankingColors.white} size={9} strokeWidth={3} />
                          )}
                        </View>
                        <AppText
                          style={[
                            styles.requirementText,
                            { color: rule.passed ? modernBankingColors.success : modernBankingColors.error },
                          ]}
                        >
                          {rule.label}
                        </AppText>
                      </View>
                    ))}
                  </View>
                )}

                {/* Primary Button */}
                <AnimatedPressable
                  accessibilityRole="button"
                  disabled={!form.formState.isValid || isSubmitting}
                  onPress={form.handleSubmit(submit)}
                  scaleTo={0.98}
                  style={styles.buttonWrapper}
                >
                  <View
                    style={[
                      styles.primaryButton,
                      { backgroundColor: theme.primary },
                      (!form.formState.isValid || isSubmitting) && styles.buttonDisabled,
                    ]}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator color={modernBankingColors.white} size="small" />
                    ) : (
                      <AppText style={styles.primaryButtonText}>{t('ui.auth.confirmPasswordChange')}</AppText>
                    )}
                  </View>
                </AnimatedPressable>

                {/* Back to Step 1 Link */}
                <View style={styles.loginRow}>
                  <AppText style={styles.loginPrompt}>{t('ui.auth.changePhone')}</AppText>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.replace('/forgot-password')}
                    style={styles.linkButton}
                  >
                    <AppText style={[styles.loginLink, { color: theme.primaryDark }]}>
                      {t('ui.auth.backToStepOne')}
                    </AppText>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles - Shared Modern Design Tokens
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  asterisk: {
    color: modernBankingColors.error,
    fontSize: 14,
  },
  buttonDisabled: {
    backgroundColor: modernBankingColors.disabled,
  },
  buttonWrapper: {
    marginTop: 8,
    width: '100%',
  },
  container: {
    flex: 1,
  },
  contentWrapper: {
    flex: 1,
    paddingHorizontal: 12,
  },
  errorBanner: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '100%',
  },
  errorBannerText: {
    color: modernBankingColors.error,
    fontSize: 14,
    lineHeight: 19,
  },
  eyeButton: {
    alignItems: 'center',
    height: 38,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  fallbackContent: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  fallbackDesc: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  fallbackIconCircle: {
    alignItems: 'center',
    borderRadius: 36,
    borderWidth: 1.5,
    height: 72,
    justifyContent: 'center',
    marginBottom: 16,
    width: 72,
  },
  fallbackTitle: {
    color: modernBankingColors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  fieldError: {
    color: modernBankingColors.error,
    fontSize: 13,
    marginTop: 0,
  },
  fieldGroup: {
    gap: 3,
  },
  fields: {
    gap: 8,
    width: '100%',
  },
  flex: {
    flex: 1,
  },
  formContainer: {
    width: '100%',
  },
  formContent: {
    alignItems: 'center',
    width: '100%',
  },
  header: {
    marginBottom: 8,
    width: '100%',
  },
  inlineSendButton: {
    justifyContent: 'center',
  },
  inlineSendContent: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  inlineSendText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inputWrapper: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    height: 44,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: modernBankingColors.error,
    borderWidth: 1.5,
  },
  label: {
    color: modernBankingColors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  labelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  linkButton: {
    justifyContent: 'center',
  },
  loginLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  loginPrompt: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 28,
  },
  otpDigit: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: 10,
    borderWidth: 1.5,
    color: modernBankingColors.textPrimary,
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    height: 52,
    justifyContent: 'center',
    marginHorizontal: 3,
    maxWidth: 48,
    padding: 0,
  },
  otpDigitError: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: modernBankingColors.error,
  },
  otpDigitFilled: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderColor: modernBankingColors.border,
  },
  otpDigitFocused: {
    backgroundColor: modernBankingColors.surface,
    borderWidth: 2,
    ...(Platform.OS === 'ios'
      ? {
        shadowColor: modernBankingColors.warning,
        shadowOffset: { height: 2, width: 0 },
        shadowOpacity: 0.15,
        shadowRadius: 4,
      }
      : {
        elevation: 2,
      }),
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 10,
    width: '100%',
  },
  otpSectionHeader: {
    marginBottom: 5,
    marginTop: 8,
    width: '100%',
  },
  phoneHighlight: {
    fontWeight: '700',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 9,
    flexDirection: 'row',
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  primaryButtonText: {
    color: modernBankingColors.white,
    fontSize: 14.5,
    fontWeight: '700',
  },
  progressBarBackground: {
    backgroundColor: modernBankingColors.disabled,
    borderRadius: 999,
    height: 4,
    marginBottom: 8,
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    borderRadius: 999,
    height: '100%',
  },
  requirementDot: {
    alignItems: 'center',
    borderRadius: 6,
    height: 12,
    justifyContent: 'center',
    width: 12,
  },
  requirementRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  requirementText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  requirementsBox: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    width: '100%',
  },

  roleBadge: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  roleBadgeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 12,
  },
  stepBadge: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  subtitle: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
  },
  successContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 40,
  },
  successIconCircle: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.successBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 40,
    borderWidth: 2,
    height: 80,
    justifyContent: 'center',
    marginBottom: 16,
    width: 80,
  },
  successSubtitle: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  successTitle: {
    color: modernBankingColors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },

  textInput: {
    color: modernBankingColors.textPrimary,
    flex: 1,
    fontSize: 14,
    height: '100%',
    marginLeft: 8,
    padding: 0,
  },
  timerBarBackground: {
    backgroundColor: '#FDE68A',
    borderRadius: 999,
    height: 5,
    marginTop: 8,
    overflow: 'hidden',
    width: '100%',
  },
  timerBarBackgroundWarning: {
    backgroundColor: '#FECACA',
  },
  timerBarFill: {
    borderRadius: 999,
    height: '100%',
  },
  timerCard: {
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
        shadowColor: modernBankingColors.warning,
        shadowOffset: { height: 1, width: 0 },
        shadowOpacity: 0.06,
        shadowRadius: 3,
      }
      : {
        elevation: 1,
      }),
  },
  timerCardWarning: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: modernBankingColors.border,
    ...(Platform.OS === 'ios'
      ? {
        shadowColor: modernBankingColors.error,
      }
      : {}),
  },
  timerCountdown: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  timerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timerLabel: {
    color: '#92400E',
    fontSize: 14,
    fontWeight: '600',
  },
  timerLabelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  clockBadge: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 12,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  clockBadgeWarning: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: '#FCA5A5',
  },
  timerBadge: {
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  timerBadgeWarning: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: '#FCA5A5',
  },
  resendCard: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
        shadowColor: modernBankingColors.warning,
        shadowOffset: { height: 1, width: 0 },
        shadowOpacity: 0.06,
        shadowRadius: 3,
      }
      : {
        elevation: 1,
      }),
  },
  resendLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  resendPrompt: {
    color: '#92400E',
    fontSize: 14,
    fontWeight: '500',
  },
  resendLinkButton: {
    backgroundColor: modernBankingColors.warningBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  resendLinkText: {
    fontSize: 14,
    fontWeight: '700',
  },
  title: {
    color: modernBankingColors.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  topMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
});
