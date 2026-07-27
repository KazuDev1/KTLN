import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { useToast } from '@/components/ui/toast';
import { authService, REGISTRATION_TEST_OTP } from '@/features/auth/api/auth.api';
import {
  AuthCard,
  AuthHeader,
  AuthPrimaryButton,
  AuthScaffold,
} from '@/features/auth/components/auth-ui';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useRegistrationStore } from '@/features/auth/stores/registration.store';
import { getOtpErrorMessage } from '@/features/auth/utils/otp-error-message';
import { maskPhoneNumber } from '@/features/auth/utils/normalize-phone-number';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 60;

function readParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function formatCountdown(seconds: number) {
  return `00:${Math.max(seconds, 0).toString().padStart(2, '0')}`;
}

function OtpInputs({ digits, disabled, error, onChange }: {
  digits: string[];
  disabled: boolean;
  error: boolean;
  onChange: (next: string[]) => void;
}) {
  const theme = useTheme();
  const refs = useRef<(TextInput | null)[]>([]);

  function updateDigit(index: number, text: string) {
    const incoming = text.replace(/\D/g, '').slice(0, OTP_LENGTH - index);
    const next = [...digits];

    if (!incoming) {
      next[index] = '';
      onChange(next);
      return;
    }

    incoming.split('').forEach((digit, offset) => { next[index + offset] = digit; });
    onChange(next);
    refs.current[Math.min(index + incoming.length, OTP_LENGTH - 1)]?.focus();
  }

  return (
    <View style={styles.otpRow}>
      {digits.map((digit, index) => (
        <TextInput
          ref={(input) => { refs.current[index] = input; }}
          key={`firebase-otp-${index}`}
          accessibilityLabel={`Verification code digit ${index + 1}`}
          autoComplete="sms-otp"
          autoFocus={index === 0}
          editable={!disabled}
          keyboardType="number-pad"
          maxLength={index === 0 ? OTP_LENGTH : 1}
          onChangeText={(text) => updateDigit(index, text)}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Backspace' && !digit && index > 0) refs.current[index - 1]?.focus();
          }}
          placeholder="-"
          placeholderTextColor={theme.mutedForeground}
          style={[styles.otpDigit, { backgroundColor: theme.input, borderColor: error ? theme.destructive : theme.border, color: theme.inputForeground }]}
          textAlign="center"
          value={digit}
        />
      ))}
    </View>
  );
}

