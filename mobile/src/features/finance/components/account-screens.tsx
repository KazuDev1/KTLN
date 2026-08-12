import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  ChevronRight,
  CircleAlert,
  CircleDollarSign,
  Contact,
  CreditCard,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  History,
  Home,
  IdCard,
  KeyRound,
  Landmark,
  LockKeyhole,
  LogOut,
  MonitorCog,
  Moon,
  Phone,
  Receipt,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  WalletCards,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
import { LinkedBankAccountScreen } from '@/features/finance/components/linked-bank-account-screen';

function UnsupportedFeature({ title, message }: { title: string; message: string }) {
  return <AppScreen title={title}><EmptyState message={message} title="Chức năng chưa khả dụng" /></AppScreen>;
}

export function WalletOverviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const profile = useEkycStore((state) => state.profile);
  const [showBalance, setShowBalance] = useState(true);
  const paymentsResource = useFinanceResource(useCallback(() => financeApi.payments(), []));

  const isVerified = profile?.status === 'approved';

  const walletActions = [
    {
      icon: <ArrowDownLeft color="#10B981" size={22} />,
      bgColor: '#D1FAE5',
      label: 'Nạp tiền',
      onPress: () => router.push('/wallet/deposit'),
    },
    {
      icon: <ArrowUpRight color="#2563EB" size={22} />,
      bgColor: '#DBEAFE',
      label: 'Rút tiền',
      onPress: () => router.push('/wallet/withdraw'),
    },
    {
      icon: <CreditCard color="#8B5CF6" size={22} />,
      bgColor: '#F3E8FF',
      label: 'Ngân hàng',
      onPress: () => router.push('/wallet/add-bank-account'),
    },
    {
      icon: <History color="#F59E0B" size={22} />,
      bgColor: '#FEF3C7',
      label: 'Lịch sử',
      onPress: () => router.push('/(app)/(tabs)/transactions'),
    },
  ];

  const utilityRows = [
    {
      icon: <ArrowDownLeft color="#10B981" size={18} />,
      label: 'Nạp tiền vào ví',
      subtitle: 'Chuyển khoản ngân hàng hoặc qua cổng thanh toán',
      onPress: () => router.push('/wallet/deposit'),
    },
    {
      icon: <ArrowUpRight color="#2563EB" size={18} />,
      label: 'Rút tiền về tài khoản',
      subtitle: 'Rút tiền về tài khoản ngân hàng chính chủ',
      onPress: () => router.push('/wallet/withdraw'),
    },
    {
      icon: <Landmark color="#8B5CF6" size={18} />,
      label: 'Tài khoản ngân hàng liên kết',
      subtitle: 'Quản lý tài khoản nhận tiền rút',
      onPress: () => router.push('/wallet/bank-accounts'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={18} />,
      label: 'Hạn mức giao dịch',
      value: '100.000.000 ₫/ngày',
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle="Quản lý số dư, nạp tiền và rút tiền về tài khoản"
        title="Ví & Nạp/rút tiền"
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
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {/* Card 1: Thẻ tổng quan số dư (Wallet Hero Card) */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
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
                  <WalletCards color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Tài khoản thanh toán mô phỏng
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Tài khoản khả dụng
                  </AppText>
                </View>
              </View>
              <View
                style={{
                  backgroundColor: isVerified ? '#10B98118' : '#F59E0B18',
                  borderColor: isVerified ? '#10B981' : '#F59E0B',
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <AppText
                  style={{ color: isVerified ? '#10B981' : '#F59E0B', fontSize: 11, fontWeight: '600' }}
                  variant="caption"
                >
                  {isVerified ? 'Đã xác thực' : 'Chờ eKYC'}
                </AppText>
              </View>
            </View>

            {/* Solid separator */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 16 }} />

            {/* Total Balance Area */}
            <View style={{ alignItems: 'center', marginVertical: 4 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
                  Tổng số dư khả dụng
                </AppText>
                <TouchableOpacity activeOpacity={0.7} onPress={() => setShowBalance(!showBalance)}>
                  {showBalance ? <Eye color="#6B7280" size={16} /> : <EyeOff color="#6B7280" size={16} />}
                </TouchableOpacity>
              </View>

              <AppText style={{ color: theme.primary, fontSize: 30, fontWeight: '800', marginTop: 4 }}>
                {showBalance ? '0 ₫' : '•••••••• ₫'}
              </AppText>

              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 16, marginTop: 12 }}>
                <View style={{ alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                    Khả dụng
                  </AppText>
                  <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                    {showBalance ? '0 ₫' : '•••• ₫'}
                  </AppText>
                </View>
                <View style={{ height: 20, width: 1, backgroundColor: theme.border }} />
                <View style={{ alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                    Đang đầu tư
                  </AppText>
                  <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                    {showBalance ? '0 ₫' : '•••• ₫'}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Dashed Separator */}
            <View
              style={{
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                borderStyle: 'dashed',
                marginVertical: 16,
              }}
            />

            {/* Action Buttons Grid */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
              {walletActions.map((action, idx) => (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.7}
                  onPress={action.onPress}
                  style={{ alignItems: 'center', gap: 6 }}
                >
                  <View
                    style={{
                      alignItems: 'center',
                      backgroundColor: action.bgColor,
                      borderRadius: 14,
                      height: 48,
                      justifyContent: 'center',
                      width: 48,
                    }}
                  >
                    {action.icon}
                  </View>
                  <AppText style={{ fontSize: 12, fontWeight: '600' }} variant="caption">
                    {action.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Card 2: Tiện ích & Dịch vụ ví */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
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
                  <Settings color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Dịch vụ & Tiện ích ví
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Nạp rút và quản lý tài khoản liên kết
                  </AppText>
                </View>
              </View>
            </View>

            {/* Solid separator */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Utility Rows */}
            {utilityRows.map((row, index) => (
              <View key={index}>
                <TouchableOpacity
                  activeOpacity={row.onPress ? 0.7 : 1}
                  disabled={!row.onPress}
                  onPress={row.onPress}
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 12,
                  }}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
                    {row.icon}
                    <View style={{ flex: 1 }}>
                      <AppText style={{ fontSize: 14 }} variant="body">
                        {row.label}
                      </AppText>
                      {row.subtitle ? (
                        <AppText color="mutedForeground" style={{ fontSize: 11, marginTop: 1 }} variant="caption">
                          {row.subtitle}
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                  {row.value ? (
                    <AppText style={{ fontSize: 13, fontWeight: '600' }} variant="bodyStrong">
                      {row.value}
                    </AppText>
                  ) : (
                    <ChevronRight color="#9CA3AF" size={18} />
                  )}
                </TouchableOpacity>
                {index < utilityRows.length - 1 ? (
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

          {/* Card 3: Lịch sử nạp/rút gần đây */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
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
                  <Receipt color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Giao dịch gần đây
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Nhật ký nạp và rút tiền
                  </AppText>
                </View>
              </View>
              <TouchableOpacity activeOpacity={0.7} onPress={() => router.push('/(app)/(tabs)/transactions')}>
                <AppText style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }} variant="caption">
                  Xem tất cả
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Solid separator */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Payment List Content */}
            {paymentsResource.loading ? (
              <LoadingState />
            ) : paymentsResource.error ? (
              <ErrorState message={apiErrorMessage(paymentsResource.error)} onRetry={paymentsResource.reload} />
            ) : paymentsResource.data?.length ? (
              (() => {
                const payments = paymentsResource.data;
                return payments.slice(0, 5).map((payment, index) => (
                  <View key={payment.id || index}>
                    <View
                      style={{
                        alignItems: 'center',
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingVertical: 12,
                      }}
                    >
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                        <CircleDollarSign color="#2563EB" size={20} />
                        <View>
                          <AppText style={{ fontSize: 13, fontWeight: '600' }} variant="body">
                            {payment.type}
                          </AppText>
                          <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                            {new Date(payment.createdAt).toLocaleString('vi-VN')}
                          </AppText>
                        </View>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                          {formatSignedVnd(-Number(payment.amount))}
                        </AppText>
                        <StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} />
                      </View>
                    </View>
                    {index < Math.min(payments.length, 5) - 1 ? (
                      <View
                        style={{
                          borderBottomWidth: 1,
                          borderBottomColor: theme.border,
                          borderStyle: 'dashed',
                        }}
                      />
                    ) : null}
                  </View>
                ));
              })()
            ) : (
              <EmptyState message="Bạn chưa thực hiện giao dịch nạp/rút nào." title="Chưa có giao dịch" />
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function TransactionsScreen() {
  const resource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  return <AppScreen title="Giao dịch" subtitle="Các yêu cầu thanh toán được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((payment) => <InfoCard key={payment.id}><ListRow icon={CircleDollarSign} subtitle={new Date(payment.createdAt).toLocaleString('vi-VN')} title={payment.type} tone={payment.status === 'COMPLETED' ? 'success' : 'primary'} value={formatSignedVnd(-Number(payment.amount))} /><StatusBadge label={payment.status} tone={payment.status === 'COMPLETED' ? 'success' : 'warning'} /></InfoCard>) : <EmptyState message="Bạn chưa có giao dịch nào." title="Chưa có giao dịch" />}</AppScreen>;
}

export function NotificationsScreen() {
  const resource = useFinanceResource(useCallback(() => financeApi.notifications(), []));
  return <AppScreen title="Thông báo" subtitle="Thông báo được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((notification) => <InfoCard key={notification.id}><ListRow icon={Bell} subtitle={notification.body} title={notification.title} value={notification.readAt ? 'Đã đọc' : 'Mới'} /><AppText color="mutedForeground" variant="caption">{new Date(notification.createdAt).toLocaleString('vi-VN')}</AppText></InfoCard>) : <EmptyState message="Không có thông báo mới." title="Thông báo trống" />}</AppScreen>;
}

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
  const pulseAnim = useState(new Animated.Value(0.3))[0];

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.3, duration: 1000, useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim]);

  const renderRow = (key: number) => (
    <View key={key}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <Animated.View style={{ height: iconSizes.lg, width: iconSizes.lg, borderRadius: 9, backgroundColor: theme.border, opacity: pulseAnim }} />
          <Animated.View style={{ height: 12, width: 100, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
        </View>
        <Animated.View style={{ height: 12, width: 120, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
      </View>
      {key < 5 ? <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} /> : null}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, alignItems: 'center' }} showsVerticalScrollIndicator={false}>
      <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
        {/* Card 1 Skeleton */}
        <View style={{ backgroundColor: theme.input, borderColor: theme.border, borderRadius: 16, borderWidth: 1, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 4, width: '100%' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <Animated.View style={{ height: 34, width: 34, borderRadius: 10, backgroundColor: theme.border, marginRight: 12, opacity: pulseAnim }} />
              <View style={{ flex: 1, gap: 6 }}>
                <Animated.View style={{ height: typography.fontSize.base, width: 120, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
                <Animated.View style={{ height: typography.fontSize.sm, width: 180, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
              </View>
            </View>
            <Animated.View style={{ height: 20, width: 70, borderRadius: 12, backgroundColor: theme.border, opacity: pulseAnim }} />
          </View>
          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />
          {[0, 1, 2, 3, 4, 5].map(renderRow)}
        </View>

        {/* Card 2 Skeleton */}
        <View style={{ backgroundColor: theme.input, borderColor: theme.border, borderRadius: 16, borderWidth: 1, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 4, width: '100%' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <Animated.View style={{ height: 34, width: 34, borderRadius: 10, backgroundColor: theme.border, marginRight: 12, opacity: pulseAnim }} />
              <View style={{ flex: 1, gap: 6 }}>
                <Animated.View style={{ height: typography.fontSize.base, width: 120, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
                <Animated.View style={{ height: typography.fontSize.sm, width: 180, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
              </View>
            </View>
          </View>
          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />
          {[0, 1, 2, 3].map((key) => (
             <View key={key}>
               <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
                 <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                   <Animated.View style={{ height: iconSizes.lg, width: iconSizes.lg, borderRadius: 9, backgroundColor: theme.border, opacity: pulseAnim }} />
                   <Animated.View style={{ height: 12, width: 120, borderRadius: 4, backgroundColor: theme.border, opacity: pulseAnim }} />
                 </View>
                 <Animated.View style={{ height: 12, width: 12, borderRadius: 6, backgroundColor: theme.border, opacity: pulseAnim }} />
               </View>
               {key < 3 ? <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} /> : null}
             </View>
          ))}
        </View>
        <Animated.View style={{ height: 48, width: '100%', borderRadius: 14, backgroundColor: theme.border, opacity: pulseAnim }} />
      </View>
    </ScrollView>
  );
}

export function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const clearSession = useAuthStore((state) => state.clearSession);
  const profile = useEkycStore((state) => state.profile);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);

  async function logout() {
    await authService.logout();
    clearSession();
    router.replace('/login');
  }

  const ekycStatusText =
    profile?.status === 'approved'
      ? 'Đã xác thực'
      : profile?.status === 'pending'
        ? 'Đang chờ duyệt'
        : profile?.status === 'needs_update'
          ? 'Cần bổ sung'
          : 'Chưa xác thực';

  const ekycStatusColor =
    profile?.status === 'approved'
      ? theme.success
      : profile?.status === 'pending'
        ? theme.warning
        : profile?.status === 'needs_update'
          ? theme.destructive
          : '#9CA3AF';

  const infoRows = [
    {
      icon: <Contact color="#6B7280" size={iconSizes.lg} />,
      label: 'Họ và tên',
      value: profile?.fullName || 'Chưa cập nhật',
    },
    {
      icon: <Phone color="#6B7280" size={iconSizes.lg} />,
      label: 'Số điện thoại',
      value: currentUser?.phoneNumber || 'Chưa cập nhật',
    },
    {
      icon: <IdCard color="#6B7280" size={iconSizes.lg} />,
      label: 'CMND/CCCD',
      value: profile?.citizenId || 'Chưa cập nhật',
    },
    {
      icon: <Calendar color="#6B7280" size={iconSizes.lg} />,
      label: 'Ngày sinh',
      value: profile?.dateOfBirth || 'Chưa cập nhật',
    },
    {
      icon: <Users color="#6B7280" size={iconSizes.lg} />,
      label: 'Giới tính',
      value: profile?.gender
        ? profile.gender === 'male' || profile.gender === 'MALE' || profile.gender === 'Nam'
          ? 'Nam'
          : 'Nữ'
        : 'Chưa cập nhật',
    },
    {
      icon: <Home color="#6B7280" size={iconSizes.lg} />,
      label: 'Địa chỉ thường trú',
      value: profile?.permanentAddress || 'Chưa cập nhật',
    },
  ];

  const utilityRows = [
    {
      icon: <Settings color="#6B7280" size={iconSizes.lg} />,
      label: 'Cài đặt ứng dụng',
      onPress: () => router.push('/settings'),
    },
    {
      icon: <LockKeyhole color="#6B7280" size={iconSizes.lg} />,
      label: 'Bảo mật tài khoản',
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={iconSizes.lg} />,
      label: 'Xác minh danh tính (eKYC)',
      onPress: () => router.push('/(app)/(tabs)/ekyc'),
    },
    {
      icon: <Landmark color="#6B7280" size={iconSizes.lg} />,
      label: t('banking.linkedBank'),
      onPress: () => router.push('/wallet'),
    },
  ];

  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 600);
    return () => clearTimeout(timer);
  }, []);

  if (!isAuthHydrated || !isEkycHydrated || isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader subtitle="Quản lý thông tin tài khoản và xác minh eKYC" title="Hồ sơ cá nhân" />
        <ProfileSkeleton />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        subtitle="Quản lý thông tin tài khoản và xác minh eKYC"
        title="Hồ sơ cá nhân"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 10,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 6 }}>
          {/* Card 1: Thông tin cá nhân */}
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
            {/* Header Row */}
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
                    source={require('../../../../assets/illustrations/profile_user_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin cá nhân
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    Xác thực giúp bảo vệ tài khoản
                  </AppText>
                </View>
              </View>
              <View
                style={{
                  backgroundColor: `${ekycStatusColor}18`,
                  borderColor: ekycStatusColor,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                }}
              >
                <AppText style={{ color: ekycStatusColor, fontSize: typography.fontSize.xs, fontWeight: '600' }} variant="caption">
                  {ekycStatusText}
                </AppText>
              </View>
            </View>

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Rows */}
            {infoRows.map((row, index) => (
              <View key={index}>
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: 8,
                  }}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <AppText
                    style={{
                      color: row.value === 'Chưa cập nhật' || row.value === 'Chưa liên kết' ? '#9CA3AF' : theme.foreground,
                      fontSize: typography.fontSize.sm,
                      fontWeight: '600',
                      flex: 1,
                      textAlign: 'right',
                      marginLeft: 16,
                    }}
                    numberOfLines={2}
                    variant="bodyStrong"
                  >
                    {row.value}
                  </AppText>
                </View>
                {index < infoRows.length - 1 ? (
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

          {/* Card 2: Tiện ích & Cài đặt */}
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
            {/* Header Row */}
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
                    Cài đặt & Tiện ích
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                    Tùy chỉnh hệ thống và bảo mật
                  </AppText>
                </View>
              </View>
            </View>

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Rows */}
            {utilityRows.map((row, index) => (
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
                {index < utilityRows.length - 1 ? (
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

          {/* Logout Button */}
          <AppButton
            onPress={() => void logout()}
            style={{ width: '100%' }}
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
                Đăng xuất
              </AppText>
              <LogOut color="#FFFFFF" size={iconSizes.lg} />
            </View>
          </AppButton>
        </View>
      </ScrollView>
    </View>
  );
}

export function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode, setMode } = useAppTheme();
  const { locale: language, setLocale: setLanguage, t } = useI18n();

  const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
    { label: t('settings.theme.light'), mode: 'light', Icon: Sun },
    { label: t('settings.theme.dark'), mode: 'dark', Icon: Moon },
    { label: t('settings.theme.system'), mode: 'system', Icon: MonitorCog },
  ];

  const securityRows = [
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
      onPress: () => router.push('/(app)/(tabs)/ekyc'),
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
          {/* Card 1: Giao diện ứng dụng */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Theme Selector Options */}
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

          {/* Card 1.5: Ngôn ngữ */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Language Selector Options */}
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

          {/* Card 2: Bảo mật & Tài khoản */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Rows */}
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

          {/* Card 3: Thông tin & Trợ giúp */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Rows */}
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
          {/* Card 1: Mật khẩu & Mã PIN */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Rows */}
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

          {/* Card 2: Xác thực sinh trắc học */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Switch Row 1 */}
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

            {/* Switch Row 2 */}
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

          {/* Card 3: Quản lý thiết bị */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Device Info Row */}
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: 8,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <Smartphone color="#6B7280" size={iconSizes.lg} />
                <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="body">
                  {t('settings.security.devices.currentDevice')}
                </AppText>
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
          {/* Card: Form đổi mật khẩu */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Form Inputs */}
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
          {/* Card: Form thiết lập PIN */}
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
            {/* Header Row */}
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

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Form Inputs */}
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
  const theme = useTheme();
  const accounts = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));
  const banks = useFinanceResource(useCallback(() => financeApi.supportedBanks(), []));
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const linked = accounts.data?.accounts ?? [];
  const bank = banks.data?.find((item) => item.available);

  const link = () => {
    Alert.alert(
      `Liên kết ${bank?.name ?? 'ngân hàng mô phỏng'}?`,
      'Tài khoản này được mô phỏng trong môi trường thử nghiệm và được quản lý bởi Core Banking.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Liên kết',
          onPress: () => {
            setLinking(true);
            setError(null);
            if (!bank) return;
            void financeApi.linkBankAccount(bank.code)
              .then(() => accounts.reload())
              .catch(setError)
              .finally(() => setLinking(false));
          },
        },
      ],
    );
  };

  return (
    <AppScreen
      backHref="/profile"
      subtitle="Tài khoản mô phỏng dùng cho các tính năng tài chính trên nền tảng."
      title="Tài khoản ngân hàng"
    >
      {accounts.loading || banks.loading ? <LoadingState /> : null}
      {accounts.error || banks.error || error ? (
        <ErrorState message={apiErrorMessage(accounts.error ?? banks.error ?? error)} onRetry={accounts.reload} />
      ) : null}
      {!accounts.loading && !accounts.error && linked.length === 0 ? (
        <InfoCard>
          <View style={{ alignItems: 'center', gap: 12, paddingVertical: 20 }}>
            <Landmark color={theme.primary} size={42} />
            <AppText style={{ fontSize: 18, fontWeight: '700', textAlign: 'center' }}>HD Bank</AppText>
            <AppText color="mutedForeground" style={{ textAlign: 'center' }}>
              Ngân hàng mô phỏng · Mô phỏng
            </AppText>
            <AppText color="mutedForeground" style={{ textAlign: 'center' }}>
              Liên kết tài khoản ngân hàng để sử dụng các chức năng tài chính trên nền tảng.
            </AppText>
            <AppButton disabled={linking || !bank} loading={linking} onPress={link} style={{ marginTop: 8, width: '100%' }}>
              Liên kết tài khoản
            </AppButton>
          </View>
        </InfoCard>
      ) : null}
      {linked.map((account) => (
        <InfoCard key={account.id}>
          <View style={{ gap: 8 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <Landmark color={theme.primary} size={28} />
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 16, fontWeight: '700' }}>{account.bankName}</AppText>
                <AppText color="mutedForeground">Tài khoản thanh toán · Mô phỏng</AppText>
              </View>
              <StatusBadge label="Đã liên kết" tone="success" />
            </View>
            <AppText style={{ fontSize: 20, fontWeight: '700', letterSpacing: 1 }}>{account.accountNoMasked}</AppText>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText color="mutedForeground">Số dư khả dụng</AppText>
              <AppText style={{ fontWeight: '700' }}>{account.availableBalance.toLocaleString('vi-VN')} ₫</AppText>
            </View>
            {account.isDefault ? <AppText color="primary">✓ Tài khoản mặc định</AppText> : null}
          </View>
        </InfoCard>
      ))}
    </AppScreen>
  );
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
        {/* Intro Banner */}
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

        {/* Sections */}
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

        {/* Footer Note */}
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
