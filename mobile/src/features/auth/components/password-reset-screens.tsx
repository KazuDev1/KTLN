import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { ArrowLeft, Check, CheckCircle2, KeyRound, LockKeyhole, MessageSquareText, Phone, ShieldCheck } from 'lucide-react-native';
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
  if (!(error instanceof AuthError)) return 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại.';
  if (error.code === 'INVALID_CREDENTIALS') return 'Không tìm thấy tài khoản đang hoạt động với số điện thoại này.';
  if (error.code === 'INVALID_OTP') return 'Mã OTP không chính xác. Vui lòng thử lại.';
  if (error.code === 'VALIDATION_ERROR') return 'Thông tin đặt lại mật khẩu chưa hợp lệ.';
  if (error.code === 'TEST_OTP_DISABLED') return 'OTP thử nghiệm không được bật trong môi trường này.';
  if (error.code === 'PASSWORD_RESET_UNAVAILABLE') return 'Tài khoản chưa sẵn sàng để đặt lại mật khẩu.';
  if (error.code === 'NETWORK_ERROR') return 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng.';
  if (error.code === 'REQUEST_TIMEOUT') return 'Kết nối quá thời gian. Vui lòng thử lại.';
  return 'Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại.';
}

function BackToLogin() {
  const router = useRouter();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityLabel="Quay lại đăng nhập"
      accessibilityRole="button"
      hitSlop={10}
      onPress={() => router.replace('/login')}
      style={styles.backButton}>
      <ArrowLeft color={theme.mutedForeground} size={18} />
      <AppText color="mutedForeground" variant="caption">Quay lại đăng nhập</AppText>
    </Pressable>
  );
}

