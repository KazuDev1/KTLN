import { CheckCircle2, IdCard, ScanFace, ShieldCheck, Upload } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AppScreen, InfoCard, ListRow, StatusBadge } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { PasswordInput } from '@/components/ui/password-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { AppLogo } from '@/components/common/app-logo';
import { KeyboardAvoidingContainer } from '@/components/layouts/keyboard-avoiding-container';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { useToast } from '@/components/ui/toast';
import { MOCK_AUTH_PHONE_E164, MOCK_OTP } from '@/features/auth/constants/mock-auth';
import { authService } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { AuthError, AuthSession } from '@/features/auth/types/auth.types';
import { maskPhoneNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';
import { useTheme } from '@/hooks/use-theme';
import { maxFormWidth, radii, spacing } from '@/theme/tokens';

const OTP_LENGTH = 6;
const OTP_DURATION_SECONDS = 5 * 60;

function resolveSearchParam(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function formatCountdown(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
}

function AuthFlowShell({ children }: { children: ReactNode }) {
  const theme = useTheme();

  return (
    <ScreenContainer>
      <View style={[styles.authBackground, { backgroundColor: theme.background }]}>
        <View style={[styles.glow, { backgroundColor: theme.primary }]} />
        <KeyboardAvoidingContainer contentContainerStyle={styles.authScroll}>
          <View style={styles.authPage}>
            <View style={styles.logo}>
              <AppLogo />
            </View>
            <View style={styles.authForm}>{children}</View>
          </View>
        </KeyboardAvoidingContainer>
      </View>
    </ScreenContainer>
  );
}

function OtpInputs({
  digits,
  disabled,
  error,
  onChange,
}: {
  digits: string[];
  disabled?: boolean;
  error?: boolean;
  onChange: (nextDigits: string[]) => void;
}) {
  const theme = useTheme();
  const refs = useRef<(TextInput | null)[]>([]);

  function focusIndex(index: number) {
    refs.current[index]?.focus();
  }

  function updateDigit(index: number, value: string) {
    const numeric = value.replace(/\D/g, '');

    if (!numeric) {
      const next = [...digits];
      next[index] = '';
      onChange(next);
      return;
    }

    if (numeric.length > 1) {
      const next = [...digits];
      const chars = numeric.slice(0, OTP_LENGTH - index).split('');

      chars.forEach((digit, offset) => {
        next[index + offset] = digit;
      });

      onChange(next);
      const nextIndex = Math.min(index + chars.length, OTP_LENGTH - 1);
      if (nextIndex < OTP_LENGTH - 1 || next[nextIndex]) {
        focusIndex(Math.min(index + chars.length, OTP_LENGTH - 1));
      }
      return;
    }

    const next = [...digits];
    next[index] = numeric;
    onChange(next);

    if (index < OTP_LENGTH - 1) {
      focusIndex(index + 1);
    }
  }

  return (
    <View style={styles.otpRow}>
      {digits.map((digit, index) => (
        <TextInput
          ref={(ref) => {
            refs.current[index] = ref;
          }}
          key={`otp-digit-${index}`}
          accessibilityLabel={`OTP digit ${index + 1}`}
          autoCapitalize="none"
          autoComplete="sms-otp"
          autoCorrect={false}
          editable={!disabled}
          keyboardType="number-pad"
          maxLength={1}
          onChangeText={(value) => updateDigit(index, value)}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Backspace' && !digit && index > 0) {
              const next = [...digits];
              next[index - 1] = '';
              onChange(next);
              focusIndex(index - 1);
            }
          }}
          placeholder="•"
          placeholderTextColor={theme.mutedForeground}
          selectionColor={theme.focusRing}
          style={[
            styles.otpDigit,
            {
              backgroundColor: theme.input,
              borderColor: error ? theme.destructive : theme.border,
              color: theme.inputForeground,
            },
          ]}
          textAlign="center"
          value={digit}
          autoFocus={index === 0}
        />
      ))}
    </View>
  );
}

