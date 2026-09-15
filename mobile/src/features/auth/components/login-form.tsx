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

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { useLogin } from '@/features/auth/hooks/use-login';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { AuthError } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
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
  const theme = useTheme();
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
          <AppText style={styles.title}>{t('ui.auth.login')}</AppText>
        <AppText style={styles.subtitle}>
          {t('ui.auth.welcomeBack')}
        </AppText>
      </View>

      {form.formState.errors.root?.message ? (
        <View style={styles.errorBanner}>
          <AppText style={styles.errorBannerText}>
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
              <AppText style={styles.label}>
                {t('ui.auth.phoneNumber')} <AppText style={styles.asterisk}>*</AppText>
              </AppText>
              <View
                style={[
                  styles.inputWrapper,
                  focusedField === 'phoneNumber' && { borderColor: theme.focusRing },
                  !!fieldState.error && styles.inputWrapperError,
                ]}
              >
                <Phone color="#94A3B8" size={18} strokeWidth={1.8} />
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
                  placeholderTextColor="#94A3B8"
                  returnKeyType="next"
                  style={styles.textInput}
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
              <AppText style={styles.label}>
                {t('ui.auth.password')} <AppText style={styles.asterisk}>*</AppText>
              </AppText>
              <View
                style={[
                  styles.inputWrapper,
                  focusedField === 'password' && { borderColor: theme.focusRing },
                  !!fieldState.error && styles.inputWrapperError,
                ]}
              >
                <Lock color="#94A3B8" size={18} strokeWidth={1.8} />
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
                  placeholderTextColor="#94A3B8"
                  ref={passwordRef}
                  returnKeyType="done"
                  secureTextEntry={!passwordVisible}
                  style={styles.textInput}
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
                    <EyeOff color="#94A3B8" size={18} strokeWidth={1.8} />
                  ) : (
                    <Eye color="#94A3B8" size={18} strokeWidth={1.8} />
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
              rememberMe && {
                backgroundColor: theme.primary,
                borderColor: theme.primary,
              },
            ]}
          >
            {rememberMe ? <Check color="#FFFFFF" size={12} strokeWidth={3} /> : null}
          </View>
          <AppText style={styles.checkboxLabel}>{t('ui.auth.rememberLogin')}</AppText>
        </Pressable>

        <Pressable
          accessibilityRole="link"
          hitSlop={10}
          onPress={() => router.push('/forgot-password')}
          style={styles.linkButton}
        >
          <AppText style={[styles.forgotPasswordText, { color: theme.primaryDark }]}>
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
        <View
          style={[
            styles.primaryButton,
            {
              backgroundColor: !form.formState.isValid
                ? '#CBD5E1'
                : isSubmitting
                ? `${theme.primary}99`
                : theme.primary,
              shadowColor: theme.primary,
            },
          ]}
        >
          {isSubmitting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <AppText style={styles.primaryButtonText}>{t('ui.auth.login')}</AppText>
          )}
        </View>
      </AnimatedPressable>

      {biometricAvailable ? (
        <>
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <AppText style={styles.dividerText}>{t('ui.auth.or')}</AppText>
            <View style={styles.dividerLine} />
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
                  backgroundColor: `${theme.secondary}0A`,
                  borderColor: `${theme.secondary}45`,
                },
              ]}
            >
              <Fingerprint color={theme.secondaryForeground} size={19} strokeWidth={2} />
              <AppText style={[styles.biometricButtonText, { color: theme.secondaryForeground }]}>
                {t('ui.auth.biometricLogin')}
              </AppText>
            </View>
          </AnimatedPressable>
        </>
      ) : null}

        <View style={styles.registerRow}>
          <AppText style={styles.registerText}>
            <AppText style={styles.registerPrompt}>{t('ui.auth.noAccount')}</AppText>
            <AppText
              accessibilityRole="link"
              onPress={() => setRegistrationRoleModalVisible(true)}
              style={[styles.registerLink, { color: theme.primaryDark }]}
            >
              {t('ui.auth.registerNow')}
            </AppText>
          </AppText>
        </View>
      </View>

      <View style={styles.appFooter}>
        <AppText style={styles.versionText}>{t('ui.common.version')}</AppText>
        <AppText style={styles.creditsText}>
          {t('ui.auth.designedBy')}{' '}
          <Text style={[styles.creditsBrand, { color: theme.primaryDark }]}>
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
    marginBottom: 14,
  },
  title: {
    color: '#0F172A',
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 26,
  },
  subtitle: {
    color: '#64748B',
    fontSize: 13,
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
    color: '#1E293B',
    fontSize: 13,
    fontWeight: '600',
  },
  asterisk: {
    color: '#EF4444',
  },
  inputWrapper: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    height: 46,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: '#EF4444',
  },
  textInput: {
    color: '#0F172A',
    flex: 1,
    fontSize: 13.5,
    height: '100%',
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  eyeButton: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    marginRight: -4,
    width: 36,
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
    marginBottom: 14,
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
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD5E1',
    borderRadius: 5,
    borderWidth: 1.5,
    height: 18,
    justifyContent: 'center',
    width: 18,
  },
  checkboxLabel: {
    color: '#334155',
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
    borderRadius: 10,
    elevation: 2,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: 18,
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 6,
    width: '100%',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  dividerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginVertical: 12,
  },
  dividerLine: {
    backgroundColor: '#E2E8F0',
    flex: 1,
    height: 1,
  },
  dividerText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
  },
  biometricButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.2,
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
    marginTop: 14,
    width: '100%',
  },
  registerText: {
    textAlign: 'center',
  },
  registerPrompt: {
    color: '#64748B',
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
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  creditsText: {
    color: '#94A3B8',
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
