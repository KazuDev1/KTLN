import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Check, CheckCircle2, LockKeyhole, MessageSquareText, Phone } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import {
  AuthCard,
  AuthHeader,
  AuthInput,
  AuthLoginBrand,
  AuthPasswordInput,
  AuthPhoneInput,
  AuthPrimaryButton,
  AuthScaffold,
} from '@/features/auth/components/auth-ui';
import { authService } from '@/features/auth/api/auth.api';
import {
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  PasswordResetConfirmSubmitValues,
  PasswordResetConfirmValues,
  PasswordResetRequestSubmitValues,
  PasswordResetRequestValues,
} from '@/features/auth/schemas/password-reset.schema';
import { usePasswordResetStore } from '@/features/auth/stores/password-reset.store';
import { AuthError } from '@/features/auth/types/auth.types';
import { maskPhoneNumber } from '@/features/auth/utils/normalize-phone-number';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

const RESEND_SECONDS = 60;

function resetErrorMessage(error: unknown) {
  if (!(error instanceof AuthError)) return 'Không thể xử lý yêu cầu. Vui lòng thử lại.';
  if (error.code === 'INVALID_CREDENTIALS') return 'Số điện thoại chưa đăng ký tài khoản.';
  if (error.code === 'INVALID_OTP') return 'Mã OTP không chính xác.';
  if (error.code === 'VALIDATION_ERROR') return 'Thông tin chưa hợp lệ.';
  if (error.code === 'NETWORK_ERROR') return 'Không thể kết nối máy chủ.';
  if (error.code === 'REQUEST_TIMEOUT') return 'Kết nối quá thời gian. Thử lại sau.';
  return 'Đã có lỗi xảy ra. Vui lòng thử lại.';
}

function ResetSteps({ current }: { current: 1 | 2 }) {
  const theme = useTheme();

  return (
    <View style={styles.stepsRow}>
      <View style={styles.stepBadge}>
        <View style={[styles.stepDot, { backgroundColor: current >= 1 ? theme.primary : theme.input }]}>
          {current > 1 ? (
            <Check color="#FFF" size={11} strokeWidth={3} />
          ) : (
            <Phone color={current === 1 ? '#FFF' : theme.mutedForeground} size={11} />
          )}
        </View>
        <AppText color={current === 1 ? 'primary' : 'mutedForeground'} style={{ fontSize: 12, fontWeight: current === 1 ? '700' : '500' }}>
          1. Số điện thoại
        </AppText>
      </View>

      <View style={[styles.stepDivider, { backgroundColor: current === 2 ? theme.primary : theme.border }]} />

      <View style={styles.stepBadge}>
        <View style={[styles.stepDot, { backgroundColor: current === 2 ? theme.primary : theme.input }]}>
          <LockKeyhole color={current === 2 ? '#FFF' : theme.mutedForeground} size={11} />
        </View>
        <AppText color={current === 2 ? 'primary' : 'mutedForeground'} style={{ fontSize: 12, fontWeight: current === 2 ? '700' : '500' }}>
          2. Đặt lại mật khẩu
        </AppText>
      </View>
    </View>
  );
}

export function PasswordResetRequestScreen() {
  const router = useRouter();
  const setPhoneNumber = usePasswordResetStore((state) => state.setPhoneNumber);
  const schema = useMemo(() => passwordResetRequestSchema, []);
  const form = useForm<PasswordResetRequestValues, unknown, PasswordResetRequestSubmitValues>({
    defaultValues: { phoneNumber: '' },
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  async function submit(values: PasswordResetRequestSubmitValues) {
    form.clearErrors('root');
    try {
      await authService.requestPasswordReset(values.phoneNumber);
      setPhoneNumber(values.phoneNumber);
      router.push('/reset-password');
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error) });
    }
  }

  const isSubmitting = form.formState.isSubmitting;
  return (
    <AuthScaffold>
      <AuthLoginBrand />
      <AuthCard style={styles.cardCompact}>
        <AuthHeader
          align="left"
          subtitle="Nhập số điện thoại đã đăng ký để nhận mã OTP xác thực"
          title="Quên mật khẩu"
        />

        <ResetSteps current={1} />

        <Controller
          control={form.control}
          name="phoneNumber"
          render={({ field, fieldState }) => (
            <AuthPhoneInput
              autoFocus
              editable={!isSubmitting}
              error={fieldState.error?.message || form.formState.errors.root?.message}
              label="Số điện thoại đăng ký"
              onBlur={field.onBlur}
              onChangeText={field.onChange}
              onSubmitEditing={form.handleSubmit(submit)}
              placeholder="0900 000 000"
              returnKeyType="done"
              value={field.value}
            />
          )}
        />

        <AuthPrimaryButton
          disabled={!form.formState.isValid || isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(submit)}>
          {isSubmitting ? 'Đang gửi mã' : 'Tiếp tục'}
        </AuthPrimaryButton>

        <View style={styles.signInRow}>
          <AppText style={{ textAlign: 'center', width: '100%' }}>
            <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
              Đã nhớ mật khẩu?{' '}
            </AppText>
            <AppText
              color="primary"
              onPress={() => router.replace('/login')}
              style={{ fontSize: 13, fontWeight: '700' }}
              variant="link"
            >
              Đăng nhập
            </AppText>
          </AppText>
        </View>
      </AuthCard>
    </AuthScaffold>
  );
}

