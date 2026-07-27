import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthCheckbox,
  AuthHeader,
  AuthLoginBrand,
  AuthPasswordInput,
  AuthPhoneInput,
  AuthPrimaryButton,
} from '@/features/auth/components/auth-ui';
import { MOCK_AUTH_PASSWORD, MOCK_AUTH_PHONE_INPUT } from '@/features/auth/constants/mock-auth';
import { useLogin } from '@/features/auth/hooks/use-login';
import { AuthError } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';
import {
  createLoginSchema,
  LoginFormValues,
  LoginSubmitValues,
} from '@/features/auth/schemas/login.schema';

const DEFAULT_VALUES: LoginFormValues = {
  password: MOCK_AUTH_PASSWORD,
  phoneNumber: MOCK_AUTH_PHONE_INPUT,
};

function getLoginError(error: unknown) {
  if (error instanceof AuthError) {
    if (error.code === 'INVALID_CREDENTIALS') return 'Tài khoản hoặc mật khẩu không chính xác.';
    if (error.code === 'INACTIVE_USER') return 'Tài khoản hiện đang bị khóa.';
    if (error.code === 'NETWORK_ERROR') return 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng.';
    if (error.code === 'REQUEST_TIMEOUT') return 'Kết nối quá thời gian. Vui lòng thử lại.';
  }
  return 'Không thể đăng nhập lúc này. Vui lòng thử lại.';
}

export function LoginForm() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const login = useLogin();
  const passwordRef = useRef<TextInput>(null);
  const [rememberMe, setRememberMe] = useState(false);
  const schema = useMemo(() => createLoginSchema(t), [t]);
  const form = useForm<LoginFormValues, unknown, LoginSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  async function submit(values: LoginSubmitValues) {
    form.clearErrors('root');
    try {
      await login.mutateAsync(values);
      router.replace('/home');
    } catch (error) {
      form.setError('root', { message: getLoginError(error) });
    }
  }

  const isSubmitting = form.formState.isSubmitting || login.isPending;

  return (
    <>
      <AuthLoginBrand />
      <AuthCard>
        <AuthHeader
          align="left"
          subtitle="Chào mừng bạn quay trở lại!"
          title="Đăng nhập"
        />

        {form.formState.errors.root?.message ? (
          <View style={[styles.feedback, { backgroundColor: theme.input, borderColor: theme.destructive }]}>
            <AppText color="destructive" variant="caption">{form.formState.errors.root.message}</AppText>
          </View>
        ) : null}

        <View style={styles.fields}>
          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <AuthPhoneInput
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label="Tài khoản / Số điện thoại"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="Nhập số điện thoại"
                returnKeyType="next"
                value={field.value}
              />
            )}
          />
          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <AuthPasswordInput
                ref={passwordRef}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label="Mật khẩu"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={form.handleSubmit(submit)}
                placeholder="Nhập mật khẩu"
                returnKeyType="done"
                value={field.value}
              />
            )}
          />
        </View>

        <View style={styles.options}>
          <AuthCheckbox
            checked={rememberMe}
            label="Ghi nhớ đăng nhập"
            onPress={() => setRememberMe((value) => !value)}
          />
          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => router.push('/forgot-password')}
            style={styles.linkButton}>
            <AppText color="primary" variant="link">Quên mật khẩu?</AppText>
          </Pressable>
        </View>

        <AuthPrimaryButton
          disabled={!form.formState.isValid || isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(submit)}>
          {isSubmitting ? 'Đang đăng nhập' : 'Đăng nhập'}
        </AuthPrimaryButton>

        <View style={styles.registerRow}>
          <AppText color="mutedForeground" variant="caption">Chưa có tài khoản?</AppText>
          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => router.push('/register')}
            style={styles.linkButton}>
            <AppText color="primary" variant="link">Đăng ký ngay</AppText>
          </Pressable>
        </View>
      </AuthCard>
    </>
  );
}

const styles = StyleSheet.create({
  feedback: { borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  fields: { gap: spacing.sm },
  options: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  linkButton: { justifyContent: 'center', minHeight: 44 },
  registerRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
});
