import React, { useEffect, useState, useCallback } from 'react';
import { View, ScrollView, Alert, AppState, Pressable, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ShieldCheck, ShieldAlert, KeyRound, Loader2, Copy, Check, Lock, Zap, Smartphone, Fingerprint } from 'lucide-react-native';
import * as OTPAuth from 'otpauth';
import { LinearGradient } from 'expo-linear-gradient';

import { useTheme } from '@/hooks/use-theme';
import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { ErrorMessage } from '@/components/ui/error-message';
import { useToast } from '@/components/ui/toast';
import { radii, spacing } from '@/theme/tokens';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { accountSecurityApi, type SecurityStatusResponse } from '@/features/auth/api/account-security.api';
import { smartOtpStorage, type SmartOtpCredentialLocalData } from '@/features/auth/services/smart-otp-storage';
import { useAuthStore } from '@/features/auth/stores/auth.store';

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
    fetchStatus();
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
      ]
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

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }}>
        <Loader2 color={theme.primary} size={32} />
      </View>
    );
  }

  // Active but secret missing
  if (status === 'ACTIVE' && !localSecret) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Quản lý phương thức xác thực"
          title="Smart OTP"
        />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.errorBox, { backgroundColor: `${theme.destructive}0D`, borderColor: `${theme.destructive}30` }]}>
            <ShieldAlert color={theme.destructive} size={48} />
            <AppText style={{ marginTop: 14, textAlign: 'center', fontWeight: '700' }} variant="title">
              Cần thiết lập lại Smart OTP
            </AppText>
            <AppText color="mutedForeground" style={{ marginTop: 6, textAlign: 'center', fontSize: 13, lineHeight: 19 }}>
              Smart OTP đang được bật trên hệ thống nhưng dữ liệu xác thực cục bộ không có trên thiết bị này. Vui lòng thiết lập lại.
            </AppText>
          </View>
          <AppButton
            loading={isDisabling}
            onPress={handleReset}
            style={{ width: '100%', backgroundColor: theme.destructive, marginTop: 24 }}
          >
            Thiết lập lại Smart OTP
          </AppButton>
        </ScrollView>
      </View>
    );
  }

  // Not Configured
  if (status === 'NOT_CONFIGURED' || status === 'DISABLED' || (!localSecret?.activationId && status === 'PENDING')) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Bảo vệ giao dịch an toàn tuyệt đối"
          title="Smart OTP"
        />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Card 1: Quy trình xác thực Smart OTP */}
          <View style={[styles.infoCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <View style={styles.infoCardHeader}>
              <ShieldCheck color={theme.primary} size={18} />
              <AppText variant="bodyStrong">Kích hoạt Smart OTP</AppText>
            </View>
            <AppText color="mutedForeground" style={styles.infoCardDesc} variant="body">
              Phương thức xác thực giao dịch thế hệ mới. Sinh mã trực tiếp trên thiết bị, không phụ thuộc tin nhắn SMS. Chỉ mất khoảng{' '}
              <AppText color="primary" variant="bodyStrong">
                30 giây
              </AppText>
              .
            </AppText>
          </View>

          {/* Card 2: Lợi ích bảo mật */}
          <View style={[styles.infoCard, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <View style={styles.benefitRow}>
              <Zap color={theme.primary} size={16} />
              <AppText style={styles.benefitText} variant="body">
                Tạo mã OTP tức thì, không phụ thuộc sóng di động
              </AppText>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <View style={styles.benefitRow}>
              <Lock color={theme.success} size={16} />
              <AppText style={styles.benefitText} variant="body">
                Mã hóa chuẩn cao cấp TOTP (RFC 6238)
              </AppText>
            </View>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <View style={styles.benefitRow}>
              <Smartphone color={theme.primary} size={16} />
              <AppText style={styles.benefitText} variant="body">
                Khóa bảo mật gắn liền với thiết bị chính chủ
              </AppText>
            </View>
          </View>

          <ErrorMessage message={activationError} />

          {/* CTA Button matching eKYC style */}
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={isActivating}
            onPress={handleActivate}
            style={styles.ctaWrapper}
          >
            <LinearGradient
              colors={[theme.primary, `${theme.primary}E0`]}
              end={{ x: 1, y: 0 }}
              start={{ x: 0, y: 0 }}
              style={styles.ctaGradient}
            >
              {isActivating ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <AppText style={styles.ctaText} variant="bodyStrong">
                  Kích hoạt Smart OTP ngay
                </AppText>
              )}
            </LinearGradient>
          </TouchableOpacity>

          {/* Security note matching eKYC */}
          <View style={styles.securityNote}>
            <ShieldCheck color={theme.mutedForeground} size={16} />
            <AppText color="mutedForeground" style={styles.securityNoteText} variant="caption">
              Thông tin xác thực được mã hóa và bảo mật tuyệt đối trên thiết bị chính chủ của bạn.
            </AppText>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Pending Confirmation
  if (status === 'PENDING' && localSecret?.activationId) {
    const digits = currentOtp ? currentOtp.split('') : ['-', '-', '-', '-', '-', '-'];
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
          subtitle="Bước cuối: Xác nhận kích hoạt"
          title="Smart OTP"
        />
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.statusBadge}>
            <KeyRound color={theme.primary} size={16} />
            <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }} variant="caption">
              Vui lòng nhập mã bên dưới để hoàn tất
            </AppText>
          </View>

          {/* OTP Card */}
          <View style={[styles.otpCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <AppText color="mutedForeground" style={styles.otpCardLabel} variant="caption">
              MÃ SMART OTP XÁC NHẬN
            </AppText>

            {/* Digits Display */}
            <View style={styles.digitsRow}>
              {digits.map((digit, idx) => (
                <React.Fragment key={idx}>
                  <View style={[styles.digitBox, { backgroundColor: theme.input, borderColor: `${theme.primary}30` }]}>
                    <AppText style={styles.digitText}>{digit}</AppText>
                  </View>
                  {idx === 2 ? <View style={styles.digitDivider} /> : null}
                </React.Fragment>
              ))}
            </View>

            {/* Progress Timer */}
            <View style={styles.timerWrapper}>
              <View style={styles.timerHeader}>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Tự đổi mã sau
                </AppText>
                <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                  {remainingTime}s
                </AppText>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.progressBar,
                    {
                      backgroundColor: theme.primary,
                      width: `${(remainingTime / (localSecret.period || 30)) * 100}%`,
                    },
                  ]}
                />
              </View>
            </View>
          </View>

          <ErrorMessage message={activationError} />

          <AppButton
            loading={isConfirming}
            onPress={handleConfirm}
            style={styles.actionBtn}
          >
            Xác nhận kích hoạt
          </AppButton>
        </ScrollView>
      </View>
    );
  }

  // Active Screen
  const otpDigits = currentOtp ? currentOtp.split('') : ['-', '-', '-', '-', '-', '-'];
  const progressPercent = (remainingTime / (localSecret?.period || 30)) * 100;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle="Mã xác thực giao dịch"
        title="Smart OTP"
      />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Status Badge */}
        <View style={[styles.statusBadge, { backgroundColor: `${theme.success}14`, borderColor: `${theme.success}30` }]}>
          <ShieldCheck color={theme.success} size={18} strokeWidth={2.2} />
          <AppText style={{ color: theme.success, fontSize: 13, fontWeight: '700' }} variant="body">
            Đã kích hoạt & Đang bảo vệ
          </AppText>
        </View>

        {/* Centerpiece OTP Display Card */}
        <View style={[styles.otpCard, { backgroundColor: theme.surfaceElevated, borderColor: `${theme.primary}25` }]}>
          <View style={styles.otpCardHeader}>
            <AppText color="mutedForeground" style={styles.otpCardLabel} variant="caption">
              MÃ SMART OTP HIỆN TẠI
            </AppText>
            <Pressable
              hitSlop={8}
              onPress={handleCopyOtp}
              style={[styles.copyBtn, { backgroundColor: `${theme.primary}12` }]}
            >
              {copied ? (
                <>
                  <Check color={theme.success} size={14} />
                  <AppText style={{ color: theme.success, fontSize: 12, fontWeight: '600' }}>Đã chép</AppText>
                </>
              ) : (
                <>
                  <Copy color={theme.primary} size={14} />
                  <AppText style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>Sao chép</AppText>
                </>
              )}
            </Pressable>
          </View>

          {/* 6 Digit Boxes */}
          <View style={styles.digitsRow}>
            {otpDigits.map((digit, idx) => (
              <React.Fragment key={idx}>
                <View style={[styles.digitBox, { backgroundColor: theme.input, borderColor: `${theme.primary}40` }]}>
                  <AppText style={[styles.digitText, { color: theme.primary }]}>{digit}</AppText>
                </View>
                {idx === 2 ? <View style={[styles.digitDivider, { backgroundColor: theme.border }]} /> : null}
              </React.Fragment>
            ))}
          </View>

          {/* Timer Progress */}
          <View style={styles.timerWrapper}>
            <View style={styles.timerHeader}>
              <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                Mã sẽ thay đổi sau
              </AppText>
              <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                {remainingTime} giây
              </AppText>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.progressBar,
                  {
                    backgroundColor: theme.primary,
                    width: `${progressPercent}%`,
                  },
                ]}
              />
            </View>
          </View>
        </View>

        {/* Security Summary Highlights */}
        <View style={[styles.infoCard, { backgroundColor: theme.input, borderColor: theme.border, marginTop: 20 }]}>
          <View style={styles.benefitRow}>
            <Zap color={theme.primary} size={16} />
            <AppText style={styles.benefitText} variant="bodyStrong">
              Mã tự động sinh trực tiếp trên thiết bị này
            </AppText>
          </View>
          <View style={styles.benefitRow}>
            <Lock color={theme.success} size={16} />
            <AppText style={styles.benefitText} variant="bodyStrong">
              Bảo mật tuyệt đối không lo nghẽn mạng SMS
            </AppText>
          </View>
        </View>

        {/* Clean Outline Button to Disable Smart OTP (No Android Elevation Artifacts) */}
        <Pressable
          disabled={isDisabling}
          onPress={handleDisable}
          style={({ pressed }) => [
            styles.disableBtn,
            {
              backgroundColor: `${theme.destructive}0A`,
              borderColor: `${theme.destructive}40`,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          {isDisabling ? (
            <Loader2 color={theme.destructive} size={18} />
          ) : (
            <AppText style={{ color: theme.destructive, fontSize: 14, fontWeight: '700' }} variant="body">
              Tắt Smart OTP
            </AppText>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 12,
  },
  infoCard: {
    borderRadius: 15,
    borderWidth: 1,
    gap: 8,
    padding: 14,
    width: '100%',
  },
  infoCardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  infoCardDesc: {
    lineHeight: 18,
    fontSize: 13,
  },
  benefitRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 4,
  },
  benefitText: {
    flex: 1,
    fontSize: 13,
  },
  divider: {
    height: 1,
    width: '100%',
  },
  ctaWrapper: {
    borderRadius: 13,
    marginTop: 4,
    overflow: 'hidden',
    width: '100%',
  },
  ctaGradient: {
    alignItems: 'center',
    borderRadius: 13,
    flexDirection: 'row',
    height: 48,
    justifyContent: 'center',
    width: '100%',
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    alignSelf: 'center',
  },
  otpCard: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 22,
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
  otpCardHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  otpCardLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  digitsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
  },
  digitBox: {
    width: 40,
    height: 52,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
  },
  digitText: {
    fontSize: 24,
    fontWeight: '800',
  },
  digitDivider: {
    width: 8,
    height: 2,
    marginHorizontal: 4,
  },
  timerWrapper: {
    width: '100%',
    marginTop: 22,
  },
  timerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    borderRadius: 3,
  },
  errorBox: {
    width: '100%',
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.lg,
    alignItems: 'center',
  },
  actionBtn: {
    width: '100%',
    marginTop: 10,
  },
  disableBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },
  securityNote: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  securityNoteText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
});

