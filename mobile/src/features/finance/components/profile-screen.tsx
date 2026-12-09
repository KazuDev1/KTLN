import { modernBankingColors } from '@/theme/tokens';
import { Calendar, ChevronRight, Contact, Home, IdCard, Landmark, Languages, LockKeyhole, LogOut, Moon, Phone, Settings, ShieldCheck, Sun, UserRoundPen, Users } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppText } from '@/components/ui/app-text';
import { AppHeader } from '@/components/navigation/app-header';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useAppTheme } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { LogoutConfirmModal } from '@/components/ui/logout-confirm-modal';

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

function ProfileSwitchPill({ isDark, rightSelected, left, right }: {
  isDark: boolean;
  rightSelected: boolean;
  left: ReactNode;
  right: ReactNode;
}) {
  const animValue = useState(() => new Animated.Value(rightSelected ? 1 : 0))[0];

  useEffect(() => {
    Animated.spring(animValue, {
      toValue: rightSelected ? 1 : 0,
      useNativeDriver: true,
      bounciness: 4,
      speed: 16,
    }).start();
  }, [rightSelected, animValue]);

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
        {left}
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
        {right}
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
      router.replace('/welcome');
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
              <ProfileSwitchPill
                isDark={isDark}
                rightSelected={locale === 'en'}
                left={<Text style={{ fontSize: 14 }}>🇻🇳</Text>}
                right={<Text style={{ fontSize: 14 }}>🇬🇧</Text>}
              />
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
              <ProfileSwitchPill
                isDark={isDark}
                rightSelected={isDark}
                left={<Sun color={modernBankingColors.warning} size={15} strokeWidth={2.2} />}
                right={<Moon color={isDark ? modernBankingColors.textSecondary : modernBankingColors.textMuted} size={14} strokeWidth={2.2} />}
              />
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
