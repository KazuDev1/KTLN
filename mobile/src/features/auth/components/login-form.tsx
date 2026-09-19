import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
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
import { LinearGradient } from 'expo-linear-gradient';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { useLogin } from '@/features/auth/hooks/use-login';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { AuthError } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';
import type { TranslationKey } from '@/i18n/types';
import {
  createLoginSchema,
  LoginFormValues,
  LoginSubmitValues,
} from '@/features/auth/schemas/login.schema';

const DEFAULT_VALUES: LoginFormValues = {
  password: 'TestClient123@',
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

export function LoginForm() {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();
  const login = useLogin();
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const passwordRef = useRef<TextInput>(null);

  const [rememberMe, setRememberMe] = useState(true);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'phoneNumber' | 'password' | null>(null);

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
    void form.trigger();
  }, [form]);

  useEffect(() => {
    let active = true;
    biometricAuth.getStatus().then((status) => {
      if (active) setBiometricAvailable(status.enabled);
    }).catch(() => {
      if (active) setBiometricAvailable(false);
    });
    return () => { active = false; };
  }, []);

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
    form.clearErrors('root');
    try {
      const session = await biometricAuth.login();
      if (!session) {
        form.setError('root', { message: t('ui.auth.biometricLoginFailed') });
        return;
      }
      setAuthenticatedSession(session);
      router.replace('/home');
    } catch (error) {
      form.setError('root', { message: getLoginError(error, t) });
    }
  }

  async function submit(values: LoginSubmitValues) {
    form.clearErrors('root');
    try {
      await login.mutateAsync({ ...values, rememberMe });
      const status = await biometricAuth.getStatus();
      if (status.available && !status.enabled) {
        setBiometricModalVisible(true);
      } else {
        router.replace('/home');
      }
    } catch (error) {
      form.setError('root', { message: getLoginError(error, t) });
    }
  }

  const isSubmitting = form.formState.isSubmitting || login.isPending;

  return (
    <View style={styles.container}>
      <View style={styles.formContent}>
        <View style={styles.header}>
          <AppText style={[styles.title, { color: theme.foreground }]}>{t('ui.auth.login')}</AppText>
          <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
            {t('ui.auth.welcomeBack')}
          </AppText>
        </View>

        {form.formState.errors.root?.message ? (
          <View
            style={[
              styles.errorBanner,
              isDark && { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.35)' },
            ]}
          >
            <AppText style={[styles.errorBannerText, isDark && { color: '#FCA5A5' }]}>
              {form.formState.errors.root.message}
            </AppText>
          </View>
        ) : null}

        <View style={styles.fields}>
          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: isDark ? '#E2E8F0' : '#1E293B' }]}>
                  {t('ui.auth.phoneNumber')} <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                      borderColor:
                        focusedField === 'phoneNumber'
                          ? theme.primary
                          : isDark
                          ? '#334155'
                          : '#E2E8F0',
                    },
                    focusedField === 'phoneNumber' && {
                      shadowColor: theme.primary,
                      shadowOffset: { width: 0, height: 0 },
                      shadowOpacity: isDark ? 0.35 : 0.2,
                      shadowRadius: 6,
                      elevation: 3,
                    },
                    !!fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <Phone
                    color={focusedField === 'phoneNumber' ? theme.primary : isDark ? '#94A3B8' : '#64748B'}
                    size={18}
                    strokeWidth={1.8}
                  />
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!isSubmitting}
                    keyboardType="phone-pad"
                    onBlur={() => {
                      setFocusedField(null);
                      field.onBlur();
                    }}
                    onChangeText={field.onChange}
                    onFocus={() => setFocusedField('phoneNumber')}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    placeholder="0900 000 000"
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                    returnKeyType="next"
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={field.value}
                  />
                  {field.value && !fieldState.error ? (
                    <CheckCircle2 color={theme.success} size={17} strokeWidth={2.2} />
                  ) : null}
                </View>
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
                <AppText style={[styles.label, { color: isDark ? '#E2E8F0' : '#1E293B' }]}>
                  {t('ui.auth.password')} <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#F8FAFC',
                      borderColor:
                        focusedField === 'password'
                          ? theme.primary
                          : isDark
                          ? '#334155'
                          : '#E2E8F0',
                    },
                    focusedField === 'password' && {
                      shadowColor: theme.primary,
                      shadowOffset: { width: 0, height: 0 },
                      shadowOpacity: isDark ? 0.35 : 0.2,
                      shadowRadius: 6,
                      elevation: 3,
                    },
                    !!fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <Lock
                    color={focusedField === 'password' ? theme.primary : isDark ? '#94A3B8' : '#64748B'}
                    size={18}
                    strokeWidth={1.8}
                  />
                  <TextInput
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
                    placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                    ref={passwordRef}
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
                      <EyeOff color={isDark ? '#94A3B8' : '#64748B'} size={18} strokeWidth={1.8} />
                    ) : (
                      <Eye color={isDark ? '#94A3B8' : '#64748B'} size={18} strokeWidth={1.8} />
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
                  backgroundColor: rememberMe ? theme.primary : isDark ? '#1E293B' : '#FFFFFF',
                  borderColor: rememberMe ? theme.primary : isDark ? '#475569' : '#CBD5E1',
                },
              ]}
            >
              {rememberMe ? <Check color={isDark ? '#0F172A' : '#FFFFFF'} size={12} strokeWidth={3} /> : null}
            </View>
            <AppText style={[styles.checkboxLabel, { color: isDark ? '#CBD5E1' : '#334155' }]}>
              {t('ui.auth.rememberLogin')}
            </AppText>
          </Pressable>

          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => router.push('/forgot-password')}
            style={styles.linkButton}
          >
            <AppText style={[styles.forgotPasswordText, { color: isDark ? '#FBBF24' : theme.primaryDark }]}>
              {t('ui.auth.forgotPassword')}
            </AppText>
          </Pressable>
        </View>

        <AnimatedPressable
          accessibilityRole="button"
          disabled={!form.formState.isValid || isSubmitting}
          onPress={form.handleSubmit(submit)}
          scaleTo={0.98}
          style={styles.buttonWrapper}
        >
          <LinearGradient
            colors={
              !form.formState.isValid
                ? isDark
                  ? ['#1E293B', '#1E293B']
                  : ['#E2E8F0', '#CBD5E1']
                : isSubmitting
                ? [`${theme.primary}B3`, `${theme.primaryDark}B3`]
                : ['#FCD34D', '#F59E0B', '#D97706']
            }
            end={{ x: 1, y: 0 }}
            start={{ x: 0, y: 0 }}
            style={[
              styles.primaryButton,
              form.formState.isValid && {
                shadowColor: '#D97706',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0.45 : 0.25,
                shadowRadius: 10,
                elevation: 4,
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={isDark ? '#0F172A' : '#FFFFFF'} size="small" />
            ) : (
              <AppText
                style={[
                  styles.primaryButtonText,
                  {
                    color: !form.formState.isValid
                      ? isDark
                        ? '#64748B'
                        : '#94A3B8'
                      : '#0F172A',
                  },
                ]}
              >
                {t('ui.auth.login')}
              </AppText>
            )}
          </LinearGradient>
        </AnimatedPressable>

        {biometricAvailable ? (
          <>
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]} />
              <AppText style={[styles.dividerText, { color: isDark ? '#64748B' : '#94A3B8' }]}>
                {t('ui.auth.or')}
              </AppText>
              <View style={[styles.dividerLine, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]} />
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
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#F8FAFC',
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#E2E8F0',
                  },
                ]}
              >
                <Fingerprint color={isDark ? theme.primary : theme.primaryDark} size={20} strokeWidth={2} />
                <AppText
                  style={[
                    styles.biometricButtonText,
                    { color: isDark ? '#F1F5F9' : '#1E293B' },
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
            <AppText style={[styles.registerPrompt, { color: isDark ? '#94A3B8' : '#64748B' }]}>
              {t('ui.auth.noAccount')}
            </AppText>
            <AppText
              accessibilityRole="link"
              onPress={() => setRegistrationRoleModalVisible(true)}
              style={[styles.registerLink, { color: isDark ? '#FBBF24' : theme.primaryDark }]}
            >
              {t('ui.auth.registerNow')}
            </AppText>
          </AppText>
        </View>
      </View>

      <View style={styles.appFooter}>
        <AppText style={[styles.versionText, { color: isDark ? '#64748B' : '#94A3B8' }]}>
          {t('ui.common.version')}
        </AppText>
        <AppText style={[styles.creditsText, { color: isDark ? '#64748B' : '#94A3B8' }]}>
          {t('ui.auth.designedBy')}{' '}
          <Text style={[styles.creditsBrand, { color: isDark ? '#FBBF24' : theme.primaryDark }]}>
            Fusion Dream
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
    flex: 1,
    justifyContent: 'space-between',
    width: '100%',
  },
  formContent: {
    width: '100%',
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 18,
    marginTop: 4,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECACA',
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  errorBannerText: {
    color: '#B91C1C',
    fontSize: 12.5,
    fontWeight: '500',
  },
  fields: {
    gap: 12,
  },
  fieldGroup: {
    gap: 5,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  asterisk: {
    color: '#EF4444',
  },
  inputWrapper: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    height: 48,
    paddingHorizontal: 14,
  },
  inputWrapperError: {
    borderColor: '#EF4444',
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    height: '100%',
    paddingHorizontal: 10,
    paddingVertical: 0,
  },
  eyeButton: {
    alignItems: 'center',
    height: 38,
    justifyContent: 'center',
    marginRight: -4,
    width: 38,
  },
  fieldError: {
    color: '#EF4444',
    fontSize: 11.5,
    marginTop: 1,
  },
  optionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
    marginTop: 10,
  },
  checkboxRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    minHeight: 28,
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
    fontSize: 13,
    fontWeight: '500',
  },
  linkButton: {
    justifyContent: 'center',
    minHeight: 28,
  },
  forgotPasswordText: {
    fontSize: 13,
    fontWeight: '600',
  },
  buttonWrapper: {
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 12,
    height: 50,
    justifyContent: 'center',
    paddingHorizontal: 18,
    width: '100%',
  },
  primaryButtonText: {
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  dividerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginVertical: 14,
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
    marginTop: 16,
    width: '100%',
  },
  registerText: {
    textAlign: 'center',
  },
  registerPrompt: {
    fontSize: 13,
    lineHeight: 18,
  },
  registerLink: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  appFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 32,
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
