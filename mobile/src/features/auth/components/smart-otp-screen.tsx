import { cardLayout, modernBankingColors, typography } from '@/theme/tokens';
import React,{ useCallback, useEffect, useRef, useState } from 'react';
import {
Animated,
AppState,
Pressable,
ScrollView,
StyleSheet,
View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Check, Copy, Lock, ShieldCheck, Smartphone, Zap } from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { useToast } from '@/components/ui/toast';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import {
smartOtpStorage,
type SmartOtpCredentialLocalData,
} from '@/features/auth/services/smart-otp-storage';
import { generateSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { startForegroundPolling } from '@/services/foreground-polling';
import { useAppTheme } from '@/theme/theme-provider';

function SmartOtpSkeleton() {
  const theme = useTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const [pulseAnim] = useState(() => new Animated.Value(0.3));

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.3,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  return (
    <ScrollView
      contentContainerStyle={[styles.skeletonContent, { paddingHorizontal: horizontalPadding }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.contentColumn, styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border, maxWidth: contentMaxWidth }]}>
        <View style={styles.skeletonHeader}>
          <View style={styles.skeletonTitleRow}>
            <Animated.View
              style={[styles.skeletonIcon, { backgroundColor: theme.border, opacity: pulseAnim }]}
            />
            <View style={styles.skeletonTitleText}>
              <Animated.View
                style={[styles.skeletonLine, styles.skeletonLineShort, { backgroundColor: theme.border, opacity: pulseAnim }]}
              />
              <Animated.View
                style={[styles.skeletonLine, styles.skeletonLineLong, { backgroundColor: theme.border, opacity: pulseAnim }]}
              />
            </View>
          </View>
          <Animated.View
            style={[styles.skeletonBadge, { backgroundColor: theme.border, opacity: pulseAnim }]}
          />
        </View>
        <View style={[styles.divider, { borderBottomColor: theme.border }]} />
        <View style={styles.skeletonOtp}>
          <View style={styles.skeletonDigits}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Animated.View
                key={index}
                style={[styles.skeletonDigit, { backgroundColor: theme.border, opacity: pulseAnim }]}
              />
            ))}
          </View>
          <Animated.View
            style={[styles.skeletonLine, styles.skeletonLineMedium, { backgroundColor: theme.border, opacity: pulseAnim }]}
          />
        </View>
      </View>
    </ScrollView>
  );
}

type SmartOtpStatus = 'NOT_ACTIVATED' | 'ACTIVE';

function toLocalCredential(response: {
  secret: string;
  algorithm: string;
  digits: number;
  period: number;
}): SmartOtpCredentialLocalData {
  return {
    algorithm: response.algorithm,
    digits: response.digits,
    period: response.period,
    secret: response.secret,
  };
}

