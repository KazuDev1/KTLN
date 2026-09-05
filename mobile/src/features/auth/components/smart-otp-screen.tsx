import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Check,
  Copy,
  Info,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react-native';
import * as OTPAuth from 'otpauth';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { useToast } from '@/components/ui/toast';
import { accountSecurityApi, type SecurityStatusResponse } from '@/features/auth/api/account-security.api';
import { smartOtpStorage, type SmartOtpCredentialLocalData } from '@/features/auth/services/smart-otp-storage';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes, typography } from '@/theme/tokens';

function SmartOtpSkeleton() {
  const theme = useTheme();
  const [pulseAnim] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 600, useNativeDriver: true }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  return (
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 24,
        alignItems: 'center',
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ width: '100%', maxWidth: 440, gap: 10 }}>
        {/* Card Skeleton */}
        <View
          style={{
            backgroundColor: theme.input,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            paddingHorizontal: 12,
            paddingTop: 12,
            paddingBottom: 14,
            width: '100%',
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 12 }}>
              <Animated.View style={{ height: 34, width: 34, borderRadius: 10, backgroundColor: theme.border, opacity: pulseAnim }} />
              <View style={{ flex: 1, gap: 4 }}>
                <Animated.View style={{ height: 16, width: 120, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
                <Animated.View style={{ height: 12, width: 180, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
              </View>
            </View>
            <Animated.View style={{ height: 22, width: 84, borderRadius: 12, backgroundColor: theme.border, opacity: pulseAnim }} />
          </View>

          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 16 }} />

          {/* OTP Digits Skeleton Box */}
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Animated.View
                  key={i}
                  style={{
                    backgroundColor: theme.border,
                    borderRadius: 10,
                    height: 50,
                    opacity: pulseAnim,
                    width: 42,
                  }}
                />
              ))}
            </View>
            <Animated.View style={{ backgroundColor: theme.border, borderRadius: 6, height: 14, opacity: pulseAnim, width: 160 }} />
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