export function FirebaseOtpScreen() {
  const router = useRouter();
  const toast = useToast();
  const theme = useTheme();
  const { flow, phone } = useLocalSearchParams<{ flow?: string; phone?: string }>();
  const registrationPhone = useRegistrationStore((state) => state.phoneNumber);
  const registrationDraft = useRegistrationStore((state) => state.registrationDraft);
  const pendingConfirmation = useRegistrationStore((state) => state.pendingConfirmation);
  const clearRegistration = useRegistrationStore((state) => state.clear);
  const setPendingConfirmation = useRegistrationStore((state) => state.setPendingConfirmation);
  const markOtpSent = useRegistrationStore((state) => state.markOtpSent);
  const setOtpError = useRegistrationStore((state) => state.setOtpError);
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const [digits, setDigits] = useState(() => Array.from({ length: OTP_LENGTH }, () => ''));
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [error, setError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [successScale] = useState(() => new Animated.Value(0.8));
  const purpose = readParam(flow) === 'registration' ? 'registration' : 'login';
  const phoneNumber = purpose === 'registration' ? registrationPhone : readParam(phone);
  const code = digits.join('');

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const interval = setInterval(() => setSecondsLeft((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(interval);
  }, [secondsLeft]);

  const activeConfirmation = pendingConfirmation;
  if (!phoneNumber || (purpose === 'registration' && !registrationDraft) || (purpose === 'login' && !activeConfirmation)) {
    return (
      <AuthScaffold>
        <AuthCard>
          <AuthHeader subtitle="Phiên xác thực đã hết hạn. Vui lòng bắt đầu lại." title="Cần xác thực OTP" />
          <AuthPrimaryButton onPress={() => router.replace(purpose === 'registration' ? '/register' : '/login')}>
            Quay lại
          </AuthPrimaryButton>
        </AuthCard>
      </AuthScaffold>
    );
  }
  const verifiedPhoneNumber = phoneNumber;

  async function resend() {
    if (secondsLeft > 0 || isSubmitting) return;
    setError(undefined);
    setIsSubmitting(true);
    try {
      if (purpose === 'registration') {
        await authService.sendRegistrationOtp(verifiedPhoneNumber);
      } else {
        const confirmation = await authService.resendPhoneVerification(verifiedPhoneNumber);
        setPendingConfirmation(confirmation);
      }
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      setSecondsLeft(RESEND_SECONDS);
      markOtpSent(RESEND_SECONDS);
      toast.showSuccess({ message: 'A new verification code was requested.' });
    } catch (requestError) {
      const message = getOtpErrorMessage(requestError);
      setOtpError(message);
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function verify() {
    if (code.length !== OTP_LENGTH || isSubmitting) return;
    if (purpose === 'login' && !activeConfirmation) return;
    setError(undefined);
    setIsSubmitting(true);

    try {
      if (purpose === 'registration') {
        await authService.confirmRegistrationOtp(code);
        if (!registrationDraft) return;
        await authService.completeRegistration({
          ...registrationDraft,
          otpCode: code,
        });
        clearRegistration();
        setSuccess(true);
        Animated.spring(successScale, { friction: 6, toValue: 1, useNativeDriver: true }).start();
        setTimeout(() => router.replace('/register-success'), 420);
        return;
      }

      if (!activeConfirmation) return;
      const { idToken } = await authService.confirmPhoneVerification(activeConfirmation, code);
      const result = await authService.completeFirebaseAuthentication(idToken);
      setSuccess(true);
      Animated.spring(successScale, { friction: 6, toValue: 1, useNativeDriver: true }).start();

      if (result.registrationRequired) {
        setError('Số điện thoại này chưa có tài khoản. Vui lòng đăng ký trước.');
        setSuccess(false);
        return;
      }

      setPendingConfirmation(null);
      setAuthenticatedSession(result.session);
      setTimeout(() => router.replace('/home'), 420);
    } catch (verificationError) {
      setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
      const message = getOtpErrorMessage(verificationError);
      setOtpError(message);
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthScaffold footer={false}>
      {success ? (
        <AuthCard style={styles.successCard}>
          <Animated.View style={[styles.successBadge, { backgroundColor: theme.success, transform: [{ scale: successScale }] }]} />
          <AuthHeader subtitle="Đang chuyển sang bước tiếp theo..." title="Xác thực thành công" />
        </AuthCard>
      ) : (
        <AuthCard>
          <View style={[styles.stepBadge, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <AppText color="primary" variant="caption">BƯỚC 2/2</AppText>
            <AppText color="mutedForeground" variant="caption">Xác thực số điện thoại</AppText>
          </View>
          <AuthHeader
            subtitle={purpose === 'registration'
              ? `Nhập mã OTP thử nghiệm đã gửi đến ${maskPhoneNumber(verifiedPhoneNumber)}.`
              : `Nhập mã xác thực đã gửi đến ${maskPhoneNumber(verifiedPhoneNumber)}.`}
            title="Nhập mã xác thực"
          />
          {purpose === 'registration' ? (
            <View style={[styles.testCode, { backgroundColor: theme.input, borderColor: theme.border }]}>
              <AppText color="mutedForeground" variant="caption">OTP TEST</AppText>
              <AppText color="primary" style={styles.testCodeValue} variant="title">{REGISTRATION_TEST_OTP}</AppText>
            </View>
          ) : null}
          <OtpInputs digits={digits} disabled={isSubmitting} error={Boolean(error)} onChange={setDigits} />
          <AppText color="mutedForeground" style={styles.center} variant="caption">
            {secondsLeft > 0 ? `Có thể gửi lại sau ${formatCountdown(secondsLeft)}` : 'Bạn chưa nhận được mã?'}
          </AppText>
          <ErrorMessage message={error} />
          <AuthPrimaryButton
            disabled={isSubmitting || code.length !== OTP_LENGTH}
            loading={isSubmitting}
            onPress={verify}>
            Xác nhận
          </AuthPrimaryButton>
          <Pressable disabled={isSubmitting || secondsLeft > 0} onPress={resend} style={styles.resendButton}>
            <AppText color="primary" style={styles.center} variant="link">Gửi lại mã OTP</AppText>
          </Pressable>
        </AuthCard>
      )}
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  otpDigit: { borderRadius: radii.md, borderWidth: 1, fontSize: 20, fontWeight: '700', height: 52, width: 44 },
  otpRow: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' },
  successBadge: { borderRadius: 28, height: 56, width: 56 },
  successCard: { alignItems: 'center' },
  stepBadge: { alignItems: 'center', alignSelf: 'center', borderRadius: radii.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: 7 },
  testCode: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, gap: 2, padding: spacing.sm },
  testCodeValue: { letterSpacing: 6 },
  resendButton: { justifyContent: 'center', minHeight: 44 },
});
