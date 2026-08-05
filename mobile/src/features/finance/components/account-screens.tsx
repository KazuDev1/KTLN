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
  UserRound,
  Users,
  WalletCards,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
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
import { radii, spacing } from '@/theme/tokens';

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
                    Ví thanh toán P2P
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
}: {
  title: string;
  subtitle: string;
  onBack?: () => void;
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
        </View>
      </LinearGradient>
    </View>
  );
}

export function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const currentUser = useAuthStore((state) => state.currentUser);
  const clearSession = useAuthStore((state) => state.clearSession);
  const profile = useEkycStore((state) => state.profile);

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
      icon: <Contact color="#6B7280" size={18} />,
      label: 'Họ và tên',
      value: profile?.fullName || currentUser?.fullName || 'Chưa cập nhật',
    },
    {
      icon: <Phone color="#6B7280" size={18} />,
      label: 'Số điện thoại',
      value: currentUser?.phoneNumber || 'Chưa cập nhật',
    },
    {
      icon: <IdCard color="#6B7280" size={18} />,
      label: 'CMND/CCCD',
      value: profile?.citizenId || 'Chưa liên kết',
    },
    {
      icon: <Calendar color="#6B7280" size={18} />,
      label: 'Ngày sinh',
      value: profile?.dateOfBirth || 'Chưa cập nhật',
    },
    {
      icon: <Users color="#6B7280" size={18} />,
      label: 'Giới tính',
      value: profile?.gender
        ? profile.gender === 'male' || profile.gender === 'MALE' || profile.gender === 'Nam'
          ? 'Nam'
          : 'Nữ'
        : 'Chưa cập nhật',
    },
    {
      icon: <Home color="#6B7280" size={18} />,
      label: 'Địa chỉ thường trú',
      value: profile?.permanentAddress || 'Chưa cập nhật',
    },
  ];

  const utilityRows = [
    {
      icon: <Settings color="#6B7280" size={18} />,
      label: 'Cài đặt ứng dụng',
      onPress: () => router.push('/settings'),
    },
    {
      icon: <LockKeyhole color="#6B7280" size={18} />,
      label: 'Bảo mật tài khoản',
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={18} />,
      label: 'Xác minh danh tính (eKYC)',
      onPress: () => router.push('/(ekyc)/introduction'),
    },
    {
      icon: <WalletCards color="#6B7280" size={18} />,
      label: 'Ví & Nạp/rút tiền',
      onPress: () => router.push('/wallet'),
    },
  ];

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
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin cá nhân
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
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
                <AppText style={{ color: ekycStatusColor, fontSize: 11, fontWeight: '600' }} variant="caption">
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
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <AppText
                    style={{
                      color: row.value === 'Chưa cập nhật' || row.value === 'Chưa liên kết' ? '#9CA3AF' : theme.foreground,
                      fontSize: 12,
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
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Cài đặt & Tiện ích
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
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
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={16} />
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
              <AppText style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 13 }} variant="bodyStrong">
                Đăng xuất
              </AppText>
              <LogOut color="#FFFFFF" size={18} />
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
  const insets = useSafeAreaInsets();
  const { mode, setMode } = useAppTheme();

  const themeOptions: { label: string; mode: ThemeMode; Icon: typeof Sun }[] = [
    { label: 'Sáng', mode: 'light', Icon: Sun },
    { label: 'Tối', mode: 'dark', Icon: Moon },
    { label: 'Hệ thống', mode: 'system', Icon: MonitorCog },
  ];

  const securityRows = [
    {
      icon: <LockKeyhole color="#6B7280" size={18} />,
      label: 'Bảo mật & Mật khẩu',
      onPress: () => router.push('/settings/security'),
    },
    {
      icon: <WalletCards color="#6B7280" size={18} />,
      label: 'Ví & Tài khoản ngân hàng',
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={18} />,
      label: 'Xác minh danh tính (eKYC)',
      onPress: () => router.push('/(ekyc)/introduction'),
    },
  ];

  const supportRows = [
    {
      icon: <CircleAlert color="#6B7280" size={18} />,
      label: 'Điều khoản dịch vụ',
      onPress: () => router.push('/settings/terms'),
    },
    {
      icon: <Globe color="#6B7280" size={18} />,
      label: 'Chính sách bảo mật',
      onPress: () => router.push('/settings/privacy'),
    },
    {
      icon: <ShieldCheck color="#6B7280" size={18} />,
      label: 'Cảnh báo rủi ro',
      onPress: () => router.push('/settings/risk-disclosure'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle="Tùy chỉnh giao diện, bảo mật và thông báo"
        title="Cài đặt ứng dụng"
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
          {/* Card 1: Giao diện ứng dụng */}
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
                    padding: 4,
                  }}
                >
                  <Image
                    source={require('../../../../assets/illustrations/profile_settings_icon.png')}
                    style={{ height: 26, width: 26 }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Giao diện hiển thị
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Tùy chỉnh chế độ sáng, tối hoặc theo hệ thống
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
                    <Icon color={selected ? theme.primary : theme.mutedForeground} size={16} />
                    <AppText
                      style={{
                        color: selected ? theme.primary : theme.foreground,
                        fontSize: 13,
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
                  <LockKeyhole color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Bảo mật & Tài khoản
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Quản lý mật khẩu và xác thực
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
                    paddingVertical: 12,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={16} />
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
                  <CircleAlert color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin & Hỗ trợ
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Trợ giúp và điều khoản sử dụng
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
                    paddingVertical: 12,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={16} />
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

const styles = StyleSheet.create({});

export function SecurityScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [biometricLogin, setBiometricLogin] = useState(true);
  const [biometricTx, setBiometricTx] = useState(false);

  const securityPasswordRows = [
    {
      icon: <LockKeyhole color="#6B7280" size={18} />,
      label: 'Đổi mật khẩu đăng nhập',
      onPress: () => router.push('/settings/change-password'),
    },
    {
      icon: <KeyRound color="#6B7280" size={18} />,
      label: 'Thiết lập mã PIN giao dịch',
      onPress: () => router.push('/settings/transaction-pin'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        subtitle="Quản lý mật khẩu, sinh trắc học và truy cập"
        title="Bảo mật tài khoản"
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
          {/* Card 1: Mật khẩu & Mã PIN */}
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
                  <LockKeyhole color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Mật khẩu & Mã PIN
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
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
                    paddingVertical: 12,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                    {row.icon}
                    <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color="#9CA3AF" size={16} />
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
                  <Fingerprint color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Xác thực sinh trắc học
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Sử dụng Vân tay hoặc FaceID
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
                paddingVertical: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
                <Fingerprint color="#6B7280" size={18} />
                <View style={{ flex: 1 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                    Đăng nhập bằng Vân tay / Face ID
                  </AppText>
                </View>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor="#FFFFFF"
                onValueChange={setBiometricLogin}
                value={biometricLogin}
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
                paddingVertical: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, flex: 1 }}>
                <ShieldCheck color="#6B7280" size={18} />
                <View style={{ flex: 1 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                    Xác thực giao dịch bằng sinh trắc học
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
                  <Smartphone color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Quản lý thiết bị
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Thiết bị đang kết nối tài khoản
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
                paddingVertical: 12,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <Smartphone color="#6B7280" size={18} />
                <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                  Thiết bị hiện tại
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
                  Đang hoạt động
                </AppText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
export function SupportScreen() { return <UnsupportedFeature message="Kênh hỗ trợ chưa được kết nối với API." title="Hỗ trợ" />; }
export function BankAccountsScreen() { return <UnsupportedFeature message="Hệ thống chưa có API tài khoản ngân hàng." title="Tài khoản ngân hàng" />; }
export function LegalScreen({ title }: { title: string; kind: 'privacy' | 'terms' }) { return <AppScreen title={title}><AppText color="mutedForeground" variant="body">Nội dung pháp lý sẽ được cung cấp từ nguồn quản trị khi được cấu hình.</AppText></AppScreen>; }
export function LanguageScreen() { return <UnsupportedFeature message="Thiết lập ngôn ngữ chưa được kết nối với hồ sơ người dùng." title="Ngôn ngữ" />; }
export function ChangePasswordScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (newPassword.length < 12) return setError('Mật khẩu mới cần có ít nhất 12 ký tự.');
    if (newPassword !== confirmPassword) return setError('Mật khẩu xác nhận không khớp.');
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.changePassword({ confirmPassword, currentPassword, newPassword });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle="Dùng mật khẩu mới mạnh để bảo vệ tài khoản"
        title="Đổi mật khẩu đăng nhập"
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
          {/* Card: Form đổi mật khẩu */}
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
                  <LockKeyhole color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin mật khẩu
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Mật khẩu mới cần tối thiểu 12 ký tự
                  </AppText>
                </View>
              </View>
            </View>

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Form Inputs */}
            <View style={{ gap: 12 }}>
              <AppInput
                label="Mật khẩu hiện tại"
                onChangeText={setCurrentPassword}
                placeholder="Nhập mật khẩu hiện tại"
                secureTextEntry
                value={currentPassword}
              />
              <AppInput
                label="Mật khẩu mới"
                onChangeText={setNewPassword}
                placeholder="Nhập tối thiểu 12 ký tự"
                secureTextEntry
                value={newPassword}
              />
              <AppInput
                label="Xác nhận mật khẩu mới"
                onChangeText={setConfirmPassword}
                placeholder="Nhập lại mật khẩu mới"
                secureTextEntry
                value={confirmPassword}
              />

              <ErrorMessage message={error} />

              <AppButton
                disabled={!currentPassword || !newPassword || !confirmPassword}
                loading={saving}
                onPress={() => void submit()}
                style={{ marginTop: 8 }}
              >
                Cập nhật mật khẩu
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
  const insets = useSafeAreaInsets();
  const [currentPassword, setCurrentPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!/^\d{6}$/.test(pin)) return setError('Mã PIN gồm đúng 6 chữ số.');
    if (pin !== confirmPin) return setError('Mã PIN xác nhận không khớp.');
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.setTransactionPin({ confirmPin, currentPassword, pin });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể thiết lập mã PIN.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        subtitle="Mã PIN được yêu cầu khi xác nhận giao dịch"
        title="Thiết lập mã PIN giao dịch"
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
          {/* Card: Form thiết lập PIN */}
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
                  <KeyRound color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                    Thông tin mã PIN 6 số
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Không dùng ngày sinh hoặc dãy số dễ đoán
                  </AppText>
                </View>
              </View>
            </View>

            {/* Solid separator below header */}
            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {/* Form Inputs */}
            <View style={{ gap: 12 }}>
              <AppInput
                label="Mật khẩu đăng nhập hiện tại"
                onChangeText={setCurrentPassword}
                placeholder="Nhập mật khẩu đăng nhập"
                secureTextEntry
                value={currentPassword}
              />
              <AppInput
                keyboardType="number-pad"
                label="Mã PIN 6 số mới"
                maxLength={6}
                onChangeText={setPin}
                placeholder="Nhập 6 chữ số"
                secureTextEntry
                value={pin}
              />
              <AppInput
                keyboardType="number-pad"
                label="Xác nhận mã PIN 6 số"
                maxLength={6}
                onChangeText={setConfirmPin}
                placeholder="Nhập lại 6 chữ số"
                secureTextEntry
                value={confirmPin}
              />

              <ErrorMessage message={error} />

              <AppButton
                disabled={!currentPassword || pin.length !== 6 || confirmPin.length !== 6}
                loading={saving}
                onPress={() => void submit()}
                style={{ marginTop: 8 }}
              >
                Thiết lập mã PIN
              </AppButton>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
export function FaqScreen() { return <UnsupportedFeature message="Câu hỏi thường gặp chưa được kết nối với hệ thống nội dung." title="Câu hỏi thường gặp" />; }
export function ContactSupportScreen() { return <UnsupportedFeature message="Gửi yêu cầu hỗ trợ chưa sẵn sàng vì API tương ứng chưa được triển khai." title="Liên hệ hỗ trợ" />; }
