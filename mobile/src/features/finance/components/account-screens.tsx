import { modernBankingColors, radii, spacing, typography } from '@/theme/tokens';
import { ArrowLeftRight, Calendar, ChevronRight, CircleAlert, CircleDollarSign, Contact, Eye, EyeOff, Fingerprint, Globe, Home, IdCard, KeyRound, Landmark, Languages, LockKeyhole, LogOut, MonitorCog, Moon, Phone, Settings, ShieldCheck, Smartphone, Sun, UserRoundPen, Users, WalletCards } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Animated, Pressable, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppHeader, GradientHeader } from '@/components/navigation/app-header';
import { ErrorMessage } from '@/components/ui/error-message';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatSignedVnd } from '@/features/finance/utils/formatters';
import { useAppTheme, type ThemeMode } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { FontPicker } from '@/components/ui/font-picker';
import { useI18n } from '@/i18n/i18n-provider';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { LogoutConfirmModal } from '@/components/ui/logout-confirm-modal';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { getCurrentDeviceInfo } from '@/features/auth/utils/device-info';
import { LinkedBankAccountScreen } from '@/features/finance/components/linked-bank-account-screen';

function UnsupportedFeature({ title, message }: { title: string; message: string }) {
  return <AppScreen title={title}><EmptyState message={message} title="Chức năng chưa khả dụng" /></AppScreen>;
}

export function WalletOverviewScreen() {
  return <LinkedBankAccountScreen />;
}

export function TransactionsScreen() {
  const { locale } = useI18n();
  const resource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  return <AppScreen title="Giao dịch" subtitle="Các yêu cầu thanh toán được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((payment) => <InfoCard key={payment.id}><ListRow icon={CircleDollarSign} subtitle={formatLocaleDateTime(payment.createdAt, locale)} title={payment.type} tone={payment.status === 'COMPLETED' ? 'success' : 'primary'} value={formatSignedVnd(-Number(payment.amount), locale)} /><StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} /></InfoCard>) : <EmptyState message="Bạn chưa có giao dịch nào." title="Chưa có giao dịch" />}</AppScreen>;
}

export { NotificationsScreen } from './notifications-screen';
export { AppHeader, GradientHeader };

