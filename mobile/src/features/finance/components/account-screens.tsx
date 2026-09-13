import {
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  ChevronRight,
  CircleAlert,
  CircleDollarSign,
  Contact,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  Home,
  IdCard,
  KeyRound,
  Landmark,
  LockKeyhole,
  LogOut,
  MonitorCog,
  Moon,
  Phone,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  UserRoundPen,
  Users,
  WalletCards,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, StatusBadge } from '@/components/finance/finance-ui';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatSignedVnd } from '@/features/finance/utils/formatters';
import { useAppTheme, type ThemeMode } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { radii, spacing, typography, iconSizes } from '@/theme/tokens';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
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
  const resource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  return <AppScreen title="Giao dịch" subtitle="Các yêu cầu thanh toán được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((payment) => <InfoCard key={payment.id}><ListRow icon={CircleDollarSign} subtitle={new Date(payment.createdAt).toLocaleString('vi-VN')} title={payment.type} tone={payment.status === 'COMPLETED' ? 'success' : 'primary'} value={formatSignedVnd(-Number(payment.amount))} /><StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} /></InfoCard>) : <EmptyState message="Bạn chưa có giao dịch nào." title="Chưa có giao dịch" />}</AppScreen>;
}

export { NotificationsScreen } from './notifications-screen';