export function SmartOtpScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const toast = useToast();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const syncInFlight = useRef(false);

  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SmartOtpStatus>('NOT_ACTIVATED');
  const [localSecret, setLocalSecret] = useState<SmartOtpCredentialLocalData | null>(null);
  const [activationError, setActivationError] = useState<string>();
  const [isActivating, setIsActivating] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [copied, setCopied] = useState(false);
  const [currentOtp, setCurrentOtp] = useState('');
  const [remainingTime, setRemainingTime] = useState(30);

  const syncStatus = useCallback(async () => {
    if (!userId || syncInFlight.current) {
      setLoading(false);
      return;
    }

    syncInFlight.current = true;
    setLoading(true);
    try {
      const apiStatus = await accountSecurityApi.getStatus();
      if (!apiStatus.enabled) {
        await smartOtpStorage.removeSmartOtpSecret(userId);
        setLocalSecret(null);
        setStatus('NOT_ACTIVATED');
        return;
      }

      const credential = await smartOtpStorage.getSmartOtpSecret(userId);
      setLocalSecret(credential);
      setStatus('ACTIVE');
      setActivationError(undefined);
    } catch (error) {
      setActivationError(
        error instanceof Error
          ? error.message
          : 'Không thể tải trạng thái Smart OTP. Vui lòng thử lại.',
      );
    } finally {
      syncInFlight.current = false;
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void syncStatus();
    }, 0);
    return () => clearTimeout(timeout);
  }, [syncStatus]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') void syncStatus();
    });
    return () => subscription.remove();
  }, [syncStatus]);

  useEffect(() => {
    if (!localSecret || status !== 'ACTIVE') {
      return undefined;
    }

    const period = localSecret.period || 30;
    const updateTotp = () => {
      setCurrentOtp(generateSmartOtp(localSecret));
      const epoch = Math.floor(Date.now() / 1000);
      setRemainingTime(period - (epoch % period));
    };

    return startForegroundPolling(updateTotp, 1000, true);
  }, [localSecret, status]);

  const handleActivate = async () => {
    if (!userId || !currentPassword || isActivating) return;
    const revision = useAuthStore.getState().sessionRevision;
    setIsActivating(true);
    setCurrentPassword('');
    setActivationError(undefined);
    try {
      const response = await accountSecurityApi.activateSmartOtp(currentPassword);
      if (useAuthStore.getState().sessionRevision !== revision) return;
      const credential = toLocalCredential(response);
      await smartOtpStorage.saveSmartOtpSecret(userId, credential);
      setLocalSecret(credential);
      setStatus('ACTIVE');
      toast.showSuccess({ message: 'Smart OTP đã sẵn sàng trên thiết bị này.' });
    } catch (error) {
      setActivationError(
        error instanceof Error ? error.message : 'Lỗi khi kích hoạt Smart OTP.',
      );
    } finally {
      setIsActivating(false);
    }
  };

  const handleCopyOtp = () => {
    if (!visibleOtp) return;
    setCopied(true);
    toast.showSuccess({ message: 'Đã sao chép mã Smart OTP.' });
    setTimeout(() => setCopied(false), 2000);
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/settings/security');
  };

  if (loading) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={goBack}
          title="Smart OTP"
        />
        <SmartOtpSkeleton />
      </View>
    );
  }

  const visibleOtp = status === 'ACTIVE' && localSecret ? currentOtp : '';
  const otpDigits = visibleOtp.split('');
  const progressPercent = Math.max(0, Math.min(100, (remainingTime / (localSecret?.period || 30)) * 100));

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={goBack}
        title="Smart OTP"
      />

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: horizontalPadding }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.contentColumn, styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border, maxWidth: contentMaxWidth }]}>
          <View style={styles.titleRow}>
            <View style={[styles.titleIcon, { backgroundColor: `${theme.primary}18` }]}>
              <ShieldCheck color={theme.primary} size={18} />
            </View>
            <View style={styles.titleText}>
              <AppText style={styles.title} variant="bodyStrong">
                Smart OTP
              </AppText>
              <AppText color="mutedForeground" style={styles.subtitle} variant="caption">
                Mã xác thực bảo mật cho giao dịch
              </AppText>
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: status === 'ACTIVE' ? `${theme.success}18` : `${theme.border}55`,
                  borderColor: status === 'ACTIVE' ? `${theme.success}55` : theme.border,
                },
              ]}
            >
              <AppText
                style={{
                  color: status === 'ACTIVE' ? theme.success : theme.mutedForeground,
                  fontSize: 11,
                  fontWeight: '700',
                }}
                variant="caption"
              >
                {status === 'ACTIVE' ? 'Đã kích hoạt' : 'Chưa kích hoạt'}
              </AppText>
            </View>
          </View>

          <View style={[styles.divider, { borderBottomColor: theme.border }]} />
          <ErrorMessage message={activationError} />

          {status === 'NOT_ACTIVATED' || !localSecret ? (
            <View style={styles.notActivatedBlock}>
              <View style={[styles.largeIcon, { backgroundColor: `${theme.primary}15` }]}>
                <ShieldCheck color={theme.primary} size={42} />
              </View>
              <AppText style={styles.heading} variant="bodyStrong">
                {status === 'ACTIVE' ? 'Khôi phục Smart OTP trên thiết bị này' : 'Kích hoạt Smart OTP'}
              </AppText>
              <AppText color="mutedForeground" style={styles.centerDescription} variant="caption">
                Xác nhận mật khẩu hiện tại để thiết lập Smart OTP trên thiết bị này.
              </AppText>
              <AppInput
                autoCapitalize="none"
                autoComplete="current-password"
                label="Mật khẩu hiện tại"
                onChangeText={setCurrentPassword}
                secureTextEntry
                value={currentPassword}
              />
              <AppButton
                disabled={isActivating || !currentPassword}
                loading={isActivating}
                onPress={() => void handleActivate()}
                style={styles.fullButton}
              >
                {status === 'ACTIVE' ? 'Khôi phục Smart OTP' : 'Kích hoạt Smart OTP'}
              </AppButton>
            </View>
          ) : (
            <View style={styles.activeBlock}>
              <View style={styles.otpHeaderRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <AppText style={styles.heading} variant="bodyStrong">
                    Mã Smart OTP hiện tại
                  </AppText>
                  <AppText color="mutedForeground" style={styles.otpHint} variant="caption">
                    Mã tự động làm mới sau mỗi {localSecret?.period || 30} giây
                  </AppText>
                </View>
                <Pressable
                  accessibilityLabel="Sao chép mã Smart OTP"
                  disabled={!visibleOtp}
                  onPress={handleCopyOtp}
                  style={({ pressed }) => [
                    styles.copyButton,
                    {
                      backgroundColor: `${theme.primary}12`,
                      borderColor: `${theme.primary}35`,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  {copied ? <Check color={theme.success} size={14} /> : <Copy color={theme.primary} size={14} />}
                  <AppText
                    style={{
                      color: copied ? theme.success : theme.primary,
                      fontSize: typography.fontSize.xs,
                      fontWeight: '600',
                    }}
                    variant="caption"
                  >
                    {copied ? 'Đã sao chép' : 'Sao chép'}
                  </AppText>
                </Pressable>
              </View>

              <View
                style={[
                  styles.otpCard,
                  { backgroundColor: `${theme.primary}0B`, borderColor: `${theme.primary}20` },
                ]}
              >
                <View style={styles.otpDigitsRow}>
                  {(otpDigits.length === 6 ? otpDigits : ['–', '–', '–', '–', '–', '–']).map((digit, index) => (
                    <React.Fragment key={`${digit}-${index}`}>
                      <View
                        style={[
                          styles.otpDigit,
                          { backgroundColor: theme.background, borderColor: `${theme.primary}45` },
                        ]}
                      >
                        <AppText style={[styles.otpDigitText, { color: theme.primary }]}>
                          {digit}
                        </AppText>
                      </View>
                      {index === 2 ? <View style={[styles.otpSeparator, { backgroundColor: theme.border }]} /> : null}
                    </React.Fragment>
                  ))}
                </View>

                <View style={styles.timerBlock}>
                  <View style={styles.timerLabelRow}>
                    <AppText color="mutedForeground" style={styles.timerLabel} variant="caption">
                      Tự động đổi mã sau
                    </AppText>
                    <AppText style={{ color: theme.primary, fontSize: typography.fontSize.xs, fontWeight: '700' }}>
                      {remainingTime}s
                    </AppText>
                  </View>
                  <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                    <View style={[styles.progressFill, { backgroundColor: theme.primary, width: `${progressPercent}%` }]} />
                  </View>
                </View>
              </View>

              <View style={styles.infoList}>
                <InfoRow color={modernBankingColors.primary} icon={<Zap color={modernBankingColors.primary} size={14} />} text="Tạo mã trực tiếp, không phụ thuộc SMS" theme={theme} />
                <InfoRow color={theme.success} icon={<Lock color={theme.success} size={14} />} text="Chỉ dùng mã để xác nhận giao dịch do bạn thực hiện" theme={theme} />
                <InfoRow color={modernBankingColors.primary} icon={<Smartphone color={modernBankingColors.primary} size={14} />} text="Không chia sẻ mã OTP cho bất kỳ ai" theme={theme} />
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function InfoRow({
  icon,
  text,
  theme,
}: {
  color: string;
  icon: React.ReactNode;
  text: string;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <View style={[styles.infoRow, { borderBottomColor: theme.border }]}>
      <View style={{ width: 20, alignItems: 'center' }}>{icon}</View>
      <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }} variant="body">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: 32,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
  },
  contentColumn: { width: '100%', maxWidth: 520 },
  sectionCard: { borderRadius: cardLayout.radius, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: cardLayout.inset, paddingVertical: 11 },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 8,
  },
  titleIcon: {
    alignItems: 'center',
    borderRadius: 9,
    height: 36,
    justifyContent: 'center',
    marginRight: 10,
    width: 36,
  },
  titleText: { flex: 1 },
  title: { fontSize: 15.5, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  statusBadge: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 16 },
  notActivatedBlock: { alignItems: 'center', paddingVertical: 24 },
  largeIcon: {
    alignItems: 'center',
    borderRadius: 18,
    height: 76,
    justifyContent: 'center',
    marginBottom: 14,
    width: 76,
  },
  heading: { fontSize: typography.fontSize.base, fontWeight: '700' },
  centerDescription: {
    fontSize: typography.fontSize.sm,
    lineHeight: 21,
    marginTop: 8,
    maxWidth: 380,
    textAlign: 'center',
  },
  fullButton: { marginTop: 22, width: '100%' },
  activeBlock: { paddingTop: 2 },
  otpHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  otpHint: { fontSize: 12, marginTop: 3 },
  copyButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  otpCard: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 18,
    paddingHorizontal: 8,
    paddingVertical: 16,
  },
  otpDigitsRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center', width: '100%' },
  otpDigit: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    height: 52,
    justifyContent: 'center',
    marginHorizontal: 3,
    flex: 1,
    maxWidth: 48,
    minWidth: 0,
  },
  otpDigitText: { fontSize: 24, fontWeight: '800' },
  otpSeparator: { height: 2, marginHorizontal: 3, width: 6 },
  timerBlock: { gap: 6, marginTop: 14, paddingHorizontal: 4, width: '100%' },
  timerLabelRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  timerLabel: { fontSize: typography.fontSize.xs },
  progressTrack: { borderRadius: 3, height: 5, overflow: 'hidden', width: '100%' },
  progressFill: { borderRadius: 3, height: '100%' },
  infoList: { width: '100%' },
  infoRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    flexDirection: 'row',
    gap: 10,
    minHeight: 40,
    paddingVertical: 8,
  },
  skeletonContent: {
    alignItems: 'center',
    paddingBottom: 32,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  skeletonHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  skeletonTitleRow: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 12 },
  skeletonIcon: { borderRadius: 8, height: 32, width: 32 },
  skeletonTitleText: { flex: 1, gap: 4 },
  skeletonLine: { borderRadius: 4, height: 12 },
  skeletonLineShort: { width: 120 },
  skeletonLineLong: { width: 180 },
  skeletonLineMedium: { width: 160 },
  skeletonBadge: { borderRadius: 12, height: 22, width: 84 },
  skeletonOtp: { alignItems: 'center', gap: 12, paddingVertical: 10 },
  skeletonDigits: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  skeletonDigit: { borderRadius: 10, height: 50, width: 42 },
});
