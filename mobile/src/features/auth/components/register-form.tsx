import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Mail, UserRound } from 'lucide-react-native';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { KeyboardAvoidingContainer } from '@/components/layouts/keyboard-avoiding-container';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { PasswordInput } from '@/components/ui/password-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { useToast } from '@/components/ui/toast';
import { useRegister } from '@/features/auth/hooks/use-register';
import {
  createRegisterSchema,
  RegisterFormValues,
  RegisterSubmitValues,
} from '@/features/auth/schemas/register.schema';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { radii, spacing } from '@/theme/tokens';

const DEFAULT_VALUES: RegisterFormValues = {
  acceptedTerms: false,
  confirmPassword: '',
  email: '',
  fullName: '',
  password: '',
  phoneNumber: '',
};

export function RegisterForm() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const toast = useToast();
  const register = useRegister();
  const schema = useMemo(() => createRegisterSchema(t), [t]);

  const form = useForm<RegisterFormValues, unknown, RegisterSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onTouched',
    resolver: zodResolver(schema),
  });

  const isSubmitting = register.isPending || form.formState.isSubmitting;

  async function onSubmit(values: RegisterSubmitValues) {
    await register.mutateAsync(values);
    toast.showSuccess({ message: t('auth.register.success') });
    router.replace('/login');
  }

  return (
    <KeyboardAvoidingContainer contentContainerStyle={styles.keyboardContent}>
      <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
        <View style={styles.formFields}>
          <Controller
            control={form.control}
            name="fullName"
            render={({ field, fieldState }) => (
              <AppInput
                accessibilityLabel={t('auth.register.fullNameLabel')}
                autoCapitalize="words"
                autoComplete="name"
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.register.fullNameLabel')}
                leftAccessory={<UserRound color={theme.mutedForeground} size={18} />}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.register.fullNamePlaceholder')}
                returnKeyType="next"
                textContentType="name"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <PhoneInput
                accessibilityLabel={t('auth.register.phoneLabel')}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.register.phoneLabel')}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.register.phonePlaceholder')}
                returnKeyType="next"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="email"
            render={({ field, fieldState }) => (
              <AppInput
                accessibilityLabel={t('auth.register.emailLabel')}
                autoCapitalize="none"
                autoComplete="email"
                editable={!isSubmitting}
                error={fieldState.error?.message}
                inputMode="email"
                keyboardType="email-address"
                label={t('auth.register.emailLabel')}
                leftAccessory={<Mail color={theme.mutedForeground} size={18} />}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.register.emailPlaceholder')}
                returnKeyType="next"
                textContentType="emailAddress"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <PasswordInput
                accessibilityLabel={t('auth.register.passwordLabel')}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.register.passwordLabel')}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.register.passwordPlaceholder')}
                returnKeyType="next"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="confirmPassword"
            render={({ field, fieldState }) => (
              <PasswordInput
                accessibilityLabel={t('auth.register.confirmPasswordLabel')}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label={t('auth.register.confirmPasswordLabel')}
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                placeholder={t('auth.register.confirmPasswordPlaceholder')}
                returnKeyType="done"
                value={field.value}
              />
            )}
          />
        </View>

        <Controller
          control={form.control}
          name="acceptedTerms"
          render={({ field, fieldState }) => (
            <View style={styles.termsWrap}>
              <Pressable
                accessibilityLabel={`${t('auth.register.termsPrefix')} ${t('auth.register.terms')} ${t(
                  'auth.register.termsConnector',
                )} ${t('auth.register.privacy')}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: field.value }}
                disabled={isSubmitting}
                onPress={() => field.onChange(!field.value)}
                style={styles.termsRow}>
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: field.value ? theme.primary : theme.input,
                      borderColor: fieldState.error ? theme.destructive : field.value ? theme.primary : theme.border,
                    },
                  ]}>
                  {field.value ? <Check color={theme.primaryForeground} size={14} /> : null}
                </View>
                <AppText variant="caption" color="mutedForeground" style={styles.termsText}>
                  {t('auth.register.termsPrefix')}{' '}
                  <AppText variant="caption" color="primary">
                    {t('auth.register.terms')}
                  </AppText>{' '}
                  {t('auth.register.termsConnector')}{' '}
                  <AppText variant="caption" color="primary">
                    {t('auth.register.privacy')}
                  </AppText>
                  .
                </AppText>
              </Pressable>
              <ErrorMessage message={fieldState.error?.message} />
            </View>
          )}
        />

        <AppButton
          accessibilityLabel={t('auth.register.submit')}
          disabled={isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(onSubmit)}>
          {isSubmitting ? t('auth.register.submitting') : t('auth.register.submit')}
        </AppButton>

        <View style={styles.signInRow}>
          <AppText variant="caption" color="mutedForeground">
            {t('auth.register.signInPrompt')}
          </AppText>
          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            hitSlop={8}
            onPress={() => router.replace('/login')}>
            <AppText variant="link" color="primary">
              {t('auth.register.signInLink')}
            </AppText>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingContainer>
  );
}

const styles = StyleSheet.create({
  keyboardContent: {
    justifyContent: 'center',
  },
  card: {
    borderRadius: radii.xl,
    borderWidth: 1,
    elevation: 16,
    gap: spacing.lg,
    padding: spacing.xl,
  },
  formFields: {
    gap: spacing.md,
  },
  termsWrap: {
    gap: spacing.xs,
  },
  termsRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 44,
  },
  checkbox: {
    alignItems: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    marginTop: 1,
    width: 22,
  },
  termsText: {
    flex: 1,
  },
  signInRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
  },
});