export function GradientHeader({
  title,
  subtitle,
  onBack,
  rightIcon: RightIcon,
  onRightPress,
}: {
  title: string;
  subtitle: string;
  onBack?: () => void;
  rightIcon?: any;
  onRightPress?: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ width: '100%' }}>
      <LinearGradient
        colors={[theme.primary, `${theme.primary}D8`]}
        end={{ x: 0, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={{
          paddingTop: Math.max(insets.top, 12) + 6,
          paddingBottom: 14,
          paddingHorizontal: 16,
          width: '100%',
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          {onBack ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onBack}
              style={{
                alignItems: 'center',
                backgroundColor: '#FFFFFF',
                borderRadius: 18,
                elevation: 4,
                height: 36,
                justifyContent: 'center',
                shadowColor: '#000',
                shadowOffset: { height: 2, width: 0 },
                shadowOpacity: 0.18,
                shadowRadius: 4,
                width: 36,
              }}
            >
              <ArrowLeft color={theme.primary} size={18} />
            </TouchableOpacity>
          ) : null}

          <View style={{ flex: 1 }}>
            <AppText style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '700', lineHeight: 24 }} variant="title">
              {title}
            </AppText>
            <AppText style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 1 }} variant="caption">
              {subtitle}
            </AppText>
          </View>

          {RightIcon && onRightPress ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onRightPress}
              style={{
                alignItems: 'center',
                backgroundColor: 'rgba(255,255,255,0.2)',
                borderRadius: 18,
                height: 36,
                justifyContent: 'center',
                width: 36,
              }}
            >
              <RightIcon color="#FFFFFF" size={18} />
            </TouchableOpacity>
          ) : null}
        </View>
      </LinearGradient>
    </View>
  );
}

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
        experimentalBlurMethod="dimezisBlurView"
        intensity={80}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - headerHeight) > 1) {
            setHeaderHeight(h);
          }
        }}
        style={{
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(248, 250, 252, 0.82)',
          borderBottomColor: isDark ? '#374151' : '#CBD5E1',
          borderBottomWidth: 1,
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
          paddingHorizontal: 16,
          paddingTop: headerHeight + 18,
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

function formatDob(dateStr?: string | null): string {
  if (!dateStr) return 'Chưa cập nhật';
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

export function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode, setMode } = useAppTheme();
  const { locale, setLocale } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const clearSession = useAuthStore((state) => state.clearSession);
  const profile = useEkycStore((state) => state.profile);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);

  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';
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

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  const isDataLoading = !isAuthHydrated || !isEkycHydrated || isLoading;

  async function performLogout() {
    await authService.logout();
    clearSession();
    router.replace('/login');
  }

  function handleLogout() {
    Alert.alert(
      'Đăng xuất',
      'Bạn có chắc chắn muốn đăng xuất khỏi tài khoản LENDMATE?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: () => void performLogout(),
        },
      ],
    );
  }

  const isApproved = profile?.status === 'approved';
  const ekycStatusText = isApproved ? 'Đã xác minh' : 'Chưa xác thực';

  const infoRows = [
    {
      icon: <Contact color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'Họ và tên',
      value: profile?.fullName
        ? profile.fullName.toUpperCase()
        : currentUser?.fullName
          ? currentUser.fullName.toUpperCase()
          : 'Chưa cập nhật',
      skeletonWidth: 130,
      isMultiline: false,
    },
    {
      icon: <Phone color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'Số điện thoại',
      value: currentUser?.phoneNumber || 'Chưa cập nhật',
      skeletonWidth: 95,
      isMultiline: false,
    },
    {
      icon: <IdCard color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'CMND/CCCD',
      value: profile?.citizenId || 'Chưa cập nhật',
      skeletonWidth: 105,
      isMultiline: false,
    },
    {
      icon: <Calendar color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'Ngày sinh',
      value: formatDob(profile?.dateOfBirth),
      skeletonWidth: 80,
      isMultiline: false,
    },
    {
      icon: <Users color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'Giới tính',
      value: profile?.gender
        ? profile.gender === 'male' || profile.gender === 'MALE' || profile.gender === 'Nam'
          ? 'Nam'
          : 'Nữ'
        : 'Chưa cập nhật',
      skeletonWidth: 45,
      isMultiline: false,
    },
    {
      icon: <Home color={isDark ? '#9CA3AF' : '#6B7280'} size={15} />,
      label: 'Địa chỉ thường trú',
      value: profile?.permanentAddress || 'Chưa cập nhật',
      skeletonWidth: 160,
      isMultiline: true,
    },
  ];

  const [headerHeight, setHeaderHeight] = useState(Math.max(insets.top, 8) + 60);

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header thương hiệu phẳng (Flat Brand Header) - có hiệu ứng Blur */}
      <BlurView
        experimentalBlurMethod="dimezisBlurView"
        intensity={80}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0 && Math.abs(h - headerHeight) > 1) {
            setHeaderHeight(h);
          }
        }}
        style={{
          backgroundColor: isDark ? 'rgba(15, 23, 42, 0.78)' : 'rgba(248, 250, 252, 0.82)',
          borderBottomColor: isDark ? '#374151' : '#CBD5E1',
          borderBottomWidth: 1,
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
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <View style={{ alignItems: 'center', flexDirection: 'row' }}>
              <AppText style={{ color: theme.primary, fontSize: 18, fontWeight: '800', letterSpacing: 0.5 }}>
                LEND<AppText style={{ color: theme.foreground, fontSize: 18, fontWeight: '800' }}>MATE</AppText>
              </AppText>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 1 }}>
              Thông tin cá nhân & Thiết lập tài khoản
            </AppText>
          </View>
          <Pressable
            accessibilityLabel="Cập nhật hồ sơ"
            accessibilityRole="button"
            onPress={() => router.push('/(app)/ekyc')}
            style={({ pressed }) => ({
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F3F4F6',
              borderRadius: 8,
              opacity: pressed ? 0.7 : 1,
              padding: 5,
            })}
          >
            <UserRoundPen color={theme.mutedForeground} size={16} />
          </Pressable>
        </View>
      </BlurView>

      <ScrollView
        bounces={false}
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: Math.max(insets.bottom, 12) + 16,
          paddingHorizontal: 16,
          paddingTop: headerHeight + 18,
        }}
        overScrollMode="never"
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
      >
        <View style={{ maxWidth: 520, width: '100%' }}>
          {/* Section 1: Thông tin cá nhân (Dạng Flat không dùng Card) */}
          <View style={{ width: '100%' }}>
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
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : '#E0F2FE',
                    borderRadius: 8,
                    height: 32,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 32,
                  }}
                >
                  <Contact color={isDark ? '#60A5FA' : '#0284C7'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin cá nhân
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    Xác thực giúp bảo vệ tài khoản
                  </AppText>
                </View>
              </View>

              {isDataLoading ? (
                <Animated.View
                  style={{
                    backgroundColor: theme.border,
                    borderRadius: 6,
                    height: 18,
                    opacity: pulseAnim,
                    width: 64,
                  }}
                />
              ) : (
                <View
                  style={{
                    backgroundColor: isApproved
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.15)'
                        : '#ECFDF5'
                      : isDark
                        ? 'rgba(156, 163, 175, 0.15)'
                        : '#F3F4F6',
                    borderColor: isApproved
                      ? isDark
                        ? 'rgba(16, 185, 129, 0.35)'
                        : '#A7F3D0'
                      : theme.border,
                    borderRadius: 6,
                    borderWidth: 1,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                  }}
                >
                  <AppText
                    style={{
                      color: isApproved ? '#059669' : '#6B7280',
                      fontSize: 9.5,
                      fontWeight: '600',
                    }}
                    variant="caption"
                  >
                    {ekycStatusText}
                  </AppText>
                </View>
              )}
            </View>

            {/* Đường phân cách hairline dưới tiêu đề mục */}
            <View
              style={{
                borderBottomColor: theme.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                marginBottom: 2,
              }}
            />

            {/* Các hàng thông tin cá nhân dạng Flat */}
            {infoRows.map((row, index) => (
              <View key={index}>
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 32,
                    paddingVertical: 5.5,
                  }}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 0, gap: 8 }}>
                    {row.icon}
                    <AppText
                      style={{
                        fontSize: 11,
                        fontWeight: '700',
                      }}
                      variant="bodyStrong"
                    >
                      {row.label}
                    </AppText>
                  </View>

                  {isDataLoading ? (
                    row.isMultiline ? (
                      <View style={{ alignItems: 'flex-end', flex: 1, gap: 2, marginLeft: 12 }}>
                        <Animated.View
                          style={{
                            backgroundColor: theme.border,
                            borderRadius: 4,
                            height: 10,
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
                            width: 65,
                          }}
                        />
                      </View>
                    ) : (
                      <Animated.View
                        style={{
                          backgroundColor: theme.border,
                          borderRadius: 4,
                          height: 11,
                          marginLeft: 12,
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
                          row.value === 'Chưa cập nhật' || row.value === 'Chưa liên kết'
                            ? '#9CA3AF'
                            : theme.foreground,
                        flex: 1,
                        fontSize: 11,
                        fontWeight: '600',
                        marginLeft: 12,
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

          {/* Section 2: Cài đặt & Tiện ích (Dạng Flat không dùng Card) */}
          <View style={{ marginTop: 14, width: '100%' }}>
            {/* Header mục Cài đặt & Tiện ích */}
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
                  <Settings color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Cài đặt & Tiện ích
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 10, marginTop: 1 }} variant="caption">
                    Tùy chỉnh tài khoản & liên kết
                  </AppText>
                </View>
              </View>
            </View>

            {/* Đường phân cách hairline dưới tiêu đề mục */}
            <View
              style={{
                borderBottomColor: theme.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                marginBottom: 2,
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
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <ShieldCheck color={isApproved ? '#0D9488' : isDark ? '#9CA3AF' : '#6B7280'} size={14} />
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Xác thực eKYC
                </AppText>
              </View>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                <AppText
                  style={{
                    color: isApproved ? '#0D9488' : '#9CA3AF',
                    fontSize: 10.5,
                    fontWeight: '600',
                  }}
                >
                  {ekycStatusText}
                </AppText>
                <ChevronRight color="#9CA3AF" size={13} />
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
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <Landmark color={isDark ? '#9CA3AF' : '#6B7280'} size={14} />
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Liên kết tài khoản ngân hàng
                </AppText>
              </View>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
                <AppText
                  style={{
                    color: '#0D9488',
                    fontSize: 10.5,
                    fontWeight: '600',
                  }}
                >
                  Đã liên kết
                </AppText>
                <ChevronRight color="#9CA3AF" size={13} />
              </View>
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 3: Ngôn ngữ (Toggle VI / EN trực tiếp) */}
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: locale === 'en' }}
              onPress={() => void setLocale(locale === 'vi' ? 'en' : 'vi')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <Globe color={isDark ? '#9CA3AF' : '#6B7280'} size={14} />
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Ngôn ngữ: {locale === 'vi' ? 'Tiếng Việt (VI)' : 'English (EN)'}
                </AppText>
              </View>
              <View
                pointerEvents="none"
                style={{
                  alignItems: 'flex-end',
                  height: 20,
                  justifyContent: 'center',
                  width: 36,
                }}
              >
                <Switch
                  ios_backgroundColor={isDark ? '#374151' : '#E5E7EB'}
                  style={{
                    marginRight: -4,
                    marginVertical: -8,
                    transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }],
                  }}
                  thumbColor="#FFFFFF"
                  trackColor={{ false: isDark ? '#374151' : '#D1D5DB', true: theme.primary }}
                  value={locale === 'en'}
                />
              </View>
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 4: Giao diện Sáng / Tối (Toggle theme trực tiếp) */}
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: isDark }}
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                {isDark ? (
                  <Moon color="#F59E0B" size={14} />
                ) : (
                  <Sun color="#F59E0B" size={14} />
                )}
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Giao diện {isDark ? 'Tối' : 'Sáng'}
                </AppText>
              </View>
              <View
                pointerEvents="none"
                style={{
                  alignItems: 'flex-end',
                  height: 20,
                  justifyContent: 'center',
                  width: 36,
                }}
              >
                <Switch
                  ios_backgroundColor={isDark ? '#374151' : '#E5E7EB'}
                  style={{
                    marginRight: -4,
                    marginVertical: -8,
                    transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }],
                  }}
                  thumbColor="#FFFFFF"
                  trackColor={{ false: isDark ? '#374151' : '#D1D5DB', true: theme.primary }}
                  value={isDark}
                />
              </View>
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
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <LockKeyhole color={isDark ? '#9CA3AF' : '#6B7280'} size={14} />
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Cài đặt & bảo mật
                </AppText>
              </View>
              <ChevronRight color="#9CA3AF" size={13} />
            </Pressable>
            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            {/* Hàng 6: Hồ sơ tài chính */}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/profile/financial-risk' as never)}
              style={({ pressed }) => ({
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 32,
                opacity: pressed ? 0.75 : 1,
                paddingVertical: 5.5,
              })}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <CircleDollarSign color={isDark ? '#9CA3AF' : '#6B7280'} size={14} />
                <AppText color="foreground" style={{ fontSize: 11 }} variant="body">
                  Hồ sơ tài chính
                </AppText>
              </View>
              <ChevronRight color="#9CA3AF" size={13} />
            </Pressable>
          </View>

          {/* Nút Đăng xuất dạng flat pill pastel red giống hệt ảnh tham khảo */}
          <Pressable
            accessibilityRole="button"
            onPress={handleLogout}
            style={({ pressed }) => ({
              alignItems: 'center',
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEE2E2',
              borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA',
              borderRadius: 10,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 6,
              justifyContent: 'center',
              marginBottom: 12,
              marginTop: 16,
              opacity: pressed ? 0.8 : 1,
              paddingVertical: 8.5,
              width: '100%',
            })}
          >
            <AppText
              style={{
                color: '#DC2626',
                fontSize: 13,
                fontWeight: '700',
              }}
              variant="bodyStrong"
            >
              Đăng xuất
            </AppText>
            <LogOut color="#DC2626" size={14} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

