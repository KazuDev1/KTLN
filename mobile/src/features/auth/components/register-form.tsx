import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Check, UserRound } from 'lucide-react-native';
import { useMemo, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthHeader,
  AuthInput,
  AuthPasswordInput,
  AuthPhoneInput,
  AuthPrimaryButton,
} from '@/features/auth/components/auth-ui';
import { authService } from '@/features/auth/api/auth.api';
import {
  MOCK_REGISTER_FULL_NAME,
  MOCK_REGISTER_PASSWORD,
  MOCK_REGISTER_PHONE_INPUT,
} from '@/features/auth/constants/mock-auth';
import {
  createRegisterSchema,
  RegisterFormValues,
  RegisterSubmitValues,
} from '@/features/auth/schemas/register.schema';
import { useRegistrationStore } from '@/features/auth/stores/registration.store';
import { getOtpErrorMessage } from '@/features/auth/utils/otp-error-message';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

const DEFAULT_VALUES: RegisterFormValues = {
  acceptedTerms: true,
  confirmPassword: MOCK_REGISTER_PASSWORD,
  fullName: MOCK_REGISTER_FULL_NAME,
  password: MOCK_REGISTER_PASSWORD,
  phoneNumber: MOCK_REGISTER_PHONE_INPUT,
};

export function RegisterForm({ role }: { role: RegistrationRole }) {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  const setPhoneNumber = useRegistrationStore((state) => state.setPhoneNumber);
  const setRegistrationDraft = useRegistrationStore((state) => state.setRegistrationDraft);
  const markOtpSent = useRegistrationStore((state) => state.markOtpSent);
  const setOtpError = useRegistrationStore((state) => state.setOtpError);
  const schema = useMemo(() => createRegisterSchema(t), [t]);
  const form = useForm<RegisterFormValues, unknown, RegisterSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
    resolver: zodResolver(schema),
  });
  const password = form.watch('password');
  const confirmPassword = form.watch('confirmPassword');
  const isSubmitting = form.formState.isSubmitting;

  async function submit(values: RegisterSubmitValues) {
    form.clearErrors('root');
    setOtpError(null);
    try {
      await authService.sendRegistrationOtp(values.phoneNumber);
      setPhoneNumber(values.phoneNumber);
      setRegistrationDraft({
        acceptedTerms: values.acceptedTerms,
        fullName: values.fullName,
        password: values.password,
        phoneNumber: values.phoneNumber,
        role,
      });
      markOtpSent(60);
      router.push('/otp-verification?flow=registration');
    } catch (error) {
      form.setError('root', { message: getOtpErrorMessage(error) });
    }
  }

  const passwordLengthMet = password.length >= 12;
  const passwordMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <AuthCard style={styles.card}>
      <AuthHeader
        title={role === 'BORROWER' ? 'Đăng ký vay' : 'Đăng ký đầu tư'}
      />

      {form.formState.errors.root?.message ? (
        <View style={[styles.feedback, { backgroundColor: theme.input, borderColor: theme.destructive }]}>
          <AppText color="destructive" variant="caption">{form.formState.errors.root.message}</AppText>
        </View>
      ) : null}

      <View style={styles.fields}>
        <Controller
          control={form.control}
          name="fullName"
          render={({ field, fieldState }) => (
            <AuthInput
              autoCapitalize="words"
              editable={!isSubmitting}
              error={fieldState.error?.message}
              icon={<UserRound color={theme.mutedForeground} size={18} />}
              label="Họ và tên"
              onBlur={field.onBlur}
              onChangeText={field.onChange}
              placeholder="Nhập họ và tên"
              returnKeyType="next"
              value={field.value}
            />
          )}
        />

        <Controller
          control={form.control}
          name="phoneNumber"
          render={({ field, fieldState }) => (
            <AuthPhoneInput
              editable={!isSubmitting}
              error={fieldState.error?.message}
              label="Số điện thoại"
              onBlur={field.onBlur}
              onChangeText={field.onChange}
              onSubmitEditing={() => passwordRef.current?.focus()}
              placeholder="Nhập số điện thoại"
              returnKeyType="next"
              value={field.value}
            />
          )}
        />

        <AuthPasswordInput
          ref={passwordRef}
          editable={!isSubmitting}
          error={form.formState.errors.password?.message}
          label="Mật khẩu"
          onBlur={() => form.trigger('password')}
          onChangeText={(value) => form.setValue('password', value, { shouldDirty: true, shouldValidate: true })}
          onSubmitEditing={() => confirmPasswordRef.current?.focus()}
          placeholder="Tạo mật khẩu"
          returnKeyType="next"
          value={password}
        />

        <AuthPasswordInput
          ref={confirmPasswordRef}
          editable={!isSubmitting}
          error={form.formState.errors.confirmPassword?.message}
          label="Xác nhận mật khẩu"
          onBlur={() => form.trigger('confirmPassword')}
          onChangeText={(value) => form.setValue('confirmPassword', value, { shouldDirty: true, shouldValidate: true })}
          onSubmitEditing={form.handleSubmit(submit)}
          placeholder="Nhập lại mật khẩu"
          returnKeyType="done"
          value={confirmPassword}
        />
      </View>

      <View style={[styles.requirements, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <RequirementRow label="Tối thiểu 12 ký tự" met={passwordLengthMet} />
        <RequirementRow label="Mật khẩu xác nhận trùng khớp" met={passwordMatch} />
      </View>

      <Controller
        control={form.control}
        name="acceptedTerms"
        render={({ field, fieldState }) => (
          <View style={styles.termsWrap}>
            <Pressable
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
                {field.value ? <Check color={theme.primaryForeground} size={13} strokeWidth={3} /> : null}
              </View>
              <AppText color="mutedForeground" style={styles.termsText} variant="caption">
                Tôi đồng ý với <AppText color="primary" variant="link">Điều khoản dịch vụ</AppText> và{' '}
                <AppText color="primary" variant="link">Chính sách bảo mật</AppText>.
              </AppText>
            </Pressable>
            {fieldState.error?.message ? <AppText color="destructive" variant="caption">{fieldState.error.message}</AppText> : null}
          </View>
        )}
      />

      <AuthPrimaryButton
        disabled={!form.formState.isValid || isSubmitting}
        loading={isSubmitting}
        onPress={form.handleSubmit(submit)}>
        {isSubmitting ? 'Đang gửi mã xác thực' : 'Tạo tài khoản'}
      </AuthPrimaryButton>

      <View style={styles.signInRow}>
        <AppText color="mutedForeground" variant="caption">Đã có tài khoản?</AppText>
        <Pressable hitSlop={10} onPress={() => router.replace('/login')} style={styles.linkButton}>
          <AppText color="primary" variant="link">Đăng nhập</AppText>
        </Pressable>
      </View>

      <View style={[styles.stepCorner, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <AppText color="primary" variant="caption">1/2</AppText>
      </View>
    </AuthCard>
  );
}

function RequirementRow({ label, met }: { label: string; met: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.requirementRow}>
      <View style={[styles.requirementDot, { backgroundColor: met ? theme.success : theme.border }]}>
        {met ? <Check color={theme.background} size={10} strokeWidth={3} /> : null}
      </View>
      <AppText color={met ? 'success' : 'mutedForeground'} variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'relative' },
  feedback: { borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  fields: { gap: spacing.sm },
  requirements: { borderRadius: radii.md, borderWidth: 1, gap: 7, padding: spacing.sm },
  requirementRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  requirementDot: { alignItems: 'center', borderRadius: 7, height: 16, justifyContent: 'center', width: 16 },
  termsWrap: { gap: spacing.xs },
  termsRow: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm, minHeight: 44 },
  checkbox: { alignItems: 'center', borderRadius: 7, borderWidth: 1.5, height: 20, justifyContent: 'center', marginTop: 1, width: 20 },
  termsText: { flex: 1 },
  signInRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
  linkButton: { justifyContent: 'center', minHeight: 44 },
  stepCorner: {
    alignItems: 'center',
    alignSelf: 'flex-end',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    position: 'absolute',
    right: 14,
    top: 14,
  },
});