export function ProfileSkeleton() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';
  const pulseAnim = useState(new Animated.Value(0.3))[0];

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 1000, useNativeDriver: true }),
      ]),
    ).start();
  }, [pulseAnim]);

  const renderSkeletonRow = (key: number, isLast: boolean) => (
    <View key={key}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          minHeight: 32,
          paddingVertical: 5.5,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 9 }}>
          <Animated.View
            style={{
              backgroundColor: theme.border,
              borderRadius: 4,
              height: 14,
              opacity: pulseAnim,
              width: 14,
            }}
          />
          <Animated.View
            style={{
              backgroundColor: theme.border,
              borderRadius: 4,
              height: 11,
              opacity: pulseAnim,
              width: 90,
            }}
          />
        </View>
        <Animated.View
          style={{
            backgroundColor: theme.border,
            borderRadius: 4,
            height: 11,
            opacity: pulseAnim,
            width: 105,
          }}
        />
      </View>
      {!isLast ? (
        <View
          style={{
            borderBottomColor: dashedBorderColor,
            borderBottomWidth: 1,
            borderStyle: 'dashed',
          }}
        />
      ) : null}
    </View>
  );

  const [headerHeight, setHeaderHeight] = useState(Math.max(insets.top, 8) + 60);

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      {/* Top Header Skeleton */}
      <BlurView
        blurMethod="none"
        intensity={80}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - headerHeight) > 1) {
            setHeaderHeight(h);
          }
        }}
        style={{
          borderBottomColor: theme.border,
          borderBottomWidth: StyleSheet.hairlineWidth,
          left: 0,
          overflow: 'hidden',
          paddingBottom: 8,
          paddingHorizontal: 16,
          paddingTop: Math.max(insets.top, 8) + 4,
          position: 'absolute',
          right: 0,
          top: 0,
          zIndex: 10,
        }}
        tint={isDark ? 'dark' : 'light'}
      >
        <LinearGradient
          colors={
            isDark
              ? ['rgba(245, 158, 11, 0.14)', 'rgba(15, 23, 42, 0.75)', 'rgba(15, 23, 42, 0.95)']
              : ['rgba(254, 243, 199, 0.85)', 'rgba(255, 251, 235, 0.60)', 'rgba(255, 255, 255, 0.92)']
          }
          end={{ x: 1, y: 1 }}
          pointerEvents="none"
          start={{ x: 0, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View
          style={{
            backgroundColor: theme.border,
            borderRadius: 4,
            height: 18,
            marginBottom: 4,
            opacity: pulseAnim,
            width: 100,
          }}
        />
        <Animated.View
          style={{
            backgroundColor: theme.border,
            borderRadius: 4,
            height: 11,
            opacity: pulseAnim,
            width: 160,
          }}
        />
      </BlurView>

      <ScrollView
        bounces={false}
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: Math.max(insets.bottom, 12) + 16,
          paddingHorizontal: 12,
          paddingTop: headerHeight + 8,
        }}
        overScrollMode="never"
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ maxWidth: 520, width: '100%' }}>
          {/* Section 1 Skeleton */}
          <View style={{ width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <Animated.View
                  style={{
                    backgroundColor: theme.border,
                    borderRadius: 8,
                    height: 32,
                    marginRight: 9,
                    opacity: pulseAnim,
                    width: 32,
                  }}
                />
                <View style={{ flex: 1, gap: 3 }}>
                  <Animated.View
                    style={{
                      backgroundColor: theme.border,
                      borderRadius: 4,
                      height: 13,
                      opacity: pulseAnim,
                      width: 110,
                    }}
                  />
                  <Animated.View
                    style={{
                      backgroundColor: theme.border,
                      borderRadius: 4,
                      height: 10,
                      opacity: pulseAnim,
                      width: 140,
                    }}
                  />
                </View>
              </View>
              <Animated.View
                style={{
                  backgroundColor: theme.border,
                  borderRadius: 6,
                  height: 18,
                  opacity: pulseAnim,
                  width: 64,
                }}
              />
            </View>
            <View
              style={{
                borderBottomColor: theme.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                marginBottom: 2,
              }}
            />
            {[0, 1, 2, 3, 4, 5].map((key) => renderSkeletonRow(key, key === 5))}
          </View>

          {/* Section 2 Skeleton */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <Animated.View
                  style={{
                    backgroundColor: theme.border,
                    borderRadius: 8,
                    height: 32,
                    marginRight: 9,
                    opacity: pulseAnim,
                    width: 32,
                  }}
                />
                <View style={{ flex: 1, gap: 3 }}>
                  <Animated.View
                    style={{
                      backgroundColor: theme.border,
                      borderRadius: 4,
                      height: 13,
                      opacity: pulseAnim,
                      width: 110,
                    }}
                  />
                  <Animated.View
                    style={{
                      backgroundColor: theme.border,
                      borderRadius: 4,
                      height: 10,
                      opacity: pulseAnim,
                      width: 140,
                    }}
                  />
                </View>
              </View>
            </View>
            <View
              style={{
                borderBottomColor: theme.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                marginBottom: 2,
              }}
            />
            {[0, 1, 2, 3, 4, 5].map((key) => renderSkeletonRow(key, key === 5))}
          </View>

          <Animated.View
            style={{
              backgroundColor: theme.border,
              borderRadius: 10,
              height: 38,
              marginTop: 16,
              opacity: pulseAnim,
              width: '100%',
            }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function formatDob(dateStr?: string | null, fallback = 'Chưa cập nhật'): string {
  if (!dateStr) return fallback;
  const trimmed = dateStr.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const matchIso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    const [, yyyy, mm, dd] = matchIso;
    return `${dd}/${mm}/${yyyy}`;
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return trimmed;
}

function LanguageSwitchPill({ locale }: { locale: 'vi' | 'en' }) {
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const isEn = locale === 'en';
  const animValue = useState(() => new Animated.Value(isEn ? 1 : 0))[0];

  useEffect(() => {
    Animated.spring(animValue, {
      toValue: isEn ? 1 : 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 16,
    }).start();
  }, [isEn, animValue]);

  const translateX = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [2.5, 31.5],
  });

  const leftOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.35],
  });

  const rightOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 1],
  });

  return (
    <View
      pointerEvents="none"
      style={{
        backgroundColor: isDark ? '#334155' : modernBankingColors.disabled,
        borderRadius: 16,
        height: 32,
        justifyContent: 'center',
        position: 'relative',
        width: 60,
      }}
    >
      <Animated.View
        style={{
          backgroundColor: modernBankingColors.surface,
          borderRadius: 13,
          elevation: 2,
          height: 26,
          left: 0,
          position: 'absolute',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1.5 },
          shadowOpacity: 0.15,
          shadowRadius: 2.5,
          top: 3,
          transform: [{ translateX }],
          width: 26,
        }}
      />
      <Animated.View
        style={{
          alignItems: 'center',
          height: 26,
          justifyContent: 'center',
          left: 2.5,
          opacity: leftOpacity,
          position: 'absolute',
          top: 3,
          width: 26,
        }}
      >
        <Text style={{ fontSize: 14 }}>🇻🇳</Text>
      </Animated.View>
      <Animated.View
        style={{
          alignItems: 'center',
          height: 26,
          justifyContent: 'center',
          left: 31.5,
          opacity: rightOpacity,
          position: 'absolute',
          top: 3,
          width: 26,
        }}
      >
        <Text style={{ fontSize: 14 }}>🇬🇧</Text>
      </Animated.View>
    </View>
  );
}