export function PasswordResetConfirmScreen() {
  const router = useRouter();
  const theme = useTheme();
  const phoneNumber = usePasswordResetStore((state) => state.phoneNumber);
  const clear = usePasswordResetStore((state) => state.clear);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [resendMessage, setResendMessage] = useState<string>();
  const [success, setSuccess] = useState(false);
  const schema = useMemo(() => passwordResetConfirmSchema, []);
  const form = useForm<PasswordResetConfirmValues, unknown, PasswordResetConfirmSubmitValues>({
    defaultValues: { confirmPassword: '', otpCode: '', password: '' },
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const interval = setInterval(() => setSecondsLeft((current) => Math.max(current - 1, 0)), 1000);
    return () => clearInterval(interval);
  }, [secondsLeft]);

  useEffect(() => () => clear(), [clear]);

  if (success) {
    return (
      <AuthScaffold>
        <AuthCard style={styles.successCard}>
          <View style={[styles.successIcon, { backgroundColor: theme.success }]}>
            <CheckCircle2 color="#FFF" size={28} />
          </View>
          <AuthHeader
            subtitle="Đang chuyển về trang đăng nhập..."
            title="Đã đặt lại mật khẩu!"
          />
        </AuthCard>
      </AuthScaffold>
    );
  }

  if (!phoneNumber) {
    return (
      <AuthScaffold>
        <AuthCard style={styles.cardCompact}>
          <AuthHeader subtitle="Phiên xác thực đã hết hạn, vui lòng thử lại." title="Hết hạn xác thực" />
          <AuthPrimaryButton onPress={() => router.replace('/forgot-password')}>Bắt đầu lại</AuthPrimaryButton>
        </AuthCard>
      </AuthScaffold>
    );
  }

  const verifiedPhoneNumber = phoneNumber;

  async function resendOtp() {
    if (secondsLeft > 0 || form.formState.isSubmitting) return;
    form.clearErrors('root');
    try {
      await authService.requestPasswordReset(verifiedPhoneNumber);
      setSecondsLeft(RESEND_SECONDS);
      setResendMessage('Đã gửi lại mã (Test OTP: 123456)');
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error) });
    }
  }

  async function submit(values: PasswordResetConfirmSubmitValues) {
    form.clearErrors('root');
    try {
      await authService.resetPassword({ ...values, phoneNumber: verifiedPhoneNumber });
      clear();
      setSuccess(true);
      setTimeout(() => router.replace('/login'), 1100);
    } catch (error) {
      form.setError('root', { message: resetErrorMessage(error) });
    }
  }

  const isSubmitting = form.formState.isSubmitting;
  const password = form.watch('password');
  const confirmPassword = form.watch('confirmPassword');
  const passwordLengthMet = password.length >= 12;
  const passwordMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <AuthScaffold footer={false}>
      <AuthLoginBrand />
      <AuthCard style={styles.cardCompact}>
        <AuthHeader
          align="left"
          subtitle={`Nhập mã OTP gửi tới ${maskPhoneNumber(verifiedPhoneNumber)} & mật khẩu mới`}
          title="Đặt lại mật khẩu"
        />

        <ResetSteps current={2} />

        <View style={styles.fields}>
          <Controller
            control={form.control}
            name="otpCode"
            render={({ field, fieldState }) => (
              <AuthInput
                autoComplete="sms-otp"
                editable={!isSubmitting}
                error={fieldState.error?.message}
                icon={<MessageSquareText color={theme.mutedForeground} size={18} />}
                inputMode="numeric"
                keyboardType="number-pad"
                label="Mã OTP"
                maxLength={6}
                onBlur={field.onBlur}
                onChangeText={(value) => field.onChange(value.replace(/\D/g, ''))}
                onSubmitEditing={() => passwordRef.current?.focus()}
                placeholder="Nhập 6 chữ số (Test: 123456)"
                returnKeyType="next"
                textContentType="oneTimeCode"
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
                error={fieldState.error?.message || form.formState.errors.root?.message}
                label="Mật khẩu mới"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                placeholder="Nhập tối thiểu 12 ký tự"
                returnKeyType="next"
                value={field.value}
              />
            )}
          />

          <Controller
            control={form.control}
            name="confirmPassword"
            render={({ field, fieldState }) => (
              <AuthPasswordInput
                ref={confirmPasswordRef}
                editable={!isSubmitting}
                error={fieldState.error?.message}
                label="Xác nhận mật khẩu"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={form.handleSubmit(submit)}
                placeholder="Nhập lại mật khẩu mới"
                returnKeyType="done"
                value={field.value}
              />
            )}
          />
        </View>

        <View style={[styles.requirements, { backgroundColor: theme.input, borderColor: theme.border }]}>
          <Requirement label="Ít nhất 12 ký tự" met={passwordLengthMet} />
          <Requirement label="Mật khẩu xác nhận trùng khớp" met={passwordMatch} />
        </View>

        <View style={styles.resendRow}>
          <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
            {secondsLeft > 0 ? `Gửi lại mã sau ${secondsLeft}s` : 'Chưa nhận được mã? '}
          </AppText>
          {secondsLeft <= 0 ? (
            <Pressable disabled={isSubmitting} onPress={resendOtp} style={styles.resendLink}>
              <AppText color="primary" style={{ fontSize: 12, fontWeight: '700' }} variant="link">
                Gửi lại OTP
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {resendMessage ? (
          <AppText color="primary" style={{ textAlign: 'center', fontSize: 11 }} variant="caption">
            {resendMessage}
          </AppText>
        ) : null}

        <AuthPrimaryButton
          disabled={!form.formState.isValid || isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(submit)}>
          {isSubmitting ? 'Đang cập nhật' : 'Xác nhận thay đổi'}
        </AuthPrimaryButton>

        <View style={styles.signInRow}>
          <AppText style={{ textAlign: 'center', width: '100%' }}>
            <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
              Đã nhớ mật khẩu?{' '}
            </AppText>
            <AppText
              color="primary"
              onPress={() => router.replace('/login')}
              style={{ fontSize: 13, fontWeight: '700' }}
              variant="link"
            >
              Đăng nhập
            </AppText>
          </AppText>
        </View>
      </AuthCard>
    </AuthScaffold>
  );
}

