import { BriefcaseBusiness, HandCoins, TrendingUp } from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar, SectionHeader, StatusBadge } from '@/components/finance/finance-ui';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { spacing } from '@/theme/tokens';

function LoanCard({ loan }: { loan: ApiLoan }) {
  const router = useRouter();
  const amount = Number(loan.amount);
  const fundedAmount = Number(loan.fundedAmount);
  return (
    <InfoCard>
      <View style={styles.rowBetween}>
        <View style={styles.grow}><AppText variant="bodyStrong">{loan.purpose}</AppText><AppText color="mutedForeground" variant="caption">Kỳ hạn {loan.termMonths} tháng</AppText></View>
        <StatusBadge label={loan.status} tone="primary" />
      </View>
      <View style={styles.rowBetween}><AppText variant="title">{formatVnd(amount)}</AppText><AppText color="success" variant="bodyStrong">{Number(loan.annualInterestRate)}%/năm</AppText></View>
      <ProgressBar value={fundingPercent(fundedAmount, amount)} />
      <AppText color="mutedForeground" variant="caption">Đã huy động {formatVnd(fundedAmount)}</AppText>
      <AppButton onPress={() => router.push(`/loans/${loan.id}` as Href)}>Xem cơ hội</AppButton>
    </InfoCard>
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
    biometricAuth.getStatus().then((status) => {
      if (active && status.available && !status.enabled) {
        setBiometricModalVisible(true);
      }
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
      // Enrollment is optional and can be retried from account security settings.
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

function InvestorDashboardScreen() {
  const router = useRouter();
  const marketplace = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investments = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const currentUser = useAuthStore((state) => state.currentUser);
  return (
    <AppScreen>
      <View style={styles.greeting}><AppText color="mutedForeground" variant="body">Xin chào,</AppText><AppText variant="display">{currentUser?.fullName ?? 'Tài khoản'}</AppText><AppText color="mutedForeground" variant="caption">Dữ liệu được đồng bộ từ hệ thống.</AppText></View>
      <View style={styles.actions}><AppButton onPress={() => router.push('/marketplace')}>Khám phá khoản vay</AppButton><AppButton onPress={() => router.push('/portfolio')}>Danh mục đầu tư</AppButton></View>
      <SectionHeader title="Khoản đầu tư của bạn" />
      {investments.loading ? <LoadingState /> : investments.error ? <ResourceError error={investments.error} reload={investments.reload} /> : investments.data?.length ? investments.data.slice(0, 2).map((item) => <ListRow icon={TrendingUp} key={item.id} onPress={() => router.push(`/investments/${item.id}` as Href)} subtitle={item.loan?.purpose ?? item.loanId} title={formatVnd(Number(item.amount))} value={item.status} />) : <EmptyState message="Bạn chưa có khoản đầu tư nào." title="Chưa có đầu tư" />}
      <SectionHeader actionLabel="Tất cả" onAction={() => router.push('/marketplace')} title="Cơ hội đang huy động" />
      {marketplace.loading ? <LoadingState /> : marketplace.error ? <ResourceError error={marketplace.error} reload={marketplace.reload} /> : marketplace.data?.length ? <LoanCard loan={marketplace.data[0]} /> : <EmptyState message="Hiện chưa có khoản vay nào mở để đầu tư." title="Chưa có cơ hội" />}
    </AppScreen>
  );
}

function BorrowerDashboardScreen() {
  const router = useRouter();
  const loans = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  const currentUser = useAuthStore((state) => state.currentUser);
  return (
    <AppScreen>
      <View style={styles.greeting}><AppText color="mutedForeground" variant="body">Xin chào,</AppText><AppText variant="display">{currentUser?.fullName ?? 'Tài khoản'}</AppText><AppText color="mutedForeground" variant="caption">Theo dõi hồ sơ vay và lịch trả nợ của bạn.</AppText></View>
      <InfoCard><AppText variant="title">Vay vốn P2P</AppText><AppText color="mutedForeground" variant="body">Tạo hồ sơ vay mới khi bạn đã hoàn tất xác minh danh tính.</AppText><AppButton onPress={() => router.push('/loans/apply')}>Đăng ký khoản vay</AppButton></InfoCard>
      <SectionHeader actionLabel="Tất cả" onAction={() => router.push('/loans')} title="Khoản vay của tôi" />
      {loans.loading ? <LoadingState /> : loans.error ? <ResourceError error={loans.error} reload={loans.reload} /> : loans.data?.length ? loans.data.slice(0, 3).map((loan) => <ListRow icon={HandCoins} key={loan.id} onPress={() => router.push('/loans')} subtitle={`Kỳ hạn ${loan.termMonths} tháng`} title={loan.purpose} value={loan.status} />) : <EmptyState actionLabel="Đăng ký vay" message="Bạn chưa có khoản vay nào." onAction={() => router.push('/loans/apply')} title="Chưa có khoản vay" />}
    </AppScreen>
  );
}

export function MarketplaceScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  return <AppScreen title="Khám phá khoản vay" subtitle="Các cơ hội đang mở được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ResourceError error={resource.error} reload={resource.reload} /> : resource.data?.length ? resource.data.map((loan) => <LoanCard key={loan.id} loan={loan} />) : <EmptyState actionLabel="Đăng ký vay" message="Hiện chưa có khoản vay nào đang huy động." onAction={() => router.push('/loans/apply')} title="Chưa có cơ hội" />}</AppScreen>;
}

export function PortfolioScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  return <AppScreen title="Danh mục đầu tư" subtitle="Các khoản đầu tư được tải từ API.">{resource.loading ? <LoadingState /> : resource.error ? <ResourceError error={resource.error} reload={resource.reload} /> : resource.data?.length ? resource.data.map((investment) => <InfoCard key={investment.id}><ListRow icon={BriefcaseBusiness} onPress={() => router.push(`/investments/${investment.id}` as Href)} subtitle={investment.loan?.purpose ?? investment.loanId} title={formatVnd(Number(investment.amount))} value={investment.status} /></InfoCard>) : <EmptyState actionLabel="Khám phá khoản vay" message="Bạn chưa có khoản đầu tư nào." onAction={() => router.push('/marketplace')} title="Chưa có đầu tư" />}</AppScreen>;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm },
  greeting: { gap: spacing.xxs },
  grow: { flex: 1, gap: spacing.xxs },
  rowBetween: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' },
});
