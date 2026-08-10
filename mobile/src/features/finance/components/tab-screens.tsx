import {
  Bell,
  BriefcaseBusiness,
  ChevronRight,
  CirclePlus,
  HandCoins,
  Landmark,
  Plus,
  Receipt,
  ShieldCheck,
  TrendingUp,
  WalletCards,
  Zap,
} from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import {
  AppScreen,
  EmptyState,
  ErrorState,
  InfoCard,
  ListRow,
  LoadingState,
  ProgressBar,
  SectionHeader,
  StatusBadge,
} from '@/components/finance/finance-ui';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';

function LoanCard({ loan }: { loan: ApiLoan }) {
  const router = useRouter();
  const theme = useTheme();
  const amount = Number(loan.amount);
  const fundedAmount = Number(loan.fundedAmount);
  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 16,
        borderWidth: 1,
        padding: 14,
        gap: 10,
        width: '100%',
      }}
    >
      <View style={styles.rowBetween}>
        <View style={styles.grow}>
          <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
            {loan.purpose}
          </AppText>
          <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
            Kỳ hạn {loan.termMonths} tháng
          </AppText>
        </View>
        <StatusBadge label={loan.status} tone="primary" />
      </View>
      <View style={styles.rowBetween}>
        <AppText style={{ color: theme.primary, fontSize: 20, fontWeight: '800' }}>
          {formatVnd(amount)}
        </AppText>
        <AppText color="success" style={{ fontSize: 13, fontWeight: '700' }}>
          {Number(loan.annualInterestRate)}%/năm
        </AppText>
      </View>
      <ProgressBar value={fundingPercent(fundedAmount, amount)} />
      <View style={styles.rowBetween}>
        <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
          Đã huy động {formatVnd(fundedAmount)}
        </AppText>
        <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
          {fundingPercent(fundedAmount, amount)}%
        </AppText>
      </View>
      <AppButton onPress={() => router.push(`/loans/${loan.id}` as Href)}>
        Xem cơ hội đầu tư
      </AppButton>
    </View>
  );
}

function ResourceError({ error, reload }: { error: unknown; reload: () => void }) {
  return <ErrorState message={apiErrorMessage(error)} onRetry={reload} />;
}

