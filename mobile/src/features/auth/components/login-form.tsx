import { modernBankingColors } from '@/theme/tokens';
import { zodResolver } from '@hookform/resolvers/zod';
import * as SecureStore from 'expo-secure-store';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
ActivityIndicator,
Platform,
Pressable,
StyleSheet,
Text,
TextInput,
View,
} from 'react-native';
import {
Check,
CheckCircle2,
Eye,
EyeOff,
Fingerprint,
Lock,
Phone,
} from 'lucide-react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { useToast } from '@/components/ui/toast';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { useLogin } from '@/features/auth/hooks/use-login';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useRegistrationStore } from '@/features/auth/stores/registration.store';
import { AuthError } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';
import type { TranslationKey } from '@/i18n/types';
import {
createLoginSchema,
LoginFormValues,
LoginSubmitValues,
} from '@/features/auth/schemas/login.schema';
import {
formatPhoneInputDisplay,
sanitizePhoneInput,
} from '@/features/auth/utils/normalize-phone-number';
import {
formatLockoutCountdown,
getRemainingLockoutSeconds,
INITIAL_LOGIN_LOCKOUT,
LOGIN_LOCKOUT_STORAGE_KEY,
type LoginLockoutState,
MAX_FAILED_LOGIN_ATTEMPTS,
parseLoginLockout,
recordFailedLoginAttempt,
shouldCountLoginFailure,
} from '@/features/auth/utils/login-lockout';

const DEFAULT_VALUES: LoginFormValues = {
  password: 'Test123@',
  phoneNumber: '0900000001',
};

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function getLoginError(error: unknown, t: Translate) {
  if (error instanceof AuthError) {
    if (error.code === 'INVALID_CREDENTIALS') return t('ui.auth.invalidCredentials');
    if (error.code === 'INACTIVE_USER') return t('ui.auth.inactiveUser');
    if (error.code === 'NETWORK_ERROR') return t('ui.auth.serverConnection');
    if (error.code === 'REQUEST_TIMEOUT') return t('ui.auth.requestTimeout');
  }
  return t('ui.auth.loginFailed');
}

async function readLockoutStorage(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return globalThis.localStorage?.getItem(LOGIN_LOCKOUT_STORAGE_KEY) ?? null;
    }
    return await SecureStore.getItemAsync(LOGIN_LOCKOUT_STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writeLockoutStorage(state: LoginLockoutState): Promise<void> {
  try {
    const serialized = JSON.stringify(state);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(LOGIN_LOCKOUT_STORAGE_KEY, serialized);
      return;
    }
    await SecureStore.setItemAsync(LOGIN_LOCKOUT_STORAGE_KEY, serialized);
  } catch {
    // Storage persistence is best-effort for UI lockout.
  }
}

async function clearLockoutStorage(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.removeItem(LOGIN_LOCKOUT_STORAGE_KEY);
      return;
    }
    await SecureStore.deleteItemAsync(LOGIN_LOCKOUT_STORAGE_KEY);
  } catch {
    // Storage cleanup is best-effort for UI lockout.
  }
}