function ThemeSwitchPill({ isDark }: { isDark: boolean }) {
  const animValue = useState(() => new Animated.Value(isDark ? 1 : 0))[0];

  useEffect(() => {
    Animated.spring(animValue, {
      toValue: isDark ? 1 : 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 16,
    }).start();
  }, [isDark, animValue]);

  const translateX = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [2.5, 31.5],
  });

  const leftOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.35],
  });

  const rightOpacity = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 1],
  });

  return (
    <View
      pointerEvents="none"
      style={{
        backgroundColor: isDark ? '#334155' : modernBankingColors.disabled,
        borderRadius: 16,
        height: 32,
        justifyContent: 'center',
        position: 'relative',
        width: 60,
      }}
    >
      <Animated.View
        style={{
          backgroundColor: modernBankingColors.surface,
          borderRadius: 13,
          elevation: 2,
          height: 26,
          left: 0,
          position: 'absolute',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1.5 },
          shadowOpacity: 0.15,
          shadowRadius: 2.5,
          top: 3,
          transform: [{ translateX }],
          width: 26,
        }}
      />
      <Animated.View
        style={{
          alignItems: 'center',
          height: 26,
          justifyContent: 'center',
          left: 2.5,
          opacity: leftOpacity,
          position: 'absolute',
          top: 3,
          width: 26,
        }}
      >
        <Sun color={modernBankingColors.warning} size={15} strokeWidth={2.2} />
      </Animated.View>
      <Animated.View
        style={{
          alignItems: 'center',
          height: 26,
          justifyContent: 'center',
          left: 31.5,
          opacity: rightOpacity,
          position: 'absolute',
          top: 3,
          width: 26,
        }}
      >
        <Moon color={isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted} size={14} strokeWidth={2.2} />
      </Animated.View>
    </View>
  );
}

