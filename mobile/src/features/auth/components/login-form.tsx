import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Fingerprint } from 'lucide-react-native';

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
import { useLogin } from '@/features/auth/hooks/use-login';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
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
  password: 'TestClient123@',
  phoneNumber: '0900000004',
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
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const passwordRef = useRef<TextInput>(null);
  const [rememberMe, setRememberMe] = useState(false);
  const schema = useMemo(() => createLoginSchema(t), [t]);
  const form = useForm<LoginFormValues, unknown, LoginSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    void form.trigger();
  }, [form]);

  const [biometricEnabled, setBiometricEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    biometricAuth.getStatus().then((status) => {
      if (active) setBiometricEnabled(status.enabled);
    }).catch(() => {
      if (active) setBiometricEnabled(false);
    });
    return () => { active = false; };
  }, []);

  async function offerBiometricLogin(session: Awaited<ReturnType<typeof login.mutateAsync>>) {
    const status = await biometricAuth.getStatus();
    if (!status.available || status.enabled) return;
    Alert.alert(
      'Bật đăng nhập sinh trắc học?',
      'Bạn có thể dùng vân tay hoặc khuôn mặt để đăng nhập nhanh ở những lần sau.',
      [
        { style: 'cancel', text: 'Để sau' },
        {
          onPress: () => {
            void biometricAuth.enable(session).then((enabled) => {
              setBiometricEnabled(enabled);
            });
          },
          text: 'Bật',
        },
      ],
    );
  }

  async function loginWithBiometrics() {
    form.clearErrors('root');
    try {
      const session = await biometricAuth.login();
      if (!session) {
        form.setError('root', { message: 'Không thể đăng nhập bằng sinh trắc học. Vui lòng đăng nhập bằng mật khẩu.' });
        return;
      }
      setAuthenticatedSession(session);
      router.replace('/home');
    } catch (error) {
      form.setError('root', { message: getLoginError(error) });
    }
  }

  async function submit(values: LoginSubmitValues) {
    form.clearErrors('root');
    try {
      const session = await login.mutateAsync(values);
      void offerBiometricLogin(session);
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
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label="Số điện thoại"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="0900 000 000"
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

        {biometricEnabled ? (
          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={loginWithBiometrics}
            style={[styles.biometricButton, { backgroundColor: theme.input, borderColor: theme.border }]}
          >
            <View style={{ backgroundColor: '#EFF6FF', borderRadius: 8, padding: 6 }}>
              <Fingerprint color="#2563EB" size={18} />
            </View>
            <AppText style={{ color: theme.primary, fontWeight: '600', fontSize: 13 }} variant="link">
              Đăng nhập bằng Vân tay / Face ID
            </AppText>
          </Pressable>
        ) : null}

        <View style={styles.registerRow}>
          <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">Chưa có tài khoản?</AppText>
          <Pressable
            accessibilityRole="link"
            hitSlop={10}
            onPress={() => router.push('/register')}
            style={styles.linkButton}>
            <AppText color="primary" style={{ fontSize: 13, fontWeight: '700' }} variant="link">Đăng ký ngay</AppText>
          </Pressable>
        </View>
      </AuthCard>
    </>
  );
}

const styles = StyleSheet.create({
  feedback: { borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  biometricButton: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  fields: { gap: spacing.sm },
  options: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  linkButton: { justifyContent: 'center', minHeight: 44 },
  registerRow: { alignItems: 'center', alignSelf: 'stretch', flexDirection: 'row', gap: 6, justifyContent: 'center', width: '100%', marginTop: 4 },
});