export function HomeDashboardScreen() {
  const currentUser = useAuthStore((state) => state.currentUser);
  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [biometricEnrolling, setBiometricEnrolling] = useState(false);

  useEffect(() => {
    let active = true;
    biometricAuth
      .getStatus()
      .then((status) => {
        if (active && status.available && !status.enabled) {
          setBiometricModalVisible(true);
        }
      })
      .catch(() => {
        if (active) setBiometricModalVisible(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleConfirmBiometricEnroll = async () => {
    setBiometricEnrolling(true);
    try {
      await biometricAuth.enroll();
    } catch {
      // Enrollment is optional
    } finally {
      setBiometricEnrolling(false);
      setBiometricModalVisible(false);
    }
  };

  return (
    <>
      {currentUser?.role === 'investor' ? <InvestorDashboardScreen /> : <BorrowerDashboardScreen />}
      <BiometricPromptModal
        loading={biometricEnrolling}
        onClose={() => setBiometricModalVisible(false)}
        onConfirm={handleConfirmBiometricEnroll}
        visible={biometricModalVisible}
      />
    </>
  );
}

function HomeHeader({ title, subtitle }: { title: string; subtitle: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const profile = useEkycStore((state) => state.profile);
  const isVerified = profile?.status === 'approved';

  return (
    <View style={{ width: '100%' }}>
      <LinearGradient
        colors={[theme.primary, `${theme.primary}D8`]}
        end={{ x: 0, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={{
          paddingTop: Math.max(insets.top, 12) + 6,
          paddingBottom: 16,
          paddingHorizontal: 16,
          width: '100%',
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AppText style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }} variant="caption">
                Xin chào 👋
              </AppText>
              <View
                style={{
                  backgroundColor: isVerified ? '#10B98130' : '#F59E0B30',
                  borderColor: isVerified ? '#10B981' : '#F59E0B',
                  borderRadius: 10,
                  borderWidth: 1,
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                }}
              >
                <AppText
                  style={{ color: isVerified ? '#6EE7B7' : '#FDE68A', fontSize: 10, fontWeight: '700' }}
                  variant="caption"
                >
                  {isVerified ? 'Đã eKYC' : 'Chờ eKYC'}
                </AppText>
              </View>
            </View>

            <AppText
              numberOfLines={1}
              style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 2 }}
              variant="title"
            >
              {title}
            </AppText>
            <AppText style={{ color: 'rgba(255,255,255,0.8)', fontSize: 11.5, marginTop: 2 }} variant="caption">
              {subtitle}
            </AppText>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/notifications')}
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(255,255,255,0.18)',
              borderRadius: 20,
              height: 40,
              justifyContent: 'center',
              width: 40,
            }}
          >
            <Bell color="#FFFFFF" size={20} />
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </View>
  );
}

function BorrowerDashboardScreen() {
  const router = useRouter();
  const theme = useTheme();
  const loans = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  const currentUser = useAuthStore((state) => state.currentUser);

  const quickActions = [
    {
      icon: <CirclePlus color="#2563EB" size={22} />,
      bgColor: '#DBEAFE',
      label: 'Đăng ký vay',
      onPress: () => router.push('/loans/apply'),
    },
    {
      icon: <WalletCards color="#10B981" size={22} />,
      bgColor: '#D1FAE5',
      label: 'Ví & Nạp tiền',
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <Receipt color="#8B5CF6" size={22} />,
      bgColor: '#F3E8FF',
      label: 'Khoản vay',
      onPress: () => router.push('/loans'),
    },
    {
      icon: <ShieldCheck color="#D97706" size={22} />,
      bgColor: '#FEF3C7',
      label: 'Xác minh eKYC',
      onPress: () => router.push('/(app)/(tabs)/ekyc'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <HomeHeader
        subtitle="Theo dõi hồ sơ vay và lịch trả nợ của bạn"
        title={currentUser?.fullName || 'Người vay P2P'}
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 24,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {/* Quick Shortcuts Bar */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-around',
              paddingVertical: 14,
              width: '100%',
            }}
          >
            {quickActions.map((action, idx) => (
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
                    height: 46,
                    justifyContent: 'center',
                    width: 46,
                  }}
                >
                  {action.icon}
                </View>
                <AppText style={{ fontSize: 11.5, fontWeight: '600' }} variant="caption">
                  {action.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>

          {/* Card: Đăng ký vay vốn P2P */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 14,
              gap: 12,
              width: '100%',
            }}
          >
            {/* Card Header */}
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View
                style={{
                  backgroundColor: '#EFF6FF',
                  borderRadius: 10,
                  padding: 8,
                }}
              >
                <Landmark color="#2563EB" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Vay vốn P2P linh hoạt
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
                  Lãi suất cạnh tranh, duyệt nhanh tự động
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Feature Highlights Grid */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                  Hạn mức tối đa
                </AppText>
                <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700', marginTop: 2 }}>
                  100 Tr ₫
                </AppText>
              </View>
              <View style={{ height: 24, width: 1, backgroundColor: theme.border }} />
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                  Lãi suất từ
                </AppText>
                <AppText color="success" style={{ fontSize: 13, fontWeight: '700', marginTop: 2 }}>
                  8.5%/năm
                </AppText>
              </View>
              <View style={{ height: 24, width: 1, backgroundColor: theme.border }} />
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                  Thời gian duyệt
                </AppText>
                <AppText style={{ fontSize: 13, fontWeight: '700', marginTop: 2 }}>
                  Tự động 24/7
                </AppText>
              </View>
            </View>

            <AppButton onPress={() => router.push('/loans/apply')}>
              Đăng ký khoản vay mới
            </AppButton>
          </View>

          {/* Section: Khoản vay của tôi */}
          <SectionHeader
            actionLabel="Tất cả"
            onAction={() => router.push('/loans')}
            title="Khoản vay của tôi"
          />

          {loans.loading ? (
            <LoadingState />
          ) : loans.error ? (
            <ResourceError error={loans.error} reload={loans.reload} />
          ) : loans.data?.length ? (
            loans.data.slice(0, 3).map((loan) => (
              <View
                key={loan.id}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderRadius: 14,
                  borderWidth: 1,
                  padding: 12,
                  width: '100%',
                }}
              >
                <ListRow
                  icon={HandCoins}
                  onPress={() => router.push('/loans')}
                  subtitle={`Kỳ hạn ${loan.termMonths} tháng • ${loan.status}`}
                  title={loan.purpose}
                  value={formatVnd(Number(loan.amount))}
                />
              </View>
            ))
          ) : (
            <EmptyState
              actionLabel="Đăng ký vay ngay"
              message="Bạn chưa có khoản vay nào trên hệ thống."
              onAction={() => router.push('/loans/apply')}
              title="Chưa có khoản vay"
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function InvestorDashboardScreen() {
  const router = useRouter();
  const theme = useTheme();
  const marketplace = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investments = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const currentUser = useAuthStore((state) => state.currentUser);

  const quickActions = [
    {
      icon: <Zap color="#2563EB" size={22} />,
      bgColor: '#DBEAFE',
      label: 'Khám phá vay',
      onPress: () => router.push('/marketplace'),
    },
    {
      icon: <WalletCards color="#10B981" size={22} />,
      bgColor: '#D1FAE5',
      label: 'Ví & Nạp tiền',
      onPress: () => router.push('/wallet'),
    },
    {
      icon: <BriefcaseBusiness color="#8B5CF6" size={22} />,
      bgColor: '#F3E8FF',
      label: 'Danh mục',
      onPress: () => router.push('/portfolio'),
    },
    {
      icon: <ShieldCheck color="#D97706" size={22} />,
      bgColor: '#FEF3C7',
      label: 'Xác minh eKYC',
      onPress: () => router.push('/(app)/(tabs)/ekyc'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <HomeHeader
        subtitle="Tìm kiếm và quản lý danh mục đầu tư P2P"
        title={currentUser?.fullName || 'Nhà đầu tư'}
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 24,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {/* Quick Shortcuts Bar */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-around',
              paddingVertical: 14,
              width: '100%',
            }}
          >
            {quickActions.map((action, idx) => (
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
                    height: 46,
                    justifyContent: 'center',
                    width: 46,
                  }}
                >
                  {action.icon}
                </View>
                <AppText style={{ fontSize: 11.5, fontWeight: '600' }} variant="caption">
                  {action.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>

          {/* Section: Khoản đầu tư của bạn */}
          <SectionHeader
            actionLabel="Tất cả"
            onAction={() => router.push('/portfolio')}
            title="Khoản đầu tư của bạn"
          />

          {investments.loading ? (
            <LoadingState />
          ) : investments.error ? (
            <ResourceError error={investments.error} reload={investments.reload} />
          ) : investments.data?.length ? (
            investments.data
              .slice(0, 2)
              .map((item) => (
                <ListRow
                  icon={TrendingUp}
                  key={item.id}
                  onPress={() => router.push(`/investments/${item.id}` as Href)}
                  subtitle={item.loan?.purpose ?? item.loanId}
                  title={formatVnd(Number(item.amount))}
                  value={item.status}
                />
              ))
          ) : (
            <EmptyState
              actionLabel="Khám phá cơ hội ngay"
              message="Bạn chưa thực hiện khoản đầu tư nào."
              onAction={() => router.push('/marketplace')}
              title="Chưa có khoản đầu tư"
            />
          )}

          {/* Section: Cơ hội đang huy động */}
          <SectionHeader
            actionLabel="Tất cả"
            onAction={() => router.push('/marketplace')}
            title="Cơ hội đang huy động"
          />

          {marketplace.loading ? (
            <LoadingState />
          ) : marketplace.error ? (
            <ResourceError error={marketplace.error} reload={marketplace.reload} />
          ) : marketplace.data?.length ? (
            <LoanCard loan={marketplace.data[0]} />
          ) : (
            <EmptyState
              message="Hiện chưa có khoản vay nào đang huy động vốn."
              title="Chưa có cơ hội"
            />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export function MarketplaceScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  return (
    <AppScreen subtitle="Các cơ hội đang mở được tải từ API." title="Khám phá khoản vay">
      {resource.loading ? (
        <LoadingState />
      ) : resource.error ? (
        <ResourceError error={resource.error} reload={resource.reload} />
      ) : resource.data?.length ? (
        resource.data.map((loan) => <LoanCard key={loan.id} loan={loan} />)
      ) : (
        <EmptyState
          actionLabel="Đăng ký vay"
          message="Hiện chưa có khoản vay nào đang huy động."
          onAction={() => router.push('/loans/apply')}
          title="Chưa có cơ hội"
        />
      )}
    </AppScreen>
  );
}

export function PortfolioScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  return (
    <AppScreen subtitle="Các khoản đầu tư được tải từ API." title="Danh mục đầu tư">
      {resource.loading ? (
        <LoadingState />
      ) : resource.error ? (
        <ResourceError error={resource.error} reload={resource.reload} />
      ) : resource.data?.length ? (
        resource.data.map((investment) => (
          <InfoCard key={investment.id}>
            <ListRow
              icon={BriefcaseBusiness}
              onPress={() => router.push(`/investments/${investment.id}` as Href)}
              subtitle={investment.loan?.purpose ?? investment.loanId}
              title={formatVnd(Number(investment.amount))}
              value={investment.status}
            />
          </InfoCard>
        ))
      ) : (
        <EmptyState
          actionLabel="Khám phá khoản vay"
          message="Bạn chưa có khoản đầu tư nào."
          onAction={() => router.push('/marketplace')}
          title="Chưa có đầu tư"
        />
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm },
  greeting: { gap: spacing.xxs },
  grow: { flex: 1, gap: spacing.xxs },
  rowBetween: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
});