export function ForgotPasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit() {
    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    setError(undefined);
    setIsSubmitting(true);

    try {
      await authService.requestPasswordReset(normalizedPhone);
      toast.showSuccess({ message: 'Mã OTP đã được gửi qua SMS.' });
      router.push(`/otp-verification?flow=reset&phone=${encodeURIComponent(normalizedPhone)}`);
    } catch (err) {
      setError(err instanceof AuthError && err.code === 'INVALID_CREDENTIALS' ? 'Số điện thoại hoặc mật khẩu không đúng.' : 'Không thể gửi mã OTP. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthFlowShell>
      <InfoCard>
        <AppText variant="display">Quên mật khẩu</AppText>
        <AppText color="mutedForeground" variant="body">
          Nhập số điện thoại đã đăng ký để nhận mã xác thực qua SMS.
        </AppText>
        <PhoneInput
          autoComplete="tel"
          label="Số điện thoại"
          onChangeText={setPhoneNumber}
          placeholder="039 961 4016"
          value={phoneNumber}
        />
        <ErrorMessage message={error} />
        <AppButton disabled={isSubmitting || !phoneNumber.trim()} loading={isSubmitting} onPress={handleSubmit}>
          Gửi mã OTP
        </AppButton>
        <Pressable onPress={() => router.replace('/login')}>
          <AppText color="primary" style={styles.center} variant="link">
            Quay lại đăng nhập
          </AppText>
        </Pressable>
      </InfoCard>
    </AuthFlowShell>
  );
}

export function OtpVerificationScreen() {
  const router = useRouter();
  const toast = useToast();
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const { flow, phone } = useLocalSearchParams<{ flow?: string; phone?: string }>();
  const phoneNumber = normalizePhoneNumber(resolveSearchParam(phone) ?? MOCK_AUTH_PHONE_E164);
  const purpose = resolveSearchParam(flow) === 'register' ? 'register' : 'reset';

  return (
    <AuthFlowShell>
      <OtpVerificationCard
        key={`${purpose}-${phoneNumber}`}
        phoneNumber={phoneNumber}
        purpose={purpose}
        router={router}
        setAuthenticatedSession={setAuthenticatedSession}
        toast={toast}
      />
    </AuthFlowShell>
  );
}

function OtpVerificationCard({
  phoneNumber,
  purpose,
  router,
  setAuthenticatedSession,
  toast,
}: {
  phoneNumber: string;
  purpose: 'register' | 'reset';
  router: ReturnType<typeof useRouter>;
  setAuthenticatedSession: (session: AuthSession) => void;
  toast: ReturnType<typeof useToast>;
}) {
  const [digits, setDigits] = useState<string[]>(() => Array.from({ length: OTP_LENGTH }, () => ''));
  const [secondsLeft, setSecondsLeft] = useState(OTP_DURATION_SECONDS);
  const [error, setError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const maskedPhone = maskPhoneNumber(phoneNumber);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((current) => Math.max(current - 1, 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  const otp = digits.join('');
  const isExpired = secondsLeft === 0;

  async function resendOtp() {
    setError(undefined);
    setDigits(Array.from({ length: OTP_LENGTH }, () => ''));
    setSecondsLeft(OTP_DURATION_SECONDS);

    try {
      if (purpose === 'reset') {
        await authService.requestPasswordReset(phoneNumber);
      }

      toast.showSuccess({ message: 'Mã OTP đã được gửi lại qua SMS.' });
    } catch (err) {
      setError(err instanceof AuthError && err.code === 'INVALID_CREDENTIALS' ? 'Số điện thoại hoặc mật khẩu không đúng.' : 'Không thể gửi lại mã OTP.');
    }
  }

  async function verifyOtp() {
    setError(undefined);
    setIsSubmitting(true);

    try {
      const session = await authService.verifyOtp(phoneNumber, otp);

      if (purpose === 'register') {
        if (session) {
          setAuthenticatedSession(session);
        }
        toast.showSuccess({ message: 'Đăng ký thành công.' });
        router.replace('/home');
        return;
      }

      router.replace(`/reset-password?phone=${encodeURIComponent(phoneNumber)}`);
    } catch (err) {
      if (err instanceof AuthError && err.code === 'INVALID_OTP') {
        setError('Mã OTP không đúng.');
      } else if (err instanceof AuthError && err.code === 'OTP_EXPIRED') {
        setError('Mã OTP đã hết hạn. Vui lòng gửi lại mã mới.');
      } else {
        setError('Không thể xác nhận OTP. Vui lòng thử lại.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <InfoCard>
      <AppText variant="display">Xác nhận mã OTP</AppText>
      <AppText color="mutedForeground" variant="body">
        Mã OTP đã được gửi qua SMS đến số điện thoại {maskedPhone}.
      </AppText>
      <AppText color="mutedForeground" variant="caption">
        Mã mặc định: {MOCK_OTP}
      </AppText>
      <OtpInputs digits={digits} disabled={isSubmitting} error={Boolean(error)} onChange={setDigits} />
      <AppText color={isExpired ? 'destructive' : 'mutedForeground'} style={styles.center} variant="caption">
        {isExpired ? 'Mã OTP đã hết hạn.' : `Còn hiệu lực trong ${formatCountdown(secondsLeft)}`}
      </AppText>
      <ErrorMessage message={error} />
      <AppButton disabled={isSubmitting || otp.length !== OTP_LENGTH || isExpired} loading={isSubmitting} onPress={verifyOtp}>
        Xác nhận OTP
      </AppButton>
      <Pressable disabled={isSubmitting} onPress={resendOtp}>
        <AppText color="primary" style={styles.center} variant="link">
          Gửi lại mã OTP
        </AppText>
      </Pressable>
    </InfoCard>
  );
}

export function ResetPasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const phoneNumber = normalizePhoneNumber(resolveSearchParam(phone) ?? MOCK_AUTH_PHONE_E164);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const valid = password.length >= 6 && password === confirm;

  async function handleReset() {
    setError(undefined);
    setIsSubmitting(true);

    try {
      await authService.resetPassword(phoneNumber, password);
      toast.showSuccess({ message: 'Mật khẩu đã được cập nhật.' });
      router.replace('/login');
    } catch (err) {
      if (err instanceof AuthError && err.code === 'RESET_NOT_VERIFIED') {
        setError('Vui lòng xác nhận OTP trước khi đặt lại mật khẩu.');
      } else {
        setError('Không thể cập nhật mật khẩu. Vui lòng thử lại.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthFlowShell>
      <InfoCard>
        <AppText variant="display">Đặt lại mật khẩu</AppText>
        <AppText color="mutedForeground" variant="body">
          Tạo mật khẩu mới cho số điện thoại {maskPhoneNumber(phoneNumber)}.
        </AppText>
        <PasswordInput label="Mật khẩu mới" onChangeText={setPassword} placeholder="Tạo mật khẩu mới" value={password} />
        <PasswordInput
          label="Xác nhận mật khẩu"
          onChangeText={setConfirm}
          placeholder="Nhập lại mật khẩu"
          value={confirm}
        />
        <ErrorMessage message={error} />
        <AppButton disabled={!valid || isSubmitting} loading={isSubmitting} onPress={handleReset}>
          Cập nhật mật khẩu
        </AppButton>
      </InfoCard>
    </AuthFlowShell>
  );
}

export function IdentityIntroScreen() {
  const router = useRouter();

  return (
    <AppScreen backHref="/home" title="Xác minh danh tính" subtitle="Bảo vệ tài khoản và mở khóa đầy đủ tính năng">
      <InfoCard>
        <ShieldCheck size={34} />
        <AppText variant="title">Tại sao cần xác minh?</AppText>
        <AppText color="mutedForeground" variant="body">
          Xác minh danh tính giúp bảo vệ tài khoản, tuân thủ quy định và tạo niềm tin cho hoạt động vay và đầu tư.
        </AppText>
      </InfoCard>
      <InfoCard>
        <ListRow icon={IdCard} subtitle="CCCD còn hiệu lực" title="Giấy tờ được chấp nhận" />
        <ListRow icon={ScanFace} subtitle="Ảnh chụp khuôn mặt rõ nét" title="Xác thực khuôn mặt" />
        <ListRow icon={ShieldCheck} subtitle="Thông tin được mã hóa và bảo mật" title="Bảo vệ dữ liệu" />
      </InfoCard>
      <AppButton onPress={() => router.push('/identity-verification')}>Bắt đầu xác minh</AppButton>
    </AppScreen>
  );
}

export function IdentityVerificationScreen() {
  const router = useRouter();
  const [name, setName] = useState('Nguyễn Minh Khang');
  const [idNumber, setIdNumber] = useState('');
  const valid = name.trim().length > 1 && idNumber.length >= 9;

  return (
    <AppScreen backHref="/identity-intro" title="Thông tin xác minh" subtitle="Bước 1/2 · Thông tin cá nhân và giấy tờ">
      <InfoCard>
        <AppInput label="Họ và tên" onChangeText={setName} value={name} />
        <AppInput inputMode="numeric" keyboardType="numeric" label="Số căn cước công dân" onChangeText={setIdNumber} placeholder="Nhập 12 chữ số" value={idNumber} />
        <AppInput label="Ngày sinh" placeholder="DD/MM/YYYY" />
        <AppInput label="Địa chỉ thường trú" placeholder="Số nhà, phường/xã, tỉnh/thành" />
      </InfoCard>
      <InfoCard>
        <ListRow icon={Upload} subtitle="JPG, PNG, tối đa 10MB" title="Mặt trước CCCD" value="Tải lên" />
        <ListRow icon={Upload} subtitle="JPG, PNG, tối đa 10MB" title="Mặt sau CCCD" value="Tải lên" />
        <ListRow icon={ScanFace} subtitle="Đặt khuôn mặt trong khung hình" title="Ảnh chân dung" value="Chụp ảnh" />
      </InfoCard>
      <AppButton disabled={!valid} onPress={() => router.push('/identity-result')}>
        Gửi thông tin xác minh
      </AppButton>
    </AppScreen>
  );
}

export function IdentityResultScreen() {
  const router = useRouter();
  const theme = useTheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <AppScreen title="Kết quả xác minh">
      <InfoCard style={styles.result}>
        <CheckCircle2 color={theme.success} size={46} />
        <AppText variant="title">Hồ sơ đã được duyệt</AppText>
        <AppText color="mutedForeground" style={styles.center} variant="body">
          Danh tính của bạn đã được xác minh. Bạn có thể sử dụng đầy đủ tính năng vay và đầu tư.
        </AppText>
        <StatusBadge label="Đã xác minh" tone="success" />
      </InfoCard>
      <AppButton onPress={() => router.replace(isAuthenticated ? '/home' : '/login')}>
        {isAuthenticated ? 'Về trang chủ' : 'Đăng nhập để tiếp tục'}
      </AppButton>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  authBackground: {
    flex: 1,
    overflow: 'hidden',
  },
  glow: {
    borderRadius: 180,
    height: 270,
    opacity: 0.12,
    position: 'absolute',
    right: -85,
    top: -95,
    width: 270,
  },
  authScroll: {
    flexGrow: 1,
  },
  authPage: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    paddingVertical: spacing.xl,
  },
  logo: {
    marginBottom: spacing.xl,
  },
  authForm: {
    alignSelf: 'center',
    maxWidth: maxFormWidth,
    width: '100%',
  },
  center: {
    textAlign: 'center',
  },
  otpRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  otpDigit: {
    borderRadius: radii.md,
    borderWidth: 1,
    fontSize: 20,
    fontWeight: '700',
    height: 52,
    width: 44,
  },
  result: {
    alignItems: 'center',
  },
});