export function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const currentUser = useAuthStore((state) => state.currentUser);
  const { mode, setMode } = useAppTheme();
  const { locale: language, setLocale: setLanguage, t } = useI18n();

  const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
    { label: t('settings.theme.light'), mode: 'light', Icon: Sun },
    { label: t('settings.theme.dark'), mode: 'dark', Icon: Moon },
    { label: t('settings.theme.system'), mode: 'system', Icon: MonitorCog },
  ];

  const securityRows = [
    ...(currentUser?.role === 'investor' ? [{
      icon: <ArrowLeftRight color="#6B7280" size={iconSizes.lg} />,
      label: 'Đặt lệnh tự động',
      onPress: () => router.push('/settings/orders'),
    }] : []),
    {
      icon: <LockKeyhole color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.securityAndAccount.items.securityAndPassword'),
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <WalletCards color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.securityAndAccount.items.walletAndBank'),
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.securityAndAccount.items.ekyc'),
      onPress: () => router.push('/(app)/ekyc'),
    },
  ];

  const supportRows = [
    {
      icon: <CircleAlert color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.infoAndSupport.items.terms'),
      onPress: () => router.push('/settings/terms'),
    },
    {
      icon: <Globe color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.infoAndSupport.items.privacy'),
      onPress: () => router.push('/settings/privacy'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.infoAndSupport.items.risk'),
      onPress: () => router.push('/settings/risk-disclosure'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('settings.subtitle')}
        title={t('settings.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 1,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 4,
                  }}
                >
                  <Image
                    source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.theme.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.theme.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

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
                        backgroundColor: selected ? `${theme.primary}12` : theme.background,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 12,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 44,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <Icon color={selected ? theme.primary : theme.mutedForeground} size={iconSizes.base} />
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: typography.fontSize.base,
                        fontWeight: selected ? '600' : '400',
                      }}
                      variant="caption"
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                  }}
                >
                  <Globe color="#2563EB" size={iconSizes.xl} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.language.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.language.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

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
                        backgroundColor: selected ? `${theme.primary}12` : theme.background,
                        borderColor: selected ? theme.primary : theme.border,
                        borderRadius: 12,
                        borderWidth: 1,
                        flex: 1,
                        flexDirection: 'row',
                        gap: 6,
                        justifyContent: 'center',
                        minHeight: 44,
                        opacity: pressed ? 0.8 : 1,
                        paddingHorizontal: 8,
                      },
                    ]}
                  >
                    <AppText style={{ fontSize: typography.fontSize.base }}>{flag}</AppText>
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: typography.fontSize.base,
                        fontWeight: selected ? '600' : '400',
                      }}
                      variant="caption"
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                  }}
                >
                  <LockKeyhole color="#2563EB" size={iconSizes.xl} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.securityAndAccount.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.securityAndAccount.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {securityRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={iconSizes.base} />
                </Pressable>
                {index < securityRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                  }}
                >
                  <CircleAlert color="#2563EB" size={iconSizes.xl} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.infoAndSupport.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.infoAndSupport.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {supportRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={iconSizes.base} />
                </Pressable>
                {index < supportRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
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
  const { t } = useI18n();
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
      icon: <LockKeyhole color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.security.passwordAndPin.changePassword'),
      onPress: () => router.push('/settings/change-password'),
    },
    {
      icon: <KeyRound color="#6B7280" size={iconSizes.lg} />,
      label: t('settings.security.passwordAndPin.transactionPin'),
      onPress: () => router.push('/settings/transaction-pin'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={iconSizes.lg} />,
      label: 'Smart OTP',
      onPress: () => router.push('/settings/smart-otp'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        subtitle={t('settings.security.subtitle')}
        title={t('settings.security.title')}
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
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 4,
                  }}
                >
                  <Image
                    source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Mật khẩu & Mã PIN
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    Quản lý thông tin bảo vệ tài khoản
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {securityPasswordRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={iconSizes.base} />
                </Pressable>
                {index < securityPasswordRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomWidth: 1,
                      borderBottomColor: theme.border,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                  }}
                >
                  <Fingerprint color="#2563EB" size={iconSizes.xl} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.biometrics.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.security.biometrics.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: 8,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
                <Fingerprint color="#6B7280" size={iconSizes.lg} />
                <View style={{ flex: 1 }}>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                    {t('settings.security.biometrics.login')}
                  </AppText>
                </View>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor="#FFFFFF"
                onValueChange={toggleBiometricLogin}
                value={isBiometricLoginEnabled}
              />
            </View>

            <View
              style={{
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                borderStyle: 'dashed',
              }}
            />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: 8,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
                <ShieldCheck color="#6B7280" size={iconSizes.lg} />
                <View style={{ flex: 1 }}>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                    {t('settings.security.biometrics.transaction')}
                  </AppText>
                </View>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor="#FFFFFF"
                onValueChange={setBiometricTx}
                value={biometricTx}
              />
            </View>
          </View>

          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 4,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                  }}
                >
                  <Smartphone color="#2563EB" size={iconSizes.xl} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.devices.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.security.devices.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: 8,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 10 }}>
                <Smartphone color="#6B7280" size={iconSizes.lg} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.sm, fontWeight: '600' }} variant="bodyStrong">
                    {currentDevice.displayName}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                    {[currentDevice.osName, currentDevice.osVersion].filter(Boolean).join(' ')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                    {t('settings.security.devices.thisDevice')}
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
                  paddingVertical: 3,
                }}
              >
                <AppText style={{ color: theme.success, fontSize: 11, fontWeight: '600' }} variant="caption">
                  {t('settings.security.devices.active')}
                </AppText>
              </View>
            </View>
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
      <TouchableOpacity onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 4 }}>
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
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle={t('settings.security.changePassword.headerSubtitle')}
        title={t('settings.security.changePassword.title')}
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
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 10,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 4,
                  }}
                >
                  <Image
                    source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.changePassword.cardTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.security.changePassword.cardSubtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              <AppInput
                label={t('settings.security.changePassword.currentPassword')}
                onChangeText={setCurrentPassword}
                placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
                secureTextEntry={!showCurrent}
                rightAccessory={renderToggle(showCurrent, setShowCurrent)}
                style={{ fontSize: typography.fontSize.base }}
                value={currentPassword}
              />
              <AppInput
                label={t('settings.security.changePassword.newPassword')}
                onChangeText={setNewPassword}
                placeholder={t('settings.security.changePassword.newPasswordPlaceholder')}
                secureTextEntry={!showNew}
                rightAccessory={renderToggle(showNew, setShowNew)}
                style={{ fontSize: typography.fontSize.base }}
                value={newPassword}
              />
              <AppInput
                label={t('settings.security.changePassword.confirmPassword')}
                onChangeText={setConfirmPassword}
                placeholder={t('settings.security.changePassword.confirmPasswordPlaceholder')}
                secureTextEntry={!showConfirm}
                rightAccessory={renderToggle(showConfirm, setShowConfirm)}
                style={{ fontSize: typography.fontSize.base }}
                value={confirmPassword}
              />

              <ErrorMessage message={error} />

              <AppButton
                disabled={!currentPassword || !newPassword || !confirmPassword}
                loading={saving}
                onPress={() => void submit()}
                style={{ marginTop: 8 }}
              >
                {t('settings.security.changePassword.submit')}
              </AppButton>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function TransactionPinScreen() {
  const router = useRouter();
  const theme = useTheme();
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
      <TouchableOpacity onPress={() => setVisible(!visible)} hitSlop={10} style={{ padding: 4 }}>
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
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle={t('settings.security.transactionPin.headerSubtitle')}
        title={t('settings.security.transactionPin.title')}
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
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 10,
              width: '100%',
            }}
          >
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: '#EFF6FF',
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 4,
                  }}
                >
                  <Image
                    source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    {t('settings.security.transactionPin.cardTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    {t('settings.security.transactionPin.cardSubtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              <AppInput
                label={t('settings.security.changePassword.currentPassword')}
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
                onChangeText={setPin}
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
                onChangeText={setConfirmPin}
                placeholder={t('settings.security.transactionPin.confirmPinPlaceholder')}
                secureTextEntry={!showConfirmPin}
                rightAccessory={renderToggle(showConfirmPin, setShowConfirmPin)}
                style={{ fontSize: typography.fontSize.base }}
                value={confirmPin}
              />

              <ErrorMessage message={error} />

              <AppButton
                disabled={!currentPassword || pin.length !== 6 || confirmPin.length !== 6}
                loading={saving}
                onPress={() => void submit()}
                style={{ marginTop: 8 }}
              >
                {t('settings.security.transactionPin.submit')}
              </AppButton>
            </View>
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