export function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode, setMode } = useAppTheme();
  const { locale, setLocale, t } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const clearSession = useAuthStore((state) => state.clearSession);
  const profile = useEkycStore((state) => state.profile);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);

  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#374151' : modernBankingColors.border;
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

  const [isLoading, setIsLoading] = useState(true);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  const isDataLoading = !isAuthHydrated || !isEkycHydrated || isLoading;

  async function performLogout() {
    setIsLoggingOut(true);
    try {
      const logout = authService.logout();
      clearSession();
      router.replace('/login');
      await logout;
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  }

  function handleLogout() {
    setShowLogoutModal(true);
  }

  const isApproved = profile?.status === 'approved';
  const ekycStatusText = isApproved ? t('profile.verified') : t('profile.unverified');

  const infoRows = [
    {
      icon: <Contact color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.fullName'),
      value: profile?.fullName
        ? profile.fullName.toUpperCase()
        : currentUser?.fullName
          ? currentUser.fullName.toUpperCase()
          : t('profile.notUpdated'),
      skeletonWidth: 130,
      isMultiline: false,
    },
    {
      icon: <Phone color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.phoneNumber'),
      value: currentUser?.phoneNumber || t('profile.notUpdated'),
      skeletonWidth: 95,
      isMultiline: false,
    },
    {
      icon: <IdCard color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.citizenId'),
      value: profile?.citizenId || t('profile.notUpdated'),
      skeletonWidth: 105,
      isMultiline: false,
    },
    {
      icon: <Calendar color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.dateOfBirth'),
      value: formatDob(profile?.dateOfBirth, t('profile.notUpdated')),
      skeletonWidth: 80,
      isMultiline: false,
    },
    {
      icon: <Users color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.gender'),
      value: profile?.gender
        ? profile.gender === 'male' || profile.gender === 'MALE' || profile.gender === 'Nam'
          ? t('profile.male')
          : t('profile.female')
        : t('profile.notUpdated'),
      skeletonWidth: 45,
      isMultiline: false,
    },
    {
      icon: <Home color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('profile.permanentAddress'),
      value: profile?.permanentAddress || t('profile.notUpdated'),
      skeletonWidth: 160,
      isMultiline: true,
    },
  ];

  const [headerHeight, setHeaderHeight] = useState(Math.max(insets.top, 8) + 60);

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header thương hiệu dùng chung toàn hệ thống */}
      <AppHeader
        isAbsolute
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - headerHeight) > 1) {
            setHeaderHeight(h);
          }
        }}
        onRightPress={() => router.push('/(app)/ekyc')}
        rightIcon={UserRoundPen}
        subtitle={t('profile.headerTitle')}
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: Math.max(insets.bottom, 12) + 24,
          paddingHorizontal: 12,
          paddingTop: headerHeight + 8,
        }}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
      >
        <View style={{ maxWidth: 520, width: '100%' }}>
          {/* Section 1: Thông tin cá nhân dạng Card */}
          <View
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: 8,
              borderWidth: StyleSheet.hairlineWidth,
              marginBottom: 8,
              paddingHorizontal: 12,
              paddingVertical: 11,
              width: '100%',
            }}
          >
            {/* Header mục Thông tin cá nhân */}
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    borderRadius: 10,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 10,
                    width: 36,
                  }}
                >
                  <Contact color={isDark ? '#60A5FA' : modernBankingColors.primary} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('profile.personalInfoTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                    {t('profile.personalInfoSubtitle')}
                  </AppText>
                </View>
              </View>

              {isDataLoading ? (
                <Animated.View
                  style={{
                    backgroundColor: theme.border,
                    borderRadius: 6,
                    height: 22,
                    opacity: pulseAnim,
                    width: 76,
                  }}
                />
              ) : (
                <View
                  style={{
                    backgroundColor: isApproved
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.15)'
                        : modernBankingColors.successBackground
                      : isDark
                        ? 'rgba(156, 163, 175, 0.15)'
                        : modernBankingColors.surfaceSecondary,
                    borderColor: isApproved
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.35)'
                        : modernBankingColors.border
                      : theme.border,
                    borderRadius: 8,
                    borderWidth: 1,
                    paddingHorizontal: 8,
                    paddingVertical: 3.5,
                  }}
                >
                  <AppText
                    style={{
                      color: isApproved ? modernBankingColors.success : modernBankingColors.textSecondary,
                      fontSize: 13,
                      fontWeight: '600',
                    }}
                    variant="caption"
                  >
                    {ekycStatusText}
                  </AppText>
                </View>
              )}
            </View>

            {/* Đường phân cách dưới tiêu đề */}
            <View
              style={{
                backgroundColor: theme.border,
                height: StyleSheet.hairlineWidth,
                marginBottom: 3,
                marginTop: 5,
              }}
            />

            {/* Các hàng thông tin cá nhân */}
            {infoRows.map((row, index) => (
              <View key={index}>
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 38,
                    paddingVertical: 7,
                  }}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 0, gap: 10 }}>
                    {row.icon}
                    <AppText
                      style={{
                        fontSize: 13.5,
                        fontWeight: '600',
                      }}
                      variant="bodyStrong"
                    >
                      {row.label}
                    </AppText>
                  </View>

                  {isDataLoading ? (
                    row.isMultiline ? (
                      <View style={{ alignItems: 'flex-end', flex: 1, gap: 3, marginLeft: 14 }}>
                        <Animated.View
                          style={{
                            backgroundColor: theme.border,
                            borderRadius: 4,
                            height: 12,
                            opacity: pulseAnim,
                            width: 120,
                          }}
                        />
                        <Animated.View
                          style={{
                            backgroundColor: theme.border,
                            borderRadius: 4,
                            height: 12,
                            opacity: pulseAnim,
                            width: 75,
                          }}
                        />
                      </View>
                    ) : (
                      <Animated.View
                        style={{
                          backgroundColor: theme.border,
                          borderRadius: 4,
                          height: 13,
                          marginLeft: 14,
                          opacity: pulseAnim,
                          width: row.skeletonWidth,
                        }}
                      />
                    )
                  ) : (
                    <AppText
                      numberOfLines={2}
                      style={{
                        color:
                          row.value === t('profile.notUpdated') || row.value === t('profile.notLinked')
                            ? modernBankingColors.textMuted
                            : theme.foreground,
                        flex: 1,
                        fontSize: 13.5,
                        fontWeight: '600',
                        marginLeft: 14,
                        textAlign: 'right',
                      }}
                      variant="bodyStrong"
                    >
                      {row.value}
                    </AppText>
                  )}
                </View>
                {index < infoRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* Section 2: Cài đặt & Bảo mật dạng Card */}
          <View
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: 8,
              borderWidth: StyleSheet.hairlineWidth,
              marginBottom: 8,
              paddingHorizontal: 12,
              paddingVertical: 11,
              width: '100%',
            }}
          >
            {/* Header mục Cài đặt & Bảo mật */}
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                    borderRadius: 10,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 10,
                    width: 36,
                  }}
                >
                  <Settings color={isDark ? '#2DD4BF' : '#0D9488'} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('profile.settingsTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 1 }} variant="caption">
                    {t('profile.settingsSubtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Đường phân cách dưới tiêu đề */}
            <View
              style={{
                backgroundColor: theme.border,
                height: StyleSheet.hairlineWidth,
                marginBottom: 3,
                marginTop: 5,
              }}
            />

            {/* Hàng 1: Xác thực eKYC */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(app)/ekyc')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 38,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 7,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <ShieldCheck color={isApproved ? '#0D9488' : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={17} />
                <AppText color="foreground" style={{ fontSize: 13.5 }} variant="body">
                  {t('profile.ekycVerification')}
                </AppText>
              </View>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <AppText
                  style={{
                    color: isApproved ? '#0D9488' : modernBankingColors.textMuted,
                    fontSize: 13,
                    fontWeight: '600',
                  }}
                >
                  {ekycStatusText}
                </AppText>
                <ChevronRight color={modernBankingColors.textMuted} size={16} />
              </View>
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 2: Liên kết tài khoản ngân hàng */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/wallet')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 38,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 7,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <Landmark color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={17} />
                <AppText color="foreground" style={{ fontSize: 13.5 }} variant="body">
                  {t('profile.linkedBank')}
                </AppText>
              </View>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <AppText
                  style={{
                    color: '#0D9488',
                    fontSize: 13,
                    fontWeight: '600',
                  }}
                >
                  {t('profile.linked')}
                </AppText>
                <ChevronRight color={modernBankingColors.textMuted} size={16} />
              </View>
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 3: Ngôn ngữ */}
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: locale === 'en' }}
              onPress={() => void setLocale(locale === 'vi' ? 'en' : 'vi')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 8,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <Languages color={theme.foreground} size={18} strokeWidth={1.8} />
                <AppText color="foreground" style={{ fontSize: 13.5 }} variant="body">
                  {locale === 'vi' ? 'Ngôn ngữ: Tiếng Việt (VI)' : 'Language: English (EN)'}
                </AppText>
              </View>
              <LanguageSwitchPill locale={locale} />
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 4: Giao diện Sáng / Tối */}
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: isDark }}
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 8,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                {isDark ? (
                  <Moon color={theme.foreground} size={18} strokeWidth={1.8} />
                ) : (
                  <Sun color={theme.foreground} size={18} strokeWidth={1.8} />
                )}
                <AppText color="foreground" style={{ fontSize: 13.5 }} variant="body">
                  {locale === 'vi' ? (isDark ? 'Giao diện Tối' : 'Giao diện Sáng') : (isDark ? 'Dark Mode' : 'Light Mode')}
                </AppText>
              </View>
              <ThemeSwitchPill isDark={isDark} />
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 5: Cài đặt & bảo mật */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/settings/security')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 38,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 7,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <LockKeyhole color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={17} />
                <AppText color="foreground" style={{ fontSize: 13.5 }} variant="body">
                  {t('profile.securitySettings')}
                </AppText>
              </View>
              <ChevronRight color={modernBankingColors.textMuted} size={16} />
            </Pressable>

          </View>

          {/* Nút Đăng xuất */}
          <Pressable
            accessibilityRole="button"
            onPress={handleLogout}
            style={({ pressed }) => ({
              alignItems: 'center',
              backgroundColor: isDark ? '#DC2626' : modernBankingColors.error,
              borderRadius: 10,
              flexDirection: 'row',
              gap: 8,
              justifyContent: 'center',
              marginBottom: 8,
              marginTop: 6,
              minHeight: 48,
              opacity: pressed ? 0.85 : 1,
              paddingVertical: 13,
              width: '100%',
            })}
          >
            <LogOut color={modernBankingColors.white} size={18} strokeWidth={2.2} />
            <AppText
              style={{
                color: modernBankingColors.white,
                fontSize: 15.5,
                fontWeight: '700',
              }}
              variant="bodyStrong"
            >
              {t('profile.logout')}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>

      <LogoutConfirmModal
        visible={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={performLogout}
        loading={isLoggingOut}
        title={t('profile.logoutTitle')}
        confirmLabel={t('profile.logout')}
        cancelLabel={t('profile.cancel')}
        userName={profile?.fullName || currentUser?.fullName}
        phoneNumber={currentUser?.phoneNumber}
      />
    </View>
  );
}