function Requirement({ label, met }: { label: string; met: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.requirement}>
      <View style={[styles.requirementDot, { backgroundColor: met ? theme.success : theme.border }]}>
        {met ? <Check color="#FFF" size={9} strokeWidth={3} /> : null}
      </View>
      <AppText color={met ? 'success' : 'mutedForeground'} style={{ fontSize: 11 }} variant="caption">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  cardCompact: { gap: spacing.md, paddingHorizontal: 20, paddingVertical: 20 },
  fields: { gap: spacing.xs },
  requirement: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  requirementDot: { alignItems: 'center', borderRadius: 7, height: 14, justifyContent: 'center', width: 14 },
  requirements: { borderRadius: radii.md, borderWidth: 1, gap: 4, padding: 8, marginTop: -spacing.xs },
  resendLink: { justifyContent: 'center' },
  resendRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center' },
  signInRow: { alignItems: 'center', justifyContent: 'center', minHeight: 36, marginTop: 4, width: '100%' },
  stepBadge: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  stepDivider: { flex: 1, height: 1, marginHorizontal: 8 },
  stepDot: { alignItems: 'center', borderRadius: 10, height: 20, justifyContent: 'center', width: 20 },
  stepsRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  successCard: { alignItems: 'center', gap: spacing.md, paddingVertical: 32 },
  successIcon: { alignItems: 'center', borderRadius: 28, height: 56, justifyContent: 'center', width: 56 },
});