export function SmartOtpScreen() {
  const router = useRouter();
  const theme = useTheme();
  const toast = useToast();
  const userId = useAuthStore((state) => state.currentUser?.id);

  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SecurityStatusResponse['smartOtpStatus']>('NOT_CONFIGURED');
  const [localSecret, setLocalSecret] = useState<SmartOtpCredentialLocalData | null>(null);

  const [activationError, setActivationError] = useState<string>();
  const [isActivating, setIsActivating] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDisabling, setIsDisabling] = useState(false);
  const [copied, setCopied] = useState(false);

  // States for ACTIVE / PENDING screen
  const [currentOtp, setCurrentOtp] = useState('');
  const [remainingTime, setRemainingTime] = useState(30);

  const fetchStatus = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    try {
      const apiStatus = await accountSecurityApi.getStatus();
      setStatus(apiStatus.smartOtpStatus);
      const secret = await smartOtpStorage.getSmartOtpSecret(userId);
      setLocalSecret(secret);
    } catch {
      setActivationError('Không thể tải trạng thái Smart OTP. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void fetchStatus();
    }, 0);
    return () => clearTimeout(timeout);
  }, [fetchStatus]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (localSecret && (status === 'ACTIVE' || status === 'PENDING')) {
      const updateTotp = () => {
        const totp = new OTPAuth.TOTP({
          algorithm: localSecret.algorithm || 'SHA1',
          digits: localSecret.digits || 6,
          period: localSecret.period || 30,
          secret: OTPAuth.Secret.fromBase32(localSecret.secret),
        });
        setCurrentOtp(totp.generate());
        const epoch = Math.floor(Date.now() / 1000);
        setRemainingTime((localSecret.period || 30) - (epoch % (localSecret.period || 30)));
      };

      updateTotp();
      interval = setInterval(updateTotp, 1000);
    }
    return () => clearInterval(interval);
  }, [localSecret, status]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchStatus();
      }
    });
    return () => subscription.remove();
  }, [fetchStatus]);

  const handleActivate = async () => {
    setIsActivating(true);
    setActivationError(undefined);
    try {
      const res = await accountSecurityApi.activateSmartOtp();
      const newSecretData = {
        activationId: res.activationId,
        secret: res.secret,
        algorithm: res.algorithm,
        digits: res.digits,
        period: res.period,
      };
      if (!userId) throw new Error('Phiên đăng nhập đã hết hạn.');
      await smartOtpStorage.saveSmartOtpSecret(userId, newSecretData);
      setLocalSecret(newSecretData);
      setStatus('PENDING');
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Lỗi khi kích hoạt Smart OTP');
    } finally {
      setIsActivating(false);
    }
  };

  const handleConfirm = async () => {
    if (!currentOtp || !localSecret?.activationId) return;
    setIsConfirming(true);
    setActivationError(undefined);
    try {
      await accountSecurityApi.confirmSmartOtpActivation(localSecret.activationId, currentOtp);
      setStatus('ACTIVE');
      toast.showSuccess({ message: 'Smart OTP đã được kích hoạt thành công!' });
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Mã OTP không hợp lệ hoặc đã hết hạn.');
    } finally {
      setIsConfirming(false);
    }
  };

  const handleCopyOtp = () => {
    if (!currentOtp) return;
    setCopied(true);
    toast.showSuccess({ message: 'Đã sao chép mã Smart OTP!' });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDisable = async () => {
    Alert.alert(
      'Tắt Smart OTP',
      'Bạn có chắc chắn muốn tắt Smart OTP? Bạn sẽ phải kích hoạt lại nếu muốn sử dụng cho giao dịch sau.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Tắt ngay',
          style: 'destructive',
          onPress: async () => {
            setIsDisabling(true);
            try {
              await accountSecurityApi.disableSmartOtp();
              if (userId) await smartOtpStorage.removeSmartOtpSecret(userId);
              setLocalSecret(null);
              setStatus('NOT_CONFIGURED');
              toast.showSuccess({ message: 'Đã tắt Smart OTP.' });
            } catch (err) {
              Alert.alert('Lỗi', err instanceof Error ? err.message : 'Không thể tắt Smart OTP lúc này.');
            } finally {
              setIsDisabling(false);
            }
          },
        },
      ],
    );
  };

  const handleReset = async () => {
    if (!userId) return;
    setIsDisabling(true);
    setActivationError(undefined);
    try {
      await accountSecurityApi.disableSmartOtp();
      await smartOtpStorage.removeSmartOtpSecret(userId);
      setLocalSecret(null);
      setStatus('NOT_CONFIGURED');
      const res = await accountSecurityApi.activateSmartOtp();
      const newSecretData = {
        activationId: res.activationId,
        secret: res.secret,
        algorithm: res.algorithm,
        digits: res.digits,
        period: res.period,
      };
      await smartOtpStorage.saveSmartOtpSecret(userId, newSecretData);
      setLocalSecret(newSecretData);
      setStatus('PENDING');
    } catch (err) {
      setActivationError(err instanceof Error ? err.message : 'Không thể thiết lập lại Smart OTP.');
    } finally {
      setIsDisabling(false);
    }
  };

  // 1. Loading State (Data-Only Skeleton Matching ProfileScreen)
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Bảo vệ giao dịch an toàn tuyệt đối"
          title="Smart OTP"
        />
        <SmartOtpSkeleton />
      </View>
    );
  }

  // 2. Active but secret missing (Re-configuration needed)
  if (status === 'ACTIVE' && !localSecret) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Quản lý phương thức xác thực"
          title="Smart OTP"
        />
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 24,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 10 }}>
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: `${theme.destructive}40`,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 14,
                paddingVertical: 18,
                alignItems: 'center',
                gap: 12,
              }}
            >
              <View style={{ backgroundColor: '#FEF2F2', borderRadius: 16, padding: 12 }}>
                <ShieldAlert color={theme.destructive} size={36} />
              </View>
              <AppText style={{ textAlign: 'center', fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                Cần thiết lập lại Smart OTP
              </AppText>
              <AppText color="mutedForeground" style={{ textAlign: 'center', fontSize: typography.fontSize.sm, lineHeight: 20 }} variant="caption">
                Smart OTP đang được bật trên hệ thống nhưng khóa xác thực cục bộ không có trên thiết bị này. Vui lòng ấn nút bên dưới để thiết lập lại.
              </AppText>

              <AppButton
                loading={isDisabling}
                onPress={() => void handleReset()}
                style={{ width: '100%', marginTop: 6 }}
              >
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <AppText style={{ color: '#FFFFFF', fontWeight: '600', fontSize: typography.fontSize.base }} variant="bodyStrong">
                    Thiết lập lại Smart OTP
                  </AppText>
                  <RefreshCw color="#FFFFFF" size={iconSizes.lg} />
                </View>
              </AppButton>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // 3. Not Configured / Disabled
  if (status === 'NOT_CONFIGURED' || status === 'DISABLED' || (!localSecret?.activationId && status === 'PENDING')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Bảo vệ giao dịch an toàn tuyệt đối"
          title="Smart OTP"
        />
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 24,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 10 }}>
            {/* Card 1: Giới thiệu & Lợi ích kích hoạt */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 6,
                width: '100%',
              }}
            >
              {/* Header Row */}
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 6 }}>
                    <ShieldCheck color="#2563EB" size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                      Kích hoạt Smart OTP
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                      Phương thức xác thực giao dịch cao cấp
                    </AppText>
                  </View>
                </View>

                {/* Status Badge: Chưa kích hoạt */}
                <View
                  style={{
                    backgroundColor: '#9CA3AF18',
                    borderColor: '#9CA3AF',
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <AppText style={{ color: '#6B7280', fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                    Chưa kích hoạt
                  </AppText>
                </View>
              </View>

              {/* Solid Separator */}
              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 4 }} />

              {/* Benefits List with Dashed Separators */}
              <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Zap color="#2563EB" size={iconSizes.lg} />
                <AppText color="foreground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                  Tạo mã OTP tức thì, không phụ thuộc sóng di động SMS
                </AppText>
              </View>
              <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />

              <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Lock color={theme.success} size={iconSizes.lg} />
                <AppText color="foreground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                  Mã hóa chuẩn cao cấp TOTP RFC 6238 bảo mật cao
                </AppText>
              </View>
              <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />

              <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Smartphone color="#2563EB" size={iconSizes.lg} />
                <AppText color="foreground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                  Khóa xác thực gắn liền duy nhất với thiết bị chính chủ
                </AppText>
              </View>
            </View>

            <ErrorMessage message={activationError} />

            {/* CTA Button */}
            <AppButton
              disabled={isActivating}
              loading={isActivating}
              onPress={() => void handleActivate()}
              style={{
                borderRadius: 14,
                minHeight: 48,
                width: '100%',
                marginTop: 4,
              }}
              textStyle={{ fontSize: typography.fontSize.sm, fontWeight: '700' }}
            >
              Kích hoạt Smart OTP ngay
            </AppButton>

            {/* Security Note */}
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 4, marginTop: 4 }}>
              <Info color={theme.mutedForeground} size={15} style={{ marginTop: 2 }} />
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, flex: 1, lineHeight: 17 }} variant="caption">
                Thông tin xác thực được mã hóa an toàn và chỉ lưu trữ trên bộ nhớ bảo mật thiết bị của bạn.
              </AppText>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // 4. Pending Confirmation
  if (status === 'PENDING' && localSecret?.activationId) {
    const digits = currentOtp ? currentOtp.split('') : ['-', '-', '-', '-', '-', '-'];
    const period = localSecret.period || 30;
    const progressPercent = (remainingTime / period) * 100;

    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Bước cuối: Xác nhận kích hoạt"
          title="Smart OTP"
        />
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 24,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 10 }}>
            {/* Card: Mã OTP Xác nhận */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 14,
                width: '100%',
              }}
            >
              {/* Header Row */}
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 6 }}>
                    <KeyRound color="#2563EB" size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                      Mã OTP Xác nhận
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                      Nhập mã bên dưới để kích hoạt Smart OTP
                    </AppText>
                  </View>
                </View>

                {/* Status Badge: Đang chờ */}
                <View
                  style={{
                    backgroundColor: `${theme.warning}18`,
                    borderColor: theme.warning,
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <AppText style={{ color: theme.warning, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                    Đang chờ duyệt
                  </AppText>
                </View>
              </View>

              {/* Solid Separator */}
              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 14 }} />

              {/* Digits Row */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 8 }}>
                {digits.map((digit, idx) => (
                  <React.Fragment key={idx}>
                    <View
                      style={{
                        width: 42,
                        height: 52,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: `${theme.primary}50`,
                        backgroundColor: theme.background,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginHorizontal: 3,
                      }}
                    >
                      <AppText style={{ fontSize: 24, fontWeight: '800', color: theme.primary }}>{digit}</AppText>
                    </View>
                    {idx === 2 ? <View style={{ width: 6, height: 2, backgroundColor: theme.border, marginHorizontal: 3 }} /> : null}
                  </React.Fragment>
                ))}
              </View>

              {/* Timer Bar */}
              <View style={{ width: '100%', marginTop: 14, gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                    Mã tự đổi sau
                  </AppText>
                  <AppText style={{ color: theme.primary, fontSize: typography.fontSize.xs, fontWeight: '700' }}>
                    {remainingTime}s
                  </AppText>
                </View>
                <View style={{ height: 6, width: '100%', backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${progressPercent}%`, backgroundColor: theme.primary, borderRadius: 3 }} />
                </View>
              </View>
            </View>

            <ErrorMessage message={activationError} />

            <AppButton
              disabled={isConfirming}
              loading={isConfirming}
              onPress={() => void handleConfirm()}
              style={{ borderRadius: 14, minHeight: 48, width: '100%', marginTop: 4 }}
              textStyle={{ fontSize: typography.fontSize.sm, fontWeight: '700' }}
            >
              Xác nhận kích hoạt
            </AppButton>
          </View>
        </ScrollView>
      </View>
    );
  }

  // 5. Active Screen
  const otpDigits = currentOtp ? currentOtp.split('') : ['-', '-', '-', '-', '-', '-'];
  const period = localSecret?.period || 30;
  const progressPercent = (remainingTime / period) * 100;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle="Mã xác thực giao dịch an toàn"
        title="Smart OTP"
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 10 }}>
          {/* Card 1: Mã Smart OTP hiện tại */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: 14,
              width: '100%',
            }}
          >
            {/* Card Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <ShieldCheck color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Smart OTP
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    Mã xác thực 6 chữ số
                  </AppText>
                </View>
              </View>

              {/* Status Badge: Đã xác thực / Đã kích hoạt */}
              <View
                style={{
                  backgroundColor: `${theme.success}18`,
                  borderColor: theme.success,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <AppText style={{ color: theme.success, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                  Đã kích hoạt
                </AppText>
              </View>
            </View>

            {/* Solid Separator */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 14 }} />

            {/* Sub-header with Copy Button */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                MÃ XÁC THỰC HIỆN TẠI
              </AppText>
              <Pressable
                accessibilityLabel="Sao chép mã Smart OTP"
                hitSlop={8}
                onPress={handleCopyOtp}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: `${theme.primary}12`,
                  borderColor: `${theme.primary}30`,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                  borderRadius: 12,
                  opacity: pressed ? 0.75 : 1,
                })}
              >
                {copied ? (
                  <>
                    <Check color={theme.success} size={14} />
                    <AppText style={{ color: theme.success, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                      Đã sao chép
                    </AppText>
                  </>
                ) : (
                  <>
                    <Copy color={theme.primary} size={14} />
                    <AppText style={{ color: theme.primary, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                      Sao chép
                    </AppText>
                  </>
                )}
              </Pressable>
            </View>

            {/* 6 Digit Boxes Container */}
            <View
              style={{
                backgroundColor: `${theme.primary}0B`,
                borderColor: `${theme.primary}20`,
                borderRadius: 14,
                borderWidth: 1,
                paddingVertical: 14,
                paddingHorizontal: 8,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
                {otpDigits.map((digit, idx) => (
                  <React.Fragment key={idx}>
                    <View
                      style={{
                        width: 42,
                        height: 52,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: `${theme.primary}45`,
                        backgroundColor: theme.background,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginHorizontal: 3,
                      }}
                    >
                      <AppText style={{ fontSize: 24, fontWeight: '800', color: theme.primary }}>{digit}</AppText>
                    </View>
                    {idx === 2 ? <View style={{ width: 6, height: 2, backgroundColor: theme.border, marginHorizontal: 3 }} /> : null}
                  </React.Fragment>
                ))}
              </View>

              {/* Timer Progress inside OTP container */}
              <View style={{ width: '100%', marginTop: 14, paddingHorizontal: 4, gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                    Tự động đổi mã sau
                  </AppText>
                  <AppText style={{ color: theme.primary, fontSize: typography.fontSize.xs, fontWeight: '700' }}>
                    {remainingTime}s
                  </AppText>
                </View>
                <View style={{ height: 5, width: '100%', backgroundColor: theme.border, borderRadius: 3, overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${progressPercent}%`, backgroundColor: theme.primary, borderRadius: 3 }} />
                </View>
              </View>
            </View>
          </View>

          {/* Card 2: Trạng thái & Thông tin bảo mật */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: 6,
              width: '100%',
            }}
          >
            {/* Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <Lock color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin bảo mật
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    Khóa mã hóa TOTP RFC 6238
                  </AppText>
                </View>
              </View>
            </View>

            {/* Solid Separator */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 4 }} />

            {/* Rows */}
            <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Zap color="#2563EB" size={iconSizes.lg} />
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                Tự động sinh mã trực tiếp trên thiết bị này
              </AppText>
            </View>
            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />

            <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ShieldCheck color={theme.success} size={iconSizes.lg} />
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                Bảo vệ 100% các giao dịch Chuyển tiền & Đầu tư
              </AppText>
            </View>
            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />

            <View style={{ paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Smartphone color="#2563EB" size={iconSizes.lg} />
              <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm, flex: 1 }} variant="body">
                Khóa xác thực được mã hóa an toàn trên thiết bị chính chủ
              </AppText>
            </View>
          </View>

          {/* Action Button: Tắt Smart OTP (Matching ProfileScreen Logout Button) */}
          <AppButton
            disabled={isDisabling}
            loading={isDisabling}
            onPress={() => void handleDisable()}
            style={{ width: '100%', marginTop: 4 }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <AppText style={{ color: '#FFFFFF', fontWeight: '600', fontSize: typography.fontSize.base }} variant="bodyStrong">
                Tắt Smart OTP
              </AppText>
              <ShieldAlert color="#FFFFFF" size={iconSizes.lg} />
            </View>
          </AppButton>
        </View>
      </ScrollView>
    </View>
  );
}
