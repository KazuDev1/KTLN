import { zodResolver } from '@hookform/resolvers/zod';
import { Globe, ShieldCheck } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { PasswordInput } from '@/components/ui/password-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { MOCK_AUTH_PASSWORD, MOCK_AUTH_PHONE_INPUT } from '@/features/auth/constants/mock-auth';
import { useLogin } from '@/features/auth/hooks/use-login';
import { createLoginSchema, LoginFormValues, LoginSubmitValues } from '@/features/auth/schemas/login.schema';
import { AuthError, AuthErrorCode } from '@/features/auth/types/auth.types';
import { useTheme } from '@/hooks/use-theme';
import { Locale } from '@/i18n/translations';
import { useI18n } from '@/i18n/i18n-provider';
import { radii, spacing } from '@/theme/tokens';

const DEV_DEFAULTS: LoginFormValues = {
  phoneNumber: __DEV__ ? MOCK_AUTH_PHONE_INPUT : '',
  password: __DEV__ ? MOCK_AUTH_PASSWORD : '',
};

function getAuthErrorCode(error: unknown): AuthErrorCode {
  if (error instanceof AuthError) {
    return error.code;
  }

  return 'UNEXPECTED_ERROR';
}

function authErrorToTranslationKey(code: AuthErrorCode) {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return 'auth.error.invalidCredentials';
    case 'INACTIVE_USER':
      return 'auth.error.inactiveUser';
    case 'NETWORK_ERROR':
      return 'auth.error.network';
    case 'SERVER_ERROR':
      return 'auth.error.server';
    case 'UNEXPECTED_ERROR':
    default:
      return 'auth.error.unexpected';
  }
}

export function LoginForm() {
  const { locale, setLocale, t } = useI18n();
  const theme = useTheme();
  const router = useRouter();
  const login = useLogin();
  const [authErrorCode, setAuthErrorCode] = useState<AuthErrorCode | null>(null);
  const schema = useMemo(() => createLoginSchema(t), [t]);

  const form = useForm<LoginFormValues, unknown, LoginSubmitValues>({
    defaultValues: DEV_DEFAULTS,
    mode: 'onTouched',
    resolver: zodResolver(schema),
  });

  const isSubmitting = login.isPending || form.formState.isSubmitting;
  const authError = authErrorCode ? t(authErrorToTranslationKey(authErrorCode)) : undefined;

  async function onSubmit(values: LoginSubmitValues) {
    setAuthErrorCode(null);

    try {
      await login.mutateAsync({
        phoneNumber: values.phoneNumber,
        password: values.password,
      });
      router.replace('/home');
    } catch (error) {
      setAuthErrorCode(getAuthErrorCode(error));
    }
  }

  function toggleLocale() {
    const nextLocale: Locale = locale === 'vi' ? 'en' : 'vi';
    setLocale(nextLocale);
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
          <View style={[styles.securityBadge, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <ShieldCheck color={theme.success} size={16} />
            <AppText variant="caption" color="mutedForeground">
              {t('auth.login.securityNote')}
            </AppText>
          </View>

          <Pressable
            accessibilityLabel={t('auth.login.language')}
            accessibilityRole="button"
            onPress={toggleLocale}
            style={({ pressed }) => [
              styles.languageButton,
              { backgroundColor: theme.input, borderColor: theme.border, opacity: pressed ? 0.72 : 1 },
            ]}>
            <Globe color={theme.mutedForeground} size={16} />
            <AppText variant="caption">{locale.toUpperCase()}</AppText>
          </Pressable>
        </View>

        <View style={styles.titleGroup}>
          <AppText variant="display">{t('auth.login.title')}</AppText>
          <AppText variant="body" color="mutedForeground">
            {t('auth.login.subtitle')}
          </AppText>
        </View>

        <View style={styles.formFields}>
          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <PhoneInput
                accessibilityLabel={t('auth.login.phoneLabel')}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.login.phoneLabel')}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.login.phonePlaceholder')}
                returnKeyType="next"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <PasswordInput
                accessibilityLabel={t('auth.login.passwordLabel')}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.login.passwordLabel')}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.login.passwordPlaceholder')}
                returnKeyType="done"
                value={field.value}
              />
            )}
          />
        </View>

        <View style={styles.actionsRow}>
          <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={() => router.push('/forgot-password')} style={styles.textButton}>
            <AppText variant="link" color="primary">
              {t('auth.login.forgotPassword')}
            </AppText>
          </Pressable>
        </View>

        <ErrorMessage message={authError} />

        <AppButton
          accessibilityLabel={t('auth.login.submit')}
          disabled={isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(onSubmit)}>
          {isSubmitting ? t('auth.login.submitting') : t('auth.login.submit')}
        </AppButton>

        <View style={styles.footer}>
          <View style={styles.registerRow}>
            <AppText variant="caption" color="mutedForeground">
              {t('auth.login.registerPrompt')}
            </AppText>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              hitSlop={8}
              onPress={() => router.push('/register')}>
              <AppText variant="link" color="primary">
                {t('auth.login.registerLink')}
              </AppText>
            </Pressable>
          </View>

          <AppText variant="caption" color="mutedForeground">
            {t('auth.login.version')}
          </AppText>
          <View style={styles.footerLinks}>
            <AppText variant="caption" color="mutedForeground">
              {t('auth.login.privacy')}
            </AppText>
            <AppText variant="caption" color="mutedForeground">
              {t('auth.login.terms')}
            </AppText>
          </View>
        </View>

        {__DEV__ ? (
          <AppText variant="caption" color="mutedForeground" style={styles.devHint}>
            Tài khoản thử nghiệm: {MOCK_AUTH_PHONE_INPUT} / {MOCK_AUTH_PASSWORD}
          </AppText>
        ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    elevation: 16,
    gap: spacing.lg,
    padding: spacing.xl,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  securityBadge: {
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
  },
  languageButton: {
    alignItems: 'center',
    borderRadius: radii.lg,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: 36,
    minWidth: 72,
    paddingHorizontal: spacing.sm,
  },
  titleGroup: {
    gap: spacing.xs,
  },
  formFields: {
    gap: spacing.md,
  },
  actionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  textButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  footer: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  registerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
  },
  footerLinks: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  devHint: {
    textAlign: 'center',
  },
});