export function LoginForm() {
  const router = useRouter();
  const toast = useToast();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();
  const login = useLogin();
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  const [rememberMe, setRememberMe] = useState(true);
  const [loginPressed, setLoginPressed] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'phoneNumber' | 'password' | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [lockout, setLockout] = useState<LoginLockoutState>(INITIAL_LOGIN_LOCKOUT);
  const [now, setNow] = useState(() => Date.now());

  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [biometricEnrolling, setBiometricEnrolling] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [registrationRoleModalVisible, setRegistrationRoleModalVisible] = useState(false);

  const schema = useMemo(() => createLoginSchema(t), [t]);
  const form = useForm<LoginFormValues, unknown, LoginSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    let active = true;
    biometricAuth.getStatus().then((status) => {
      if (active) setBiometricAvailable(status.enabled);
    }).catch(() => {
      if (active) setBiometricAvailable(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    readLockoutStorage().then((raw) => {
      if (!active) return;
      const currentTime = Date.now();
      const parsed = parseLoginLockout(raw, currentTime);
      if (raw && parsed.failedAttempts === 0 && parsed.lockedUntil === null) {
        void clearLockoutStorage();
      }
      setLockout(parsed);
      setNow(currentTime);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (lockout.lockedUntil === null) return undefined;
    const lockedUntil = lockout.lockedUntil;
    const interval = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (lockedUntil <= current) {
        setLockout(INITIAL_LOGIN_LOCKOUT);
        setLoginError(null);
        void clearLockoutStorage();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [lockout.lockedUntil]);

  useFocusEffect(
    useCallback(() => {
      const prefill = useRegistrationStore.getState().postRegistrationPrefill;
      if (!prefill) return;
      const formattedPhone = formatPhoneInputDisplay(prefill.phoneNumber);
      form.reset(
        {
          phoneNumber: formattedPhone,
          password: prefill.password,
        },
        { keepErrors: false },
      );
      void form.trigger();
      toast.showSuccess({ message: t('ui.auth.registerSuccess') });
      useRegistrationStore.getState().clearPostRegistrationPrefill();
    }, [form, t, toast]),
  );

  async function handleConfirmBiometricEnroll() {
    setBiometricEnrolling(true);
    try {
      await biometricAuth.enroll();
    } catch {
      // Biometric enrollment is optional
    } finally {
      setBiometricEnrolling(false);
      setBiometricModalVisible(false);
      router.replace('/home');
    }
  }

  function handleCloseBiometricModal() {
    setBiometricModalVisible(false);
    router.replace('/home');
  }

  async function loginWithBiometrics() {
    setLoginError(null);
    try {
      const session = await biometricAuth.login();
      if (!session) {
        setLoginError(t('ui.auth.biometricLoginFailed'));
        return;
      }
      setLockout(INITIAL_LOGIN_LOCKOUT);
      await clearLockoutStorage();
      setAuthenticatedSession(session);
      router.replace('/home');
    } catch (error) {
      setLoginError(getLoginError(error, t));
    }
  }

  async function submit(values: LoginSubmitValues) {
    if (getRemainingLockoutSeconds(lockout, Date.now()) > 0) {
      setNow(Date.now());
      return;
    }
    setLoginError(null);
    try {
      await login.mutateAsync({ ...values, rememberMe });
      setLockout(INITIAL_LOGIN_LOCKOUT);
      await clearLockoutStorage();
      const status = await biometricAuth.getStatus();
      if (status.available && !status.enabled) {
        setBiometricModalVisible(true);
      } else {
        router.replace('/home');
      }
    } catch (error) {
      const baseMessage = getLoginError(error, t);
      const errorCode = error instanceof AuthError ? error.code : undefined;
      if (shouldCountLoginFailure(errorCode)) {
        const currentTime = Date.now();
        const nextLockout = recordFailedLoginAttempt(lockout, currentTime);
        setLockout(nextLockout);
        setNow(currentTime);
        await writeLockoutStorage(nextLockout);
        if (nextLockout.lockedUntil !== null) {
          setLoginError(null);
        } else {
          setLoginError(`${baseMessage} (Còn ${MAX_FAILED_LOGIN_ATTEMPTS - nextLockout.failedAttempts} lần thử)`);
        }
      } else {
        setLoginError(baseMessage);
      }
    }
  }

  const isSubmitting = form.formState.isSubmitting || login.isPending;
  const remainingLockoutSeconds = getRemainingLockoutSeconds(lockout, now);
  const isLockedOut = remainingLockoutSeconds > 0;
  const canSubmit = form.formState.isValid && !isSubmitting && !isLockedOut;
  const bannerMessage = isLockedOut
    ? `Bạn đã đăng nhập sai ${MAX_FAILED_LOGIN_ATTEMPTS} lần. Vui lòng thử lại sau ${formatLockoutCountdown(remainingLockoutSeconds)}.`
    : loginError;

  return (
    <View style={styles.container}>
      <View style={styles.formContent}>

        {bannerMessage ? (
          <View
            style={[
              styles.errorBanner,
              isDark && { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.35)' },
            ]}
          >
            <AppText style={[styles.errorBannerText, isDark && { color: '#FCA5A5' }]}>
              {bannerMessage}
            </AppText>
          </View>
        ) : null}

        <View style={styles.fields}>
          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  {t('ui.auth.phoneNumber')} <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <Pressable
                  onPress={() => phoneRef.current?.focus()}
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor:
                        focusedField === 'phoneNumber'
                          ? theme.focusRing
                          : theme.border,
                      borderWidth: focusedField === 'phoneNumber' ? 1.5 : 1,
                    },
                    !!fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <Phone
                    color={focusedField === 'phoneNumber' ? theme.primary : theme.mutedForeground}
                    size={18}
                    strokeWidth={1.8}
                  />
                  <TextInput
                    ref={phoneRef}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isSubmitting}
                    keyboardType="phone-pad"
                    onBlur={() => {
                      setFocusedField(null);
                      field.onBlur();
                    }}
                    onChangeText={(text) => field.onChange(sanitizePhoneInput(text))}
                    onFocus={() => setFocusedField('phoneNumber')}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    placeholder="0900 000 000"
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="next"
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={formatPhoneInputDisplay(field.value || '')}
                  />
                  {field.value && !fieldState.error ? (
                    <CheckCircle2 color={theme.success} size={17} strokeWidth={2.2} />
                  ) : null}
                </Pressable>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />

          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  {t('ui.auth.password')} <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <Pressable
                  onPress={() => passwordRef.current?.focus()}
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor:
                        focusedField === 'password'
                          ? theme.focusRing
                          : theme.border,
                      borderWidth: focusedField === 'password' ? 1.5 : 1,
                    },
                    !!fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <Lock
                    color={focusedField === 'password' ? theme.primary : theme.mutedForeground}
                    size={18}
                    strokeWidth={1.8}
                  />
                  <TextInput
                    ref={passwordRef}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isSubmitting}
                    onBlur={() => {
                      setFocusedField(null);
                      field.onBlur();
                    }}
                    onChangeText={field.onChange}
                    onFocus={() => setFocusedField('password')}
                    onSubmitEditing={form.handleSubmit(submit)}
                    placeholder={t('ui.auth.passwordPlaceholder')}
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="done"
                    secureTextEntry={!passwordVisible}
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={field.value}
                  />
                  <Pressable
                    accessibilityLabel={passwordVisible ? t('ui.auth.hidePassword') : t('ui.auth.showPassword')}
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={() => setPasswordVisible((v) => !v)}
                    style={styles.eyeButton}
                  >
                    {passwordVisible ? (
                      <EyeOff color={theme.mutedForeground} size={18} strokeWidth={1.8} />
                    ) : (
                      <Eye color={theme.mutedForeground} size={18} strokeWidth={1.8} />
                    )}
                  </Pressable>
                </Pressable>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />
        </View>

        <View style={styles.optionsRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberMe }}
            hitSlop={8}
            onPress={() => setRememberMe((v) => !v)}
            style={styles.checkboxRow}
          >
            <View
              style={[
                styles.checkbox,
                {
                  backgroundColor: rememberMe ? theme.primary : theme.surface,
                  borderColor: rememberMe ? theme.primary : theme.border,
                },
              ]}
            >
              {rememberMe ? <Check color={theme.primaryForeground} size={12} strokeWidth={3} /> : null}
            </View>
            <AppText style={[styles.checkboxLabel, { color: theme.mutedForeground }]}>
              {t('ui.auth.rememberLogin')}
            </AppText>
          </Pressable>

          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => router.push('/forgot-password')}
            style={styles.linkButton}
          >
            <AppText style={[styles.forgotPasswordText, { color: theme.primary }]}>
              {t('ui.auth.forgotPassword')}
            </AppText>
          </Pressable>
        </View>

        <AnimatedPressable
          accessibilityRole="button"
          disabled={!canSubmit}
          onPress={form.handleSubmit(submit)}
          onPressIn={() => setLoginPressed(true)}
          onPressOut={() => setLoginPressed(false)}
          scaleTo={0.98}
          style={styles.buttonWrapper}
        >
          <View
            style={[
              styles.primaryButton,
              {
                backgroundColor: canSubmit
                  ? loginPressed
                    ? theme.primaryPressed
                    : theme.primaryButton
                  : theme.disabled,
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={canSubmit ? theme.primaryForeground : theme.disabledForeground} size="small" />
            ) : (
              <AppText
                style={[
                  styles.primaryButtonText,
                  { color: canSubmit ? theme.primaryForeground : theme.disabledForeground },
                ]}
              >
                {isLockedOut
                  ? `Thử lại sau ${formatLockoutCountdown(remainingLockoutSeconds)}`
                  : t('ui.auth.login')}
              </AppText>
            )}
          </View>
        </AnimatedPressable>

        {biometricAvailable ? (
          <>
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
              <AppText style={[styles.dividerText, { color: theme.mutedForeground }]}>
                {t('ui.auth.or')}
              </AppText>
              <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
            </View>

            <AnimatedPressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={loginWithBiometrics}
              scaleTo={0.98}
              style={styles.buttonWrapper}
            >
              <View
                style={[
                  styles.biometricButton,
                  {
                    backgroundColor: theme.input,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Fingerprint color={isDark ? theme.primary : theme.primaryDark} size={20} strokeWidth={2} />
                <AppText
                  style={[
                    styles.biometricButtonText,
                    { color: theme.foreground },
                  ]}
                >
                  {t('ui.auth.biometricLogin')}
                </AppText>
              </View>
            </AnimatedPressable>
          </>
        ) : null}

        <View style={styles.registerRow}>
          <AppText style={styles.registerText}>
            <AppText style={[styles.registerPrompt, { color: theme.mutedForeground }]}>
              {t('ui.auth.noAccount')}
            </AppText>
            <AppText
              accessibilityRole="link"
              onPress={() => setRegistrationRoleModalVisible(true)}
              style={[styles.registerLink, { color: theme.primary }]}
            >
              {t('ui.auth.registerNow')}
            </AppText>
          </AppText>
        </View>
      </View>

      <View style={styles.appFooter}>
        <AppText style={[styles.versionText, { color: theme.mutedForeground }]}>
          {t('ui.common.version')}
        </AppText>
        <AppText style={[styles.creditsText, { color: theme.mutedForeground }]}>
          {t('ui.auth.designedBy')}{' '}
          <Text style={[styles.creditsBrand, { color: theme.primary }]}>
            Pera
          </Text>
        </AppText>
      </View>

      <BiometricPromptModal
        loading={biometricEnrolling}
        onClose={handleCloseBiometricModal}
        onConfirm={handleConfirmBiometricEnroll}
        visible={biometricModalVisible}
      />

      <RegistrationRoleModal
        showBusinessRoles={false}
        onClose={() => setRegistrationRoleModalVisible(false)}
        onSelectRole={(selectedRole, customerType) => {
          setRegistrationRoleModalVisible(false);
          const baseRoute = selectedRole === 'BORROWER' ? '/register/borrower' : '/register/investor';
          router.push(`${baseRoute}?customerType=${customerType}`);
        }}
        visible={registrationRoleModalVisible}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  formContent: {
    width: '100%',
  },
  header: {
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  errorBanner: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorBannerText: {
    color: modernBankingColors.error,
    fontSize: 13,
    fontWeight: '500',
  },
  fields: {
    gap: 8,
  },
  fieldGroup: {
    gap: 4,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
  },
  asterisk: {
    color: modernBankingColors.error,
  },
  inputWrapper: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 50,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: modernBankingColors.error,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '400',
    height: '100%',
    paddingHorizontal: 10,
    paddingVertical: 0,
  },
  eyeButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginRight: -4,
    width: 40,
  },
  fieldError: {
    color: modernBankingColors.error,
    fontSize: 12,
    marginTop: 1,
  },
  optionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 8,
  },
  checkboxRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 44,
  },
  checkbox: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    height: 19,
    justifyContent: 'center',
    width: 19,
  },
  checkboxLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  linkButton: {
    justifyContent: 'center',
    minHeight: 40,
  },
  forgotPasswordText: {
    fontSize: 14,
    fontWeight: '600',
  },
  buttonWrapper: {
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 12,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 12,
    width: '100%',
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0,
  },
  dividerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginVertical: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '500',
  },
  biometricButton: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 18,
    width: '100%',
  },
  biometricButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  registerRow: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    width: '100%',
  },
  registerText: {
    textAlign: 'center',
  },
  registerPrompt: {
    fontSize: 14,
    lineHeight: 20,
  },
  registerLink: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  appFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    paddingBottom: 4,
    width: '100%',
  },
  versionText: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  creditsText: {
    fontSize: 11,
    fontWeight: '400',
    marginTop: 3,
    textAlign: 'center',
  },
  creditsBrand: {
    fontSize: 11,
    fontWeight: '700',
  },
});
