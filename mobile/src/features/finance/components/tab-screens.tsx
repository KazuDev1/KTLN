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
import { useCreditScore } from '@/features/credit-score/api/credit-score.api';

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
      <AppButton
        onPress={() => router.push(`/loans/${loan.id}` as Href)}
        style={{ minHeight: 42 }}
        textStyle={{ fontSize: 13, fontWeight: '600' }}
      >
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
            <AppText
              numberOfLines={1}
              style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '700' }}
              variant="title"
            >
              {title}
            </AppText>
            <AppText style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 }} variant="caption">
              {subtitle}
            </AppText>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/notifications')}
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(255,255,255,0.2)',
              borderRadius: 20,
              height: 38,
              justifyContent: 'center',
              width: 38,
            }}
          >
            <Bell color="#FFFFFF" size={18} />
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
  const { data: creditSummary, loading: creditLoading } = useCreditScore();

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
          paddingHorizontal: 8,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {/* Card: Đăng ký vay vốn P2P */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: 14,
              gap: 10,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 10, padding: 5 }}>
                  <Landmark color={theme.primary} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                    Vay vốn P2P linh hoạt
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    {creditSummary?.ratingLabel ? `Điểm tín dụng: ${creditSummary.score} (${creditSummary.ratingLabel})` : 'Lãi suất cạnh tranh, duyệt nhanh tự động'}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            {/* Feature Highlights Grid */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
                  Hạn mức của bạn
                </AppText>
                {creditLoading || !creditSummary ? (
                  <View style={{ backgroundColor: theme.border, height: 14, width: 75, borderRadius: 4, opacity: 0.6, marginTop: 3 }} />
                ) : (
                  <AppText style={{ color: theme.primary, fontSize: 12, fontWeight: '700', marginTop: 2 }}>
                    {formatVnd(creditSummary.maxLoanAmount)}
                  </AppText>
                )}
              </View>
              <View style={{ height: 18, width: 1, backgroundColor: theme.border }} />
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
                  Lãi suất từ
                </AppText>
                <AppText color="success" style={{ fontSize: 12, fontWeight: '700', marginTop: 2 }}>
                  8.5%/năm
                </AppText>
              </View>
              <View style={{ height: 18, width: 1, backgroundColor: theme.border }} />
              <View style={{ alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
                  Thời gian duyệt
                </AppText>
                <AppText style={{ fontSize: 12, fontWeight: '700', marginTop: 2 }}>
                  Tự động 24/7
                </AppText>
              </View>
            </View>

              <AppButton
                onPress={() => router.push('/loans/apply')}
                style={{ width: '100%' }}
                textStyle={{ fontSize: 13, fontWeight: '600' }}
              >
                Đăng ký khoản vay mới
              </AppButton>
            </View>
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
          {/* Section: Khoản đầu tư của bạn */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 14,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <BriefcaseBusiness color={theme.primary} size={24} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 16, fontWeight: '700' }} variant="bodyStrong">
                    Khoản đầu tư của bạn
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
                    Quản lý danh mục và lợi nhuận
                  </AppText>
                </View>
              </View>
              <TouchableOpacity activeOpacity={0.7} onPress={() => router.push('/portfolio')}>
                <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }} variant="caption">
                  Tất cả {'>'}
                </AppText>
              </TouchableOpacity>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            {investments.loading ? (
              <LoadingState />
            ) : investments.error ? (
              <ResourceError error={investments.error} reload={investments.reload} />
            ) : investments.data?.length ? (
              <View style={{ gap: 8 }}>
                {investments.data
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
                  ))}
              </View>
            ) : (
              <EmptyState
                actionLabel="Khám phá cơ hội ngay"
                message="Bạn chưa thực hiện khoản đầu tư nào."
                onAction={() => router.push('/marketplace')}
                title="Chưa có khoản đầu tư"
              />
            )}
          </View>

          {/* Section: Cơ hội đang huy động */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 14,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <TrendingUp color={theme.primary} size={24} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 16, fontWeight: '700' }} variant="bodyStrong">
                    Cơ hội đang huy động
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }} variant="caption">
                    Các khoản vay P2P mở gọi vốn
                  </AppText>
                </View>
              </View>
              <TouchableOpacity activeOpacity={0.7} onPress={() => router.push('/marketplace')}>
                <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }} variant="caption">
                  Tất cả {'>'}
                </AppText>
              </TouchableOpacity>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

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