export function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const currentUser = useAuthStore((state) => state.currentUser);
  const { mode, setMode } = useAppTheme();
  const { locale: language, setLocale: setLanguage, t } = useI18n();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
    { label: t('settings.theme.light'), mode: 'light', Icon: Sun },
    { label: t('settings.theme.dark'), mode: 'dark', Icon: Moon },
    { label: t('settings.theme.system'), mode: 'system', Icon: MonitorCog },
  ];

  const securityRows = [
    ...(currentUser?.role === 'investor' ? [{
      icon: <ArrowLeftRight color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: 'Đặt lệnh tự động',
      onPress: () => router.push('/settings/orders'),
    }] : []),
    {
      icon: <LockKeyhole color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.securityAndPassword'),
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <WalletCards color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.walletAndBank'),
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.securityAndAccount.items.ekyc'),
      onPress: () => router.push('/(app)/ekyc'),
    },
  ];

  const supportRows = [
    {
      icon: <CircleAlert color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.terms'),
      onPress: () => router.push('/settings/terms'),
    },
    {
      icon: <Globe color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.privacy'),
      onPress: () => router.push('/settings/privacy'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />,
      label: t('settings.infoAndSupport.items.risk'),
      onPress: () => router.push('/settings/risk-disclosure'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('settings.subtitle')}
        title={t('settings.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: 32,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520 }}>
          {/* Section 1: Giao diện hiển thị */}
          <View style={{ width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground,
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <Sun color={isDark ? '#FBBF24' : modernBankingColors.warning} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.theme.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.theme.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {themeOptions.map(({ Icon, label, mode: optionMode }) => {
                const selected = mode === optionMode;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={optionMode}
                    onPress={() => setMode(optionMode)}
                    style={({ pressed }) => [
                      {
                        alignItems: 'center',
                        backgroundColor: selected ? `${theme.primary}12` : theme.input,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 10,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 38,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <Icon color={selected ? theme.primary : theme.mutedForeground} size={14} />
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: 11,
                        fontWeight: selected ? '700' : '500',
                      }}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <FontPicker />

          {/* Section 2: Ngôn ngữ ứng dụng */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <Globe color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.language.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.language.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 }} />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([
                { label: t('settings.language.vi'), code: 'vi', flag: '🇻🇳' },
                { label: t('settings.language.en'), code: 'en', flag: '🇬🇧' },
              ] as const).map(({ label, code, flag }) => {
                const selected = language === code;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={code}
                    onPress={() => setLanguage(code)}
                    style={({ pressed }) => [
                      {
                        alignItems: 'center',
                        backgroundColor: selected ? `${theme.primary}12` : theme.input,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 10,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 38,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <AppText style={{ fontSize: 13 }}>{flag}</AppText>
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: 11,
                        fontWeight: selected ? '700' : '500',
                      }}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Section 3: Bảo mật & Tài khoản */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <LockKeyhole color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.securityAndAccount.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.securityAndAccount.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {securityRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 32,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={13} />
                </Pressable>
                {index < securityRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* Section 4: Thông tin & Hỗ trợ */}
          <View style={{ marginTop: 14, width: '100%' }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <CircleAlert color={isDark ? '#818CF8' : '#4F46E5'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.infoAndSupport.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    {t('settings.infoAndSupport.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {supportRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 32,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={13} />
                </Pressable>
                {index < supportRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function SecurityScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const currentDevice = getCurrentDeviceInfo({
    android: t('settings.security.devices.fallbackAndroid'),
    ios: t('settings.security.devices.fallbackIos'),
    unknown: t('settings.security.devices.fallbackUnknown'),
  });
  const [isBiometricLoginEnabled, setIsBiometricLoginEnabled] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [biometricTx, setBiometricTx] = useState(false);

  useEffect(() => {
    biometricAuth.getStatus().then((status) => {
      setIsBiometricAvailable(status.available);
      setIsBiometricLoginEnabled(status.enabled);
    });
  }, []);

  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [biometricEnrolling, setBiometricEnrolling] = useState(false);

  const toggleBiometricLogin = async (value: boolean) => {
    if (!isBiometricAvailable) {
      Alert.alert(
        'Không hỗ trợ',
        'Thiết bị không hỗ trợ hoặc chưa cài đặt sinh trắc học.',
      );
      return;
    }

    if (value) {
      setBiometricModalVisible(true);
    } else {
      await biometricAuth.revoke();
      setIsBiometricLoginEnabled(false);
    }
  };

  const handleConfirmBiometricEnroll = async () => {
    setBiometricEnrolling(true);
    try {
      const success = await biometricAuth.enroll();
      if (success) {
        setIsBiometricLoginEnabled(true);
      }
    } finally {
      setBiometricEnrolling(false);
      setBiometricModalVisible(false);
    }
  };

  const securityPasswordRows = [
    {
      icon: <LockKeyhole color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('settings.security.passwordAndPin.changePassword'),
      onPress: () => router.push('/settings/change-password'),
    },
    {
      icon: <KeyRound color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('settings.security.passwordAndPin.transactionPin'),
      onPress: () => router.push('/settings/transaction-pin'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: 'Smart OTP',
      onPress: () => router.push('/settings/smart-otp'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        subtitle={t('settings.security.subtitle')}
        title={t('settings.security.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 32,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520 }}>
          {/* Section 1: Mật khẩu & Mã PIN */}
          <View style={{ width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <LockKeyhole color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                    Mật khẩu & Mã PIN
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    Quản lý thông tin bảo vệ tài khoản
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {securityPasswordRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 42,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 13.5, flexShrink: 1 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={16} />
                </Pressable>
                {index < securityPasswordRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* Section 2: Sinh trắc học & Xác thực */}
          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <Fingerprint color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.biometrics.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    {t('settings.security.biometrics.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                paddingVertical: 4,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, flex: 1 }}>
                <Fingerprint color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <AppText color="foreground" style={{ fontSize: 13.5, flexShrink: 1 }} variant="body">
                  {t('settings.security.biometrics.login')}
                </AppText>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor={modernBankingColors.white}
                onValueChange={toggleBiometricLogin}
                value={isBiometricLoginEnabled}
              />
            </View>

            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                paddingVertical: 4,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, flex: 1 }}>
                <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <AppText color="foreground" style={{ fontSize: 13.5, flexShrink: 1 }} variant="body">
                  {t('settings.security.biometrics.transaction')}
                </AppText>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor={modernBankingColors.white}
                onValueChange={setBiometricTx}
                value={biometricTx}
              />
            </View>
          </View>

          {/* Section 3: Thiết bị & Đăng nhập */}
          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <Smartphone color={isDark ? '#818CF8' : '#4F46E5'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.devices.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    {t('settings.security.devices.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 36,
                paddingVertical: 5.5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                <Smartphone color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13.5, fontWeight: '600' }} variant="bodyStrong">
                    {currentDevice.displayName}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    {[currentDevice.osName, currentDevice.osVersion].filter(Boolean).join(' ')} • {t('settings.security.devices.thisDevice')}
                  </AppText>
                </View>
              </View>
              <View
                style={{
                  backgroundColor: `${theme.success}18`,
                  borderColor: theme.success,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 2.5,
                }}
              >
                <AppText style={{ color: theme.success, fontSize: 12, fontWeight: '600' }} variant="caption">
                  {t('settings.security.devices.active')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingBottom: 11 }}>
            <FontPicker />
          </View>
        </View>
      </ScrollView>

      <BiometricPromptModal
        loading={biometricEnrolling}
        onClose={() => setBiometricModalVisible(false)}
        onConfirm={handleConfirmBiometricEnroll}
        visible={biometricModalVisible}
      />
    </View>
  );
}

export function ChangePasswordScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const renderToggle = (visible: boolean, setVisible: (v: boolean) => void) => {
    const Icon = visible ? EyeOff : Eye;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(visible ? 'settings.security.changePassword.hidePassword' : 'settings.security.changePassword.showPassword')} onPress={() => setVisible(!visible)} hitSlop={8} style={{ padding: 8 }}>
        <Icon color={theme.mutedForeground} size={20} />
      </TouchableOpacity>
    );
  };

  const submit = async () => {
    if (newPassword.length < 12) return setError(t('settings.security.changePassword.errorLength'));
    if (newPassword !== confirmPassword) return setError(t('settings.security.changePassword.errorMismatch'));
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.changePassword({ confirmPassword, currentPassword, newPassword });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.security.changePassword.errorSubmit'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        title={t('settings.security.changePassword.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 32,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11 }}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 5,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                  borderRadius: 10,
                  height: 36,
                  justifyContent: 'center',
                  marginRight: 9,
                  width: 36,
                }}
              >
                <LockKeyhole color={isDark ? '#60A5FA' : modernBankingColors.primary} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                  {t('settings.security.changePassword.cardTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                  {t('settings.security.changePassword.cardSubtitle')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 14 }} />

          <View style={{ gap: 12 }}>
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.currentPassword')}
              onChangeText={setCurrentPassword}
              placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
              secureTextEntry={!showCurrent}
              rightAccessory={renderToggle(showCurrent, setShowCurrent)}
              style={{ fontSize: typography.fontSize.base }}
              value={currentPassword}
            />
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.newPassword')}
              onChangeText={setNewPassword}
              placeholder={t('settings.security.changePassword.newPasswordPlaceholder')}
              secureTextEntry={!showNew}
              rightAccessory={renderToggle(showNew, setShowNew)}
              style={{ fontSize: typography.fontSize.base }}
              value={newPassword}
            />
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.confirmPassword')}
              onChangeText={setConfirmPassword}
              placeholder={t('settings.security.changePassword.confirmPasswordPlaceholder')}
              secureTextEntry={!showConfirm}
              rightAccessory={renderToggle(showConfirm, setShowConfirm)}
              style={{ fontSize: typography.fontSize.base }}
              value={confirmPassword}
            />

            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: theme.primaryLight, borderRadius: 8, padding: 12 }}>
              <ShieldCheck color={theme.primary} size={17} />
              <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }}>
                {t('settings.security.changePassword.safetyHint')}
              </AppText>
            </View>
            <ErrorMessage message={error} />

            <AppButton
              disabled={saving || !currentPassword || !newPassword || !confirmPassword}
              loading={saving}
              onPress={() => void submit()}
              style={{ marginTop: 8 }}
            >
              {t('settings.security.changePassword.submit')}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function TransactionPinScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  const renderToggle = (visible: boolean, setVisible: (v: boolean) => void) => {
    const Icon = visible ? EyeOff : Eye;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={visible ? 'Ẩn nội dung' : 'Hiện nội dung'} onPress={() => setVisible(!visible)} hitSlop={8} style={{ padding: 8 }}>
        <Icon color={theme.mutedForeground} size={20} />
      </TouchableOpacity>
    );
  };

  const submit = async () => {
    if (!currentPassword) return setError(t('settings.security.changePassword.currentPasswordPlaceholder'));
    if (!/^\d{6}$/.test(pin)) return setError(t('settings.security.transactionPin.errorLength'));
    if (pin !== confirmPin) return setError(t('settings.security.transactionPin.errorMismatch'));
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.setTransactionPin({ confirmPin, currentPassword, pin });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.security.transactionPin.errorSubmit'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        title={t('settings.security.transactionPin.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: 32,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11 }}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 5,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                  borderRadius: 10,
                  height: 36,
                  justifyContent: 'center',
                  marginRight: 9,
                  width: 36,
                }}
              >
                <KeyRound color={isDark ? '#2DD4BF' : '#0D9488'} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15.5, fontWeight: '700' }} variant="bodyStrong">
                  {t('settings.security.transactionPin.cardTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                  {t('settings.security.transactionPin.cardSubtitle')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 14 }} />

          <View style={{ gap: 12 }}>
            <AppInput
              label={t('settings.security.changePassword.currentPassword')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              onChangeText={setCurrentPassword}
              placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
              secureTextEntry={!showPassword}
              rightAccessory={renderToggle(showPassword, setShowPassword)}
              style={{ fontSize: typography.fontSize.base }}
              value={currentPassword}
            />
            <AppInput
              keyboardType="number-pad"
              label={t('settings.security.transactionPin.newPin')}
              maxLength={6}
              editable={!saving}
              onChangeText={(value) => setPin(value.replace(/\D/g, ''))}
              placeholder={t('settings.security.transactionPin.newPinPlaceholder')}
              secureTextEntry={!showPin}
              rightAccessory={renderToggle(showPin, setShowPin)}
              style={{ fontSize: typography.fontSize.base }}
              value={pin}
            />
            <AppInput
              keyboardType="number-pad"
              label={t('settings.security.transactionPin.confirmPin')}
              maxLength={6}
              editable={!saving}
              onChangeText={(value) => setConfirmPin(value.replace(/\D/g, ''))}
              placeholder={t('settings.security.transactionPin.confirmPinPlaceholder')}
              secureTextEntry={!showConfirmPin}
              rightAccessory={renderToggle(showConfirmPin, setShowConfirmPin)}
              style={{ fontSize: typography.fontSize.base }}
              value={confirmPin}
            />

            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: theme.primaryLight, borderRadius: 8, padding: 12 }}>
              <ShieldCheck color={theme.primary} size={17} />
              <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }}>
                {t('settings.security.transactionPin.safetyHint')}
              </AppText>
            </View>
            <ErrorMessage message={error} />

            <AppButton
              disabled={saving || !currentPassword || pin.length !== 6 || confirmPin.length !== 6}
              loading={saving}
              onPress={() => void submit()}
              style={{ marginTop: 8 }}
            >
              {t('settings.security.transactionPin.submit')}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function SupportScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.supportMsg')} title={t('settings.placeholders.supportTitle')} />;
}

export function BankAccountsScreen() {
  return <LinkedBankAccountScreen />;
}

export function LegalScreen({ title, kind }: { title: string; kind: 'privacy' | 'terms' }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const termsContent = [
    {
      title: '1. Giới thiệu',
      content: 'Chào mừng bạn đến với P2P Lending. Bằng việc đăng ký và sử dụng ứng dụng, bạn đồng ý tuân thủ và bị ràng buộc bởi các Điều khoản Sử dụng này.',
    },
    {
      title: '2. Tài khoản & Bảo mật',
      content: 'Bạn có trách nhiệm bảo mật thông tin tài khoản, mật khẩu và mã PIN giao dịch. Nền tảng sẽ không chịu trách nhiệm cho bất kỳ tổn thất nào phát sinh do việc bạn để lộ thông tin đăng nhập.',
    },
    {
      title: '3. Quyền và Trách nhiệm',
      content: 'P2P Lending hoạt động như một nền tảng công nghệ trung gian kết nối Người Vay và Nhà Đầu Tư. Chúng tôi không đảm bảo hoàn toàn về rủi ro vỡ nợ, mà chỉ cung cấp công cụ thẩm định và nhắc nhở thu hồi nợ.',
    },
    {
      title: '4. Giải quyết tranh chấp',
      content: 'Mọi tranh chấp phát sinh từ việc sử dụng ứng dụng hoặc các giao dịch vay vốn sẽ được ưu tiên giải quyết thông qua thương lượng hòa giải. Nếu không thành công, sự việc sẽ được đưa ra Tòa án nhân dân có thẩm quyền.',
    },
    {
      title: '5. Sửa đổi điều khoản',
      content: 'Chúng tôi có quyền sửa đổi Điều khoản Sử dụng này bất cứ lúc nào. Việc bạn tiếp tục sử dụng ứng dụng sau khi có thay đổi đồng nghĩa với việc bạn chấp nhận các điều khoản mới.',
    },
  ];

  const privacyContent = [
    {
      title: '1. Thu thập dữ liệu',
      content: 'Chúng tôi thu thập các thông tin cá nhân của bạn như CCCD, khuôn mặt (qua quá trình eKYC), số điện thoại và thông tin tài chính để thực hiện thẩm định rủi ro tín dụng.',
    },
    {
      title: '2. Mục đích sử dụng',
      content: 'Dữ liệu của bạn được sử dụng để xác minh danh tính, đánh giá điểm tín dụng, phòng chống gian lận và hỗ trợ kết nối với Nhà Đầu Tư phù hợp.',
    },
    {
      title: '3. Bảo mật thông tin',
      content: 'Chúng tôi cam kết bảo vệ dữ liệu cá nhân của bạn bằng các tiêu chuẩn mã hóa bảo mật cao nhất, và tuyệt đối không bán hoặc chia sẻ dữ liệu cho bên thứ ba vì mục đích tiếp thị.',
    },
    {
      title: '4. Quyền của người dùng',
      content: 'Bạn có quyền yêu cầu trích xuất dữ liệu, sửa đổi thông tin sai sót hoặc xóa vĩnh viễn tài khoản và dữ liệu cá nhân khỏi hệ thống của chúng tôi bất cứ lúc nào.',
    },
  ];

  const content = kind === 'terms' ? termsContent : privacyContent;
  const lastUpdated = kind === 'terms' ? '01/08/2026' : '05/08/2026';

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={`Cập nhật lần cuối: ${lastUpdated}`}
        title={title}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.lg,
          paddingBottom: insets.bottom + spacing.xxxl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: `${theme.primary}15`,
            borderRadius: radii.lg,
            padding: spacing.md,
            marginBottom: spacing.xl,
            borderLeftWidth: 4,
            borderLeftColor: theme.primary,
          }}
        >
          <AppText color="primary" style={{ fontSize: typography.fontSize.sm }} variant="bodyStrong">
            Vui lòng đọc kỹ các điều khoản dưới đây trước khi sử dụng dịch vụ của chúng tôi.
          </AppText>
        </View>

        <View style={{ gap: spacing.xl }}>
          {content.map((section, index) => (
            <View key={index} style={{ gap: spacing.xs }}>
              <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                {section.title}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 12, lineHeight: 22, textAlign: 'justify' }} variant="body">
                {section.content}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ marginTop: spacing.xxxl, alignItems: 'center', opacity: 0.5 }}>
          <ShieldCheck color={theme.foreground} size={32} />
          <AppText style={{ marginTop: spacing.sm, textAlign: 'center' }} variant="caption">
            © 2026 P2P Lending.{'\n'}Bảo mật & An toàn tuyệt đối.
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}
export function LanguageScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.languageMsg')} title={t('settings.placeholders.languageTitle')} />;
}
export function FaqScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.faqMsg')} title={t('settings.placeholders.faqTitle')} />;
}
export function ContactSupportScreen() {
  const { t } = useI18n();
  return <UnsupportedFeature message={t('settings.placeholders.contactMsg')} title={t('settings.placeholders.contactTitle')} />;
}