function ResetSteps({ current }: { current: 1 | 2 }) {
  const theme = useTheme();
  const steps = [
    { icon: Phone, label: 'Số điện thoại' },
    { icon: MessageSquareText, label: 'Xác thực & mật khẩu' },
  ];

  return (
    <View accessibilityLabel={`Bước ${current} trên 2`} style={styles.steps}>
      {steps.map(({ icon: Icon, label }, index) => {
        const active = index + 1 === current;
        const complete = index + 1 < current;
        return (
          <View key={label} style={styles.stepItem}>
            <View style={[styles.stepDot, { backgroundColor: active || complete ? theme.primary : theme.input, borderColor: active || complete ? theme.primary : theme.border }]}>
              {complete ? <Check color={theme.primaryForeground} size={13} strokeWidth={3} /> : <Icon color={active ? theme.primaryForeground : theme.mutedForeground} size={15} />}
            </View>
            <AppText color={active ? 'foreground' : 'mutedForeground'} style={styles.stepLabel} variant="caption">{label}</AppText>
            {index === 0 ? <View style={[styles.stepLine, { backgroundColor: complete ? theme.primary : theme.border }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function Feedback({ message, tone = 'error' }: { message?: string; tone?: 'error' | 'info' }) {
  const theme = useTheme();
  if (!message) return null;
  return (
    <View style={[styles.feedback, { backgroundColor: tone === 'error' ? theme.input : theme.primaryLight, borderColor: tone === 'error' ? theme.destructive : theme.primary }]}>
      <AppText color={tone === 'error' ? 'destructive' : 'primary'} style={styles.feedbackText} variant="caption">{message}</AppText>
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
      <AuthCard>
        <BackToLogin />
        <View style={styles.hero}>
          <View style={styles.heroIconWrap}><KeyRound size={28} /></View>
          <ResetSteps current={1} />
        </View>
        <AuthHeader
          subtitle="Nhập số điện thoại đã đăng ký. Chúng tôi sẽ gửi mã xác thực để bạn tạo mật khẩu mới."
          title="Quên mật khẩu?"
        />
        <Feedback message={form.formState.errors.root?.message} />
        <Controller
          control={form.control}
          name="phoneNumber"
          render={({ field, fieldState }) => (
            <AuthPhoneInput
              autoFocus
              editable={!isSubmitting}
              error={fieldState.error?.message}
              label="Số điện thoại đã đăng ký"
              onBlur={field.onBlur}
              onChangeText={field.onChange}
              onSubmitEditing={form.handleSubmit(submit)}
              placeholder="0900 000 000"
              returnKeyType="done"
              value={field.value}
            />
          )}
        />
        <View style={styles.securityNote}>
          <ShieldCheck size={18} />
          <AppText color="mutedForeground" style={styles.securityCopy} variant="caption">
            Để bảo mật tài khoản, mật khẩu chỉ được thay đổi sau khi xác thực đúng mã OTP.
          </AppText>
        </View>
        <AuthPrimaryButton
          disabled={!form.formState.isValid || isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(submit)}>
          {isSubmitting ? 'Đang gửi mã' : 'Gửi mã xác thực'}
        </AuthPrimaryButton>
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
          <View style={[styles.successIcon, { backgroundColor: theme.success }]}><CheckCircle2 color={theme.primaryForeground} size={30} /></View>
          <AuthHeader subtitle="Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ." title="Đặt lại mật khẩu thành công" />
        </AuthCard>
      </AuthScaffold>
    );
  }

  if (!phoneNumber) {
    return (
      <AuthScaffold>
        <AuthCard>
          <AuthHeader subtitle="Phiên đặt lại mật khẩu đã hết hạn. Vui lòng bắt đầu lại." title="Cần xác thực số điện thoại" />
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
      setResendMessage('Đã gửi lại mã xác thực. Trong môi trường test, sử dụng OTP 123456.');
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
      <AuthCard>
        <BackToLogin />
        <View style={styles.hero}>
          <View style={styles.heroIconWrap}><LockKeyhole size={28} /></View>
          <ResetSteps current={2} />
        </View>
        <AuthHeader
          subtitle={`Nhập mã đã gửi đến ${maskPhoneNumber(verifiedPhoneNumber)} và tạo mật khẩu mới.`}
          title="Đặt lại mật khẩu"
        />
        <Feedback message="Môi trường test: dùng mã OTP 123456." tone="info" />
        <Feedback message={form.formState.errors.root?.message} />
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
                placeholder="Nhập 6 chữ số"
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
                error={fieldState.error?.message}
                label="Mật khẩu mới"
                onBlur={field.onBlur}
                onChangeText={field.onChange}
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                placeholder="Tạo mật khẩu mới"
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
                label="Xác nhận mật khẩu mới"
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
          <Requirement label="Tối thiểu 12 ký tự" met={passwordLengthMet} />
          <Requirement label="Mật khẩu xác nhận trùng khớp" met={passwordMatch} />
        </View>
        <AppText color="mutedForeground" style={styles.resendHint} variant="caption">
          {secondsLeft > 0 ? `Có thể gửi lại mã sau 00:${secondsLeft.toString().padStart(2, '0')}` : 'Bạn chưa nhận được mã?'}
        </AppText>
        <Pressable disabled={secondsLeft > 0 || isSubmitting} onPress={resendOtp} style={styles.resendButton}>
          <AppText color="primary" style={styles.resendText} variant="link">Gửi lại mã OTP</AppText>
        </Pressable>
        <Feedback message={resendMessage} tone="info" />
        <AuthPrimaryButton
          disabled={!form.formState.isValid || isSubmitting}
          loading={isSubmitting}
          onPress={form.handleSubmit(submit)}>
          {isSubmitting ? 'Đang cập nhật mật khẩu' : 'Xác nhận mật khẩu mới'}
        </AuthPrimaryButton>
      </AuthCard>
    </AuthScaffold>
  );
}

function Requirement({ label, met }: { label: string; met: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.requirement}>
      <View style={[styles.requirementDot, { backgroundColor: met ? theme.success : theme.border }]}>
        {met ? <Check color={theme.background} size={10} strokeWidth={3} /> : null}
      </View>
      <AppText color={met ? 'success' : 'mutedForeground'} variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  backButton: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: spacing.xs, minHeight: 32 },
  feedback: { borderRadius: radii.md, borderWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  feedbackText: { textAlign: 'center' },
  fields: { gap: spacing.sm },
  hero: { alignItems: 'center', gap: spacing.md },
  heroIconWrap: { alignItems: 'center', borderRadius: 22, height: 56, justifyContent: 'center', width: 56 },
  requirement: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  requirementDot: { alignItems: 'center', borderRadius: 8, height: 16, justifyContent: 'center', width: 16 },
  requirements: { borderRadius: radii.md, borderWidth: 1, gap: spacing.xs, padding: spacing.sm },
  resendButton: { alignSelf: 'center', justifyContent: 'center', minHeight: 34 },
  resendHint: { marginBottom: -spacing.sm, textAlign: 'center' },
  resendText: { opacity: 1, textAlign: 'center' },
  securityCopy: { flex: 1, lineHeight: 18 },
  securityNote: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.sm },
  stepDot: { alignItems: 'center', borderRadius: 14, borderWidth: 1, height: 28, justifyContent: 'center', width: 28 },
  stepItem: { alignItems: 'center', flex: 1, gap: 5, position: 'relative' },
  stepLabel: { fontSize: 10, textAlign: 'center' },
  stepLine: { height: 1, left: '63%', position: 'absolute', top: 14, width: '74%' },
  steps: { flexDirection: 'row', width: '100%' },
  successCard: { alignItems: 'center' },
  successIcon: { alignItems: 'center', borderRadius: 30, height: 60, justifyContent: 'center', width: 60 },
});
