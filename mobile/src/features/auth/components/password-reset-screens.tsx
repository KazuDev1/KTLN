import { modernBankingColors } from '@/theme/tokens';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Phone,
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
import { useResponsive } from '@/hooks/use-responsive';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import {
formatPhoneInputDisplay,
maskPhoneNumber,
normalizePhoneNumber,
sanitizePhoneInput,
} from '@/features/auth/utils/normalize-phone-number';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import type { TranslationKey } from '@/i18n/types';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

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
            placeholderTextColor={theme.placeholder}
            selectTextOnFocus
            style={[
              styles.otpDigit,
              {
                backgroundColor: isFilled ? theme.surface : theme.input,
                borderColor: error
                  ? modernBankingColors.error
                  : isFocused
                    ? theme.focusRing
                    : theme.border,
                color: theme.foreground,
              },
              isFocused && styles.otpDigitFocused,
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
  const { formMaxWidth } = useResponsive();
  const { locale, t } = useI18n();

  const setResetVerification = usePasswordResetStore((state) => state.setResetVerification);

  const [digits, setDigits] = useState(() => Array.from({ length: OTP_LENGTH }, () => ''));
  const [resetRequest, setResetRequest] = useState<{ phoneNumber: string; id: string } | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isFocusedPhone, setIsFocusedPhone] = useState(false);

  const schema = useMemo(() => passwordResetStep1Schema, []);
  const form = useForm<PasswordResetStep1Values, unknown, PasswordResetStep1SubmitValues>({
    defaultValues: {
      otpCode: '',
      phoneNumber: '',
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

  const phoneNumberValue = form.watch('phoneNumber');
  const isSubmitting = form.formState.isSubmitting;
  const requestedForCurrentPhone = resetRequest?.phoneNumber === normalizePhoneNumber(phoneNumberValue);
  const isStep1Submittable = form.formState.isValid && requestedForCurrentPhone && !isSubmitting && !isSendingOtp;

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
      setResetRequest(null);
      const { resetRequestId } = await authService.requestPasswordReset(phoneNumberValue);
      setResetRequest({ phoneNumber: normalizePhoneNumber(phoneNumberValue), id: resetRequestId });
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      setSecondsLeft(RESEND_SECONDS);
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
      if (!resetRequest?.id || resetRequest.phoneNumber !== values.phoneNumber) return;
      setResetVerification(values.phoneNumber, values.otpCode, resetRequest.id);
      // Chuyển sang Bước 2 (Màn hình 2): Đặt lại mật khẩu mới
      router.push('/reset-password');
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error, t) });
    }
  }

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/login');
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={getSafeKeyboardBehavior(Platform.OS)}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 12) + 8,
              paddingBottom: Math.max(insets.bottom, 16) + 16,
            },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.formContainer, { maxWidth: formMaxWidth }]}>
            <View style={styles.formContent}>
              {/* Header: Bước 1/2 */}
              <View style={styles.header}>
                <View style={styles.titleRow}>
                  <Pressable
                    accessibilityLabel="Quay lại"
                    accessibilityRole="button"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={handleBack}
                    style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
                  >
                    <ArrowLeft color={theme.foreground} size={22} strokeWidth={2} />
                  </Pressable>
                  <AppText style={[styles.screenTitle, { color: theme.foreground }]}>
                    {t('ui.auth.passwordResetTitle')}
                  </AppText>
                  <AppText style={[styles.stepBadge, { color: theme.primary }]}>
                    {t('ui.auth.stepOneOfTwo')}
                  </AppText>
                </View>

                <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
                  {locale === 'en'
                    ? 'Enter your registered phone number to receive an OTP code'
                    : 'Nhập số điện thoại đã đăng ký để nhận mã xác thực OTP'}
                </AppText>


                <View style={[styles.progressBarBackground, { backgroundColor: theme.border }]}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { backgroundColor: theme.primary, width: '50%' },
                    ]}
                  />
                </View>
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
                      <AppText style={[styles.label, { color: theme.foreground }]}>
                        {t('ui.auth.registeredPhone')} <AppText style={styles.asterisk}>*</AppText>
                      </AppText>

                      <View
                        style={[
                          styles.inputWrapper,
                          {
                            backgroundColor: theme.input,
                            borderColor: isFocusedPhone ? theme.focusRing : theme.border,
                            borderWidth: isFocusedPhone ? 1.5 : 1,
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
                                : theme.mutedForeground
                          }
                          size={18}
                          strokeWidth={1.8}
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
                          placeholderTextColor={theme.placeholder}
                          returnKeyType="next"
                          style={[styles.textInput, { color: theme.foreground }]}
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
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  Mã xác thực OTP (6 chữ số) <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                {secondsLeft > 0 ? (
                  <AppText
                    style={[
                      styles.otpCountdownText,
                      { color: secondsLeft <= 10 ? modernBankingColors.error : theme.mutedForeground },
                    ]}
                  >
                    {t('ui.auth.sentCountdown', { seconds: secondsLeft })}
                  </AppText>
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    disabled={isSendingOtp || isSubmitting}
                    hitSlop={8}
                    onPress={handleSendOtp}
                  >
                    {isSendingOtp ? (
                      <ActivityIndicator color={theme.primary} size="small" />
                    ) : (
                      <AppText style={[styles.otpResendLink, { color: theme.primary }]}>
                        {t('ui.auth.resendOtp')}
                      </AppText>
                    )}
                  </Pressable>
                )}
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

              {/* Primary Submit Button -> Nhảy sang Bước 2 (Màn hình 2) */}
              <AnimatedPressable
                accessibilityRole="button"
                disabled={!isStep1Submittable}
                onPress={form.handleSubmit(submit)}
                scaleTo={0.98}
                style={styles.buttonWrapper}
              >
                <View
                  style={[
                    styles.primaryButton,
                    { backgroundColor: isStep1Submittable ? theme.primaryButton : theme.disabled },
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color={theme.primaryForeground} size="small" />
                  ) : (
                    <AppText
                      style={[
                        styles.primaryButtonText,
                        { color: isStep1Submittable ? theme.primaryForeground : theme.disabledForeground },
                      ]}
                    >
                      {t('ui.auth.continue')}
                    </AppText>
                  )}
                </View>
              </AnimatedPressable>

              {/* Back to Login Link */}
              <View style={styles.loginRow}>
                <AppText style={[styles.loginPrompt, { color: theme.mutedForeground }]}>
                  {t('ui.auth.rememberedPassword')}
                </AppText>
                <Pressable
                  accessibilityRole="link"
                  hitSlop={8}
                  onPress={() => router.replace('/login')}
                  style={styles.linkButton}
                >
                  <AppText style={[styles.loginLink, { color: theme.primary }]}>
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
  const { formMaxWidth } = useResponsive();
  const { t } = useI18n();

  const phoneNumber = usePasswordResetStore((state) => state.phoneNumber);
  const otpCode = usePasswordResetStore((state) => state.otpCode);
  const resetRequestId = usePasswordResetStore((state) => state.resetRequestId);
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
  if (!success && (!phoneNumber || !otpCode || !resetRequestId)) {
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

  async function submit(values: PasswordResetStep2SubmitValues) {
    if (!phoneNumber || !otpCode || !resetRequestId) return;
    form.clearErrors('root');
    try {
      await authService.resetPassword({
        otpCode,
        password: values.password,
        phoneNumber,
        resetRequestId,
      });
      setSuccess(true);
      clear();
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
  const isStep2Submittable = form.formState.isValid && !isSubmitting;

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={getSafeKeyboardBehavior(Platform.OS)}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingTop: Math.max(insets.top, 12) + 8,
              paddingBottom: Math.max(insets.bottom, 16) + 16,
            },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          overScrollMode="never"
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
              <AppText style={[styles.successTitle, { color: theme.foreground }]}>
                {t('ui.auth.passwordResetSuccess')}
              </AppText>
              <AppText style={[styles.successSubtitle, { color: theme.mutedForeground }]}>
                {t('ui.auth.resetSuccessMessage')}
              </AppText>
              <ActivityIndicator color={theme.primary} size="small" style={{ marginTop: 20 }} />
            </View>
          ) : (
            <View style={[styles.formContainer, { maxWidth: formMaxWidth }]}>
              <View style={styles.formContent}>
                {/* Header: Bước 2/2 */}
                <View style={styles.header}>
                  <View style={styles.titleRow}>
                    <Pressable
                      accessibilityLabel="Quay lại"
                      accessibilityRole="button"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => (router.canGoBack() ? router.back() : router.replace('/forgot-password'))}
                      style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
                    >
                      <ArrowLeft color={theme.foreground} size={22} strokeWidth={2} />
                    </Pressable>
                    <AppText style={[styles.screenTitle, { color: theme.foreground }]}>
                      {t('ui.auth.passwordResetTitle')}
                    </AppText>
                    <AppText style={[styles.stepBadge, { color: theme.primary }]}>
                      {t('ui.auth.stepTwoOfTwo')}
                    </AppText>
                  </View>

                  <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
                    {t('ui.auth.otpApprovedPassword')}{' '}
                    <AppText style={[styles.phoneHighlight, { color: theme.primary }]}>
                      {maskPhoneNumber(phoneNumber ?? '')}
                    </AppText>
                  </AppText>

                  <View style={[styles.progressBarBackground, { backgroundColor: theme.border }]}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { backgroundColor: theme.primary, width: '100%' },
                      ]}
                    />
                  </View>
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
                        <AppText style={[styles.label, { color: theme.foreground }]}>
                          {t('ui.auth.newPassword')} <AppText style={styles.asterisk}>*</AppText>
                        </AppText>
                        <View
                          style={[
                            styles.inputWrapper,
                            {
                              backgroundColor: theme.input,
                              borderColor: focusedField === 'password' ? theme.focusRing : theme.border,
                              borderWidth: focusedField === 'password' ? 1.5 : 1,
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
                                  : theme.mutedForeground
                            }
                            size={18}
                            strokeWidth={1.8}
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
                            placeholderTextColor={theme.placeholder}
                            returnKeyType="next"
                            secureTextEntry={!passwordVisible}
                            style={[styles.textInput, { color: theme.foreground }]}
                            value={field.value}
                          />
                          <Pressable
                            accessibilityLabel={passwordVisible ? t('ui.auth.hidePassword') : t('ui.auth.showPassword')}
                            accessibilityRole="button"
                            onPress={() => setPasswordVisible(!passwordVisible)}
                            style={styles.eyeButton}
                          >
                            {passwordVisible ? (
                              <EyeOff color={theme.mutedForeground} size={18} strokeWidth={1.8} />
                            ) : (
                              <Eye color={theme.mutedForeground} size={18} strokeWidth={1.8} />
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
                        <AppText style={[styles.label, { color: theme.foreground }]}>
                          {t('ui.auth.confirmNewPassword')} <AppText style={styles.asterisk}>*</AppText>
                        </AppText>
                        <View
                          style={[
                            styles.inputWrapper,
                            {
                              backgroundColor: theme.input,
                              borderColor: focusedField === 'confirmPassword' ? theme.focusRing : theme.border,
                              borderWidth: focusedField === 'confirmPassword' ? 1.5 : 1,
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
                                  : theme.mutedForeground
                            }
                            size={18}
                            strokeWidth={1.8}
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
                            placeholderTextColor={theme.placeholder}
                            returnKeyType="done"
                            secureTextEntry={!confirmPasswordVisible}
                            style={[styles.textInput, { color: theme.foreground }]}
                            value={field.value}
                          />
                          <Pressable
                            accessibilityLabel={confirmPasswordVisible ? t('ui.auth.hidePassword') : t('ui.auth.showPassword')}
                            accessibilityRole="button"
                            onPress={() => setConfirmPasswordVisible(!confirmPasswordVisible)}
                            style={styles.eyeButton}
                          >
                            {confirmPasswordVisible ? (
                              <EyeOff color={theme.mutedForeground} size={18} strokeWidth={1.8} />
                            ) : (
                              <Eye color={theme.mutedForeground} size={18} strokeWidth={1.8} />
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
                  <View style={[styles.requirementsBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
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
                  disabled={!isStep2Submittable}
                  onPress={form.handleSubmit(submit)}
                  scaleTo={0.98}
                  style={styles.buttonWrapper}
                >
                  <View
                    style={[
                      styles.primaryButton,
                      { backgroundColor: isStep2Submittable ? theme.primaryButton : theme.disabled },
                    ]}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator color={theme.primaryForeground} size="small" />
                    ) : (
                      <AppText
                        style={[
                          styles.primaryButtonText,
                          { color: isStep2Submittable ? theme.primaryForeground : theme.disabledForeground },
                        ]}
                      >
                        {t('ui.auth.confirmPasswordChange')}
                      </AppText>
                    )}
                  </View>
                </AnimatedPressable>

                {/* Back to Step 1 Link */}
                <View style={styles.loginRow}>
                  <AppText style={[styles.loginPrompt, { color: theme.mutedForeground }]}>
                    {t('ui.auth.changePhone')}
                  </AppText>
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={8}
                    onPress={() => router.replace('/forgot-password')}
                    style={styles.linkButton}
                  >
                    <AppText style={[styles.loginLink, { color: theme.primary }]}>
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
  backButton: {
    alignItems: 'center',
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    marginLeft: -6,
    width: 34,
  },
  screenTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
  },
  backIconButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  buttonWrapper: {
    marginTop: 12,
    width: '100%',
  },
  container: {
    flex: 1,
  },
  errorBanner: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: '#FCA5A5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: '100%',
  },
  errorBannerText: {
    color: modernBankingColors.error,
    fontSize: 13.5,
    lineHeight: 19,
  },
  eyeButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginRight: -4,
    width: 40,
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
    fontSize: 12.5,
    marginTop: 2,
  },
  fieldGroup: {
    gap: 5,
  },
  fields: {
    gap: 12,
    width: '100%',
  },
  flex: {
    flex: 1,
  },
  formContainer: {
    alignSelf: 'center',
    maxWidth: 460,
    width: '100%',
  },
  formContent: {
    width: '100%',
  },
  header: {
    marginBottom: 20,
    width: '100%',
  },
  inputWrapper: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: modernBankingColors.error,
    borderWidth: 1.5,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  linkButton: {
    justifyContent: 'center',
  },
  loginLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  loginPrompt: {
    fontSize: 14,
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 28,
  },
  otpCountdownText: {
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
    fontWeight: '500',
  },
  otpDigit: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    height: 48,
    justifyContent: 'center',
    maxWidth: 48,
    padding: 0,
  },
  otpDigitError: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: modernBankingColors.error,
  },
  otpDigitFocused: {
    borderWidth: 2,
  },
  otpResendLink: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  otpRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 14,
    width: '100%',
  },
  otpSectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 14,
    width: '100%',
  },
  phoneHighlight: {
    fontWeight: '700',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
  },
  primaryButtonText: {
    flexShrink: 1,
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'center',
  },
  progressBarBackground: {
    borderRadius: 999,
    height: 3,
    marginTop: 12,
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
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: '100%',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
  },
  stepBadge: {
    flexShrink: 0,
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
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
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    marginLeft: 10,
    minHeight: 46,
    padding: 0,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  topMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
});
