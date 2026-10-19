import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CheckCircle2, Clock, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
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

import { AppText } from '@/components/ui/app-text';
import { useToast } from '@/components/ui/toast';
import { authService } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useRegistrationStore } from '@/features/auth/stores/registration.store';
import { formatPhoneInputDisplay } from '@/features/auth/utils/normalize-phone-number';
import { getOtpErrorMessage } from '@/features/auth/utils/otp-error-message';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;
const TEST_REGISTRATION_OTP = '123456';

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatCountdown(seconds: number) {
  return `00:${Math.max(seconds, 0).toString().padStart(2, '0')}`;
}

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
            key={`firebase-otp-${index}`}
            accessibilityLabel={`Chữ số thứ ${index + 1}`}
            autoComplete="sms-otp"
            autoFocus={index === 0}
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
            placeholderTextColor="#94A3B8"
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

export function FirebaseOtpScreen() {
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();

  const { flow, phone } = useLocalSearchParams<{ flow?: string; phone?: string }>();
  const registrationPhone = useRegistrationStore((state) => state.phoneNumber);
  const registrationDraft = useRegistrationStore((state) => state.registrationDraft);
  const pendingConfirmation = useRegistrationStore((state) => state.pendingConfirmation);
  const clearRegistration = useRegistrationStore((state) => state.clear);
  const setPendingConfirmation = useRegistrationStore((state) => state.setPendingConfirmation);
  const markOtpSent = useRegistrationStore((state) => state.markOtpSent);
  const setOtpError = useRegistrationStore((state) => state.setOtpError);
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);

  const [digits, setDigits] = useState(() =>
    readParam(flow) === 'registration'
      ? TEST_REGISTRATION_OTP.split('')
      : Array.from({ length: OTP_LENGTH }, () => ''),
  );
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [error, setError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successScale] = useState(() => new Animated.Value(0.8));
  const [timerWidthAnim] = useState(() => new Animated.Value(1));

  const purpose = readParam(flow) === 'registration' ? 'registration' : 'login';
  const phoneNumber = purpose === 'registration' ? registrationPhone : readParam(phone);
  const code = digits.join('');

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const interval = setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(interval);
  }, [secondsLeft]);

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

  const activeConfirmation = pendingConfirmation;
  if (!phoneNumber || (purpose === 'registration' && !registrationDraft) || (purpose === 'login' && !activeConfirmation)) {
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
          <View style={[styles.fallbackIconCircle, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}>
            <ShieldAlert color="#EF4444" size={38} strokeWidth={2} />
          </View>
          <AppText style={styles.fallbackTitle}>{t('ui.auth.otpExpired')}</AppText>
          <AppText style={styles.fallbackDesc}>
            {t('ui.auth.sessionExpiredMessage')}
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace(purpose === 'registration' ? '/login' : '/login')}
            style={[styles.primaryButton, { backgroundColor: theme.primary, marginTop: 20 }]}
          >
            <AppText style={styles.primaryButtonText}>{t('ui.auth.back')}</AppText>
          </Pressable>
        </View>
      </View>
    );
  }

  const verifiedPhoneNumber = phoneNumber;

  async function resend() {
    if (secondsLeft > 0 || isSubmitting) return;
    setError(undefined);
    setIsSubmitting(true);
    try {
      if (purpose === 'registration') {
        await authService.sendRegistrationOtp(verifiedPhoneNumber);
      } else {
        const confirmation = await authService.resendPhoneVerification(verifiedPhoneNumber);
        setPendingConfirmation(confirmation);
      }
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      setSecondsLeft(RESEND_SECONDS);
      timerWidthAnim.setValue(1);
      markOtpSent(RESEND_SECONDS);
      toast.showSuccess({ message: t('ui.auth.newOtpSent') });
    } catch (requestError) {
      const message = getOtpErrorMessage(requestError);
      setOtpError(message);
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function verify() {
    if (code.length !== OTP_LENGTH || isSubmitting) return;
    if (purpose === 'login' && !activeConfirmation) return;
    setError(undefined);
    setIsSubmitting(true);

    try {
      if (purpose === 'registration') {
        await authService.confirmRegistrationOtp(code);
        if (!registrationDraft) return;
        await authService.completeRegistration({
          ...registrationDraft,
          otpCode: code,
        });
        clearRegistration();
        setSuccess(true);
        Animated.spring(successScale, { friction: 6, toValue: 1, useNativeDriver: true }).start();
        setTimeout(() => router.replace('/register-success'), 420);
        return;
      }

      if (!activeConfirmation) return;
      const { idToken } = await authService.confirmPhoneVerification(activeConfirmation, code);
      const result = await authService.completeFirebaseAuthentication(idToken);
      setSuccess(true);
      Animated.spring(successScale, { friction: 6, toValue: 1, useNativeDriver: true }).start();

      if (result.registrationRequired) {
        setError(t('ui.auth.phoneNotRegistered'));
        setSuccess(false);
        return;
      }

      setPendingConfirmation(null);
      setAuthenticatedSession(result.session);
      setTimeout(() => router.replace('/home'), 420);
    } catch (verificationError) {
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      const message = getOtpErrorMessage(verificationError);
      setOtpError(message);
      setError(message);
    } finally {
      setIsSubmitting(false);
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
                <CheckCircle2 color="#059669" size={48} strokeWidth={2.2} />
              </Animated.View>
              <AppText style={styles.successTitle}>{t('ui.auth.otpSuccess')}</AppText>
              <AppText style={styles.successSubtitle}>
                {purpose === 'registration'
                  ? t('ui.auth.registrationCompleting')
                  : t('ui.auth.loginCompleting')}
              </AppText>
              <ActivityIndicator color={theme.primary} size="small" style={{ marginTop: 20 }} />
            </View>
          ) : (
            /* Standard OTP Input Form - Matching Registration Screen */
            <View style={styles.formContainer}>
              <View style={styles.formContent}>
                {/* Header with Step 2/2 Badge and 100% Progress Bar */}
                <View style={styles.header}>
                  <View style={styles.topMetaRow}>
                    <View style={[styles.roleBadge, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
                      <ShieldCheck color="#B45309" size={12} strokeWidth={2.4} />
                      <AppText style={[styles.roleBadgeText, { color: '#B45309' }]}>
                        {t('ui.auth.phoneVerification')}
                      </AppText>
                    </View>
                    <AppText style={[styles.stepBadge, { color: theme.primaryDark }]}>
                      {t('ui.auth.stepTwoOfTwo')}
                    </AppText>
                  </View>

                  <View style={styles.titleRow}>
                    <AppText style={styles.title}>{t('ui.auth.otpTitle')}</AppText>
                  </View>

                  <View style={styles.progressBarBackground}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {
                          backgroundColor: theme.primary,
                          width: '100%',
                        },
                      ]}
                    />
                  </View>

                  <AppText style={styles.subtitle}>
                    {t('ui.auth.otpSentSms')}{' '}
                    <Text style={[styles.phoneHighlight, { color: theme.primaryDark }]}>
                      {formatPhoneInputDisplay(verifiedPhoneNumber)}
                    </Text>
                  </AppText>
                </View>

                {/* Error Banner */}
                {error ? (
                  <View style={styles.errorBanner}>
                    <AppText style={styles.errorBannerText}>{error}</AppText>
                  </View>
                ) : null}

                {/* 6 OTP Input Boxes */}
                <OtpInputs
                  digits={digits}
                  disabled={isSubmitting}
                  error={Boolean(error)}
                  focusedIndex={focusedIndex}
                  onChange={setDigits}
                  onFocusChange={setFocusedIndex}
                />

                {/* Timer Bar & Resend OTP */}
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
                            color={secondsLeft <= 10 ? '#DC2626' : '#B45309'}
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
                          {t('ui.auth.otpValidity')}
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
                            { color: secondsLeft <= 10 ? '#DC2626' : '#B45309' },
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
                            backgroundColor: secondsLeft <= 10 ? '#EF4444' : theme.primary,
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
                        <RotateCcw color="#B45309" size={12} strokeWidth={2.4} />
                      </View>
                      <AppText style={styles.resendPrompt}>{t('ui.auth.resendPrompt')}</AppText>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isSubmitting}
                      hitSlop={8}
                      onPress={resend}
                      style={styles.resendLinkButton}
                    >
                      <AppText style={[styles.resendLinkText, { color: theme.primaryDark }]}>
                        {t('ui.auth.resendOtp')}
                      </AppText>
                    </Pressable>
                  </View>
                )}

                {/* Primary Confirm Button (Matches Tiếp tục button style, no icon) */}
                <Pressable
                  accessibilityRole="button"
                  disabled={code.length !== OTP_LENGTH || isSubmitting}
                  onPress={verify}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    {
                      backgroundColor: code.length !== OTP_LENGTH ? '#CBD5E1' : theme.primary,
                      opacity: pressed ? 0.9 : 1,
                    },
                  ]}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <AppText style={styles.primaryButtonText}>{t('ui.auth.otpConfirm')}</AppText>
                  )}
                </Pressable>

                {/* Back Link */}
                <View style={styles.backRow}>
                  <AppText style={styles.backPrompt}>{t('ui.auth.otpWrongPhone')}</AppText>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.back()}
                    style={styles.linkButton}
                  >
                    <AppText style={[styles.backLink, { color: theme.primaryDark }]}>
                      {t('ui.auth.editPhone')}
                    </AppText>
                  </Pressable>
                </View>
              </View>

              {/* App Footer */}
              <View style={styles.appFooter}>
                <AppText style={styles.versionText}>{t('ui.common.version')}</AppText>
                <AppText style={styles.creditsText}>
                  {t('ui.auth.designedBy')}{' '}
                  <Text style={[styles.creditsBrand, { color: theme.primaryDark }]}>
                    Fusion Dream
                  </Text>
                </AppText>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  formContainer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    width: '100%',
  },
  formContent: {
    width: '100%',
  },
  header: {
    marginBottom: 10,
  },
  topMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  roleBadge: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  roleBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  stepBadge: {
    fontSize: 11,
    fontWeight: '700',
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  title: {
    color: '#0F172A',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 24,
  },
  progressBarBackground: {
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    height: 3,
    marginTop: 2,
    marginBottom: 12,
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    borderRadius: 999,
    height: '100%',
  },
  subtitle: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
  },
  phoneHighlight: {
    fontWeight: '700',
  },

  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorBannerText: {
    color: '#DC2626',
    fontSize: 12,
    lineHeight: 16,
  },
  otpRow: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginVertical: 18,
    width: '100%',
  },
  otpDigit: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderRadius: 10,
    borderWidth: 1.5,
    color: '#0F172A',
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    height: 52,
    justifyContent: 'center',
    maxWidth: 50,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  otpDigitFilled: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    color: '#0F172A',
  },
  otpDigitFocused: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#D97706',
          shadowOffset: { height: 2, width: 0 },
          shadowOpacity: 0.15,
          shadowRadius: 4,
        }
      : {
          elevation: 2,
        }),
  },
  otpDigitError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#EF4444',
  },
  timerCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#B45309',
          shadowOffset: { height: 1, width: 0 },
          shadowOpacity: 0.06,
          shadowRadius: 3,
        }
      : {
          elevation: 1,
        }),
  },
  timerCardWarning: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#DC2626',
        }
      : {}),
  },
  timerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timerLabelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  clockBadge: {
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderRadius: 12,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  clockBadgeWarning: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  timerLabel: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '600',
  },
  timerBadge: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  timerBadgeWarning: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  timerCountdown: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.5,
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
  resendCard: {
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#B45309',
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
    fontSize: 12,
    fontWeight: '500',
  },
  resendLinkButton: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  resendLinkText: {
    fontSize: 12,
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
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  backRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 14,
    minHeight: 28,
  },
  backPrompt: {
    color: '#64748B',
    fontSize: 12.5,
  },
  linkButton: {
    justifyContent: 'center',
  },
  backLink: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  appFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    paddingBottom: 4,
    width: '100%',
  },
  versionText: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  creditsText: {
    color: '#94A3B8',
    fontSize: 10.5,
    fontWeight: '400',
    marginTop: 2,
    textAlign: 'center',
  },
  creditsBrand: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  fallbackContent: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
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
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  fallbackDesc: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  successContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  successIconCircle: {
    alignItems: 'center',
    backgroundColor: '#D1FAE5',
    borderColor: '#A7F3D0',
    borderRadius: 40,
    borderWidth: 2,
    height: 80,
    justifyContent: 'center',
    marginBottom: 16,
    width: 80,
  },
  successTitle: {
    color: '#0F172A',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  successSubtitle: {
    color: '#64748B',
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
});
