import {
  BriefcaseBusiness,
  ChevronRight,
  CircleDollarSign,
  Landmark,
  Plus,
  ShieldCheck,
  TrendingUp,
  UserRound,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '@/components/ui/app-text';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import {
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import {
  AppScreen,
  EmptyState,
  ErrorState,
  InfoCard,
  ListRow,
  LoadingState,
  ProgressBar,
  StatusBadge,
} from '@/components/finance/finance-ui';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useCreditScore } from '@/features/credit-score/api/credit-score.api';
import { getVietnameseStatus } from './my-loans-screen';
import { useAppTheme } from '@/theme/theme-provider';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/hooks/use-theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n/i18n-provider';
import { AppHeader } from '@/components/navigation/app-header';

const HomeHeader = AppHeader;

function CompactStatusBadge({
  label,
  tone = 'primary',
}: {
  label: string;
  tone?: 'success' | 'primary' | 'danger' | 'warning';
}) {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';

  let bg = isDark ? 'rgba(59, 130, 246, 0.12)' : '#EFF6FF';
  let border = isDark ? 'rgba(59, 130, 246, 0.28)' : '#BFDBFE';
  let color = theme.primary;

  if (tone === 'success') {
    bg = isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5';
    border = isDark ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0';
    color = '#10B981';
  } else if (tone === 'danger') {
    bg = isDark ? 'rgba(239, 68, 68, 0.12)' : '#FEF2F2';
    border = isDark ? 'rgba(239, 68, 68, 0.28)' : '#FECACA';
    color = '#EF4444';
  } else if (tone === 'warning') {
    bg = isDark ? 'rgba(245, 158, 11, 0.12)' : '#FFFBEB';
    border = isDark ? 'rgba(245, 158, 11, 0.28)' : '#FDE68A';
    color = '#F59E0B';
  }

  return (
    <View style={[styles.compactBadge, { backgroundColor: bg, borderColor: border }]}>
      <AppText style={[styles.compactBadgeText, { color }]}>
        {label}
      </AppText>
    </View>
  );
}

function LoanCard({ loan }: { loan: ApiLoan }) {
  const router = useRouter();
  const { t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const amount = Number(loan.amount);
  const fundedAmount = Number(loan.fundedAmount || 0);
  const percent = fundingPercent(fundedAmount, amount);
  const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;
  const borrowerName = loan.borrowerName || t('ui.investor.verified');

  return (
    <View style={styles.loanCardFlat}>
      <View style={styles.loanCardHeader}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.purpose')}</AppText>
          <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
            {loan.purpose}
          </AppText>
          <View style={styles.borrowerRow}>
            <UserRound color={theme.mutedForeground} size={10} />
            <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
              {t('ui.investor.borrower')}<AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{borrowerName}</AppText>
            </AppText>
          </View>
        </View>

        <View
          style={[
            styles.verifiedBadge,
            {
              backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5',
              borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0',
            },
          ]}
        >
          <ShieldCheck color="#10B981" size={10} strokeWidth={2.4} />
          <AppText style={styles.verifiedText}>{t('home.code')} {loanCode}</AppText>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.loan')}</AppText>
          <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
            {formatVnd(amount)}
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'center' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
          <AppText style={[styles.statValue, { color: theme.primary }]}>
            {Number(loan.annualInterestRate).toFixed(1)}%{t('ui.common.perMonth')}
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'center' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
          <AppText style={[styles.statValue, { color: theme.foreground }]}>
            {loan.termMonths} {t('home.months')}
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.fundingProgress')}</AppText>
          <AppText style={[styles.statValue, { color: theme.foreground }]}>
            {percent}%
          </AppText>
        </View>
      </View>

      <View style={styles.progressSection}>
        <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.max(3, percent)}%`, backgroundColor: theme.primary },
            ]}
          />
        </View>
      </View>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => router.push({ pathname: '/(app)/investments/invest', params: { loanId: loan.id } } as Href)}
        style={[styles.primaryActionBtn, { backgroundColor: theme.primary, marginTop: 8 }]}
      >
        <Zap color="#FFFFFF" fill="#FFFFFF" size={13} />
        <AppText style={styles.primaryActionBtnText}>
          {t('ui.investor.invest')}
        </AppText>
      </TouchableOpacity>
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

function BorrowerDashboardScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const currentUser = useAuthStore((state) => state.currentUser);
  const { data: creditSummary, loading: creditLoading } = useCreditScore();
  const loansResource = useFinanceResource(useCallback(() => financeApi.borrowerLoans({ page: 1, limit: 50 }), []));

  const loanItems = loansResource.data?.items || [];
  const totalBorrowed = loanItems.reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const activeLoans = loanItems.filter((l) => ['ACTIVE', 'OVERDUE', 'FUNDED', 'FUNDING'].includes(l.status));
  const activeDebt = activeLoans.reduce((sum, l) => sum + Number(l.outstandingPrincipal || l.amount || 0), 0);
  const totalCount = loanItems.length;

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <HomeHeader
        subtitle={
          currentUser?.fullName
            ? t('home.greeting', { name: currentUser.fullName })
            : t('home.borrowerSubtitle')
        }
        title={t('home.borrowerTitle')}
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.scrollContainer}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={loansResource.reload}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={loansResource.loading}
            tintColor="transparent"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={loansResource.loading} />
        <View style={styles.contentWrap}>
          {/* Section 1: Thống kê số liệu */}
          <View style={[styles.metricsStrip, { borderBottomColor: dividerColor }]}>
            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.totalBorrowed')}</AppText>
              <AppText style={[styles.metricValue, { color: theme.foreground }]}>
                {formatVnd(totalBorrowed)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.activeDebt')}</AppText>
              <AppText style={[styles.metricValue, { color: theme.primary }]}>
                {formatVnd(activeDebt)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.loanCount')}</AppText>
              <AppText style={[styles.metricValue, { color: '#10B981' }]}>
                {totalCount} {t('home.loansUnit')}
              </AppText>
            </View>
          </View>

          {/* Section 2: Vay vốn P2P linh hoạt & Hạn mức */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <Landmark color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    {t('home.flexibleP2P')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {creditSummary?.ratingLabel
                      ? t('home.creditScorePrefix', { score: creditSummary.score, label: creditSummary.ratingLabel })
                      : t('home.autoApproval')}
                  </AppText>
                </View>
              </View>

              {creditSummary?.ratingLabel ? (
                <View
                  style={{
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15`,
                    borderColor: isDark ? 'rgba(245, 158, 11, 0.28)' : `${theme.primary}30`,
                    borderRadius: 6,
                    borderWidth: 1,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                  }}
                >
                  <AppText style={{ color: theme.primary, fontSize: 9.5, fontWeight: '600' }}>
                    {creditSummary.ratingLabel}
                  </AppText>
                </View>
              ) : null}
            </View>

            <View style={styles.highlightRow}>
              <View style={styles.highlightCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  {t('home.yourLimit')}
                </AppText>
                {creditLoading || !creditSummary ? (
                  <View
                    style={{
                      backgroundColor: theme.border,
                      height: 12,
                      width: 65,
                      borderRadius: 3,
                      opacity: 0.5,
                      marginTop: 2,
                    }}
                  />
                ) : (
                  <AppText style={[styles.highlightValue, { color: theme.primary }]}>
                    {formatVnd(creditSummary.maxLoanAmount)}
                  </AppText>
                )}
              </View>

              <View style={[styles.highlightCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  {t('home.rateFrom')}
                </AppText>
                <AppText style={[styles.highlightValue, { color: '#10B981' }]}>
                  8.5%{t('ui.common.perMonth')}
                </AppText>
              </View>

              <View style={[styles.highlightCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  {t('home.approval')}
                </AppText>
                <AppText style={[styles.highlightValue, { color: theme.foreground }]}>
                  {t('home.auto247')}
                </AppText>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/loans/apply')}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <Plus color="#FFFFFF" size={15} strokeWidth={2.4} />
              <AppText style={styles.primaryActionBtnText}>{t('home.applyNewLoan')}</AppText>
            </TouchableOpacity>
          </View>

          {/* Section 3: Khoản vay của bạn */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 10 }]}>
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <CircleDollarSign color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    {t('home.yourLoans')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {activeLoans.length > 0
                      ? t('home.activeLoansCount', { count: activeLoans.length })
                      : t('home.manageLoansSubtitle')}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/(app)/(tabs)/loans' as any)}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  {t('home.viewAll')}
                </AppText>
                <ChevronRight color={theme.primary} size={11} strokeWidth={2.4} />
              </TouchableOpacity>
            </View>

            {loansResource.loading && !loansResource.data ? (
              <LoadingState />
            ) : loansResource.error ? (
              <ResourceError error={loansResource.error} reload={loansResource.reload} />
            ) : loanItems.length > 0 ? (
              <View style={{ marginTop: 6 }}>
                {loanItems.slice(0, 3).map((loan, idx) => {
                  const amount = Number(loan.amount) || 0;
                  const isLast = idx === Math.min(2, loanItems.length - 1);
                  return (
                    <TouchableOpacity
                      key={loan.id}
                      activeOpacity={0.7}
                      onPress={() => router.push(`/loans/${loan.id}` as Href)}
                      style={[
                        styles.flatListItemRow,
                        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: dividerColor },
                      ]}
                    >
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <AppText numberOfLines={1} style={styles.investRowTitle}>
                          {loan.purpose || loan.loanProductName || t('home.consumerLoan')}
                        </AppText>
                        <AppText style={[styles.investRowSub, { color: theme.mutedForeground }]}>
                          {t('home.code')} #{loan.id.slice(-4).toUpperCase()} · {loan.termMonths} {t('home.months')}
                        </AppText>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <AppText style={[styles.investRowAmount, { color: theme.foreground }]}>
                          {formatVnd(amount)}
                        </AppText>
                        <CompactStatusBadge
                          label={getVietnameseStatus(loan.status)}
                          tone={
                            ['ACTIVE', 'FUNDED', 'APPROVED'].includes(loan.status)
                              ? 'success'
                              : ['FUNDING'].includes(loan.status)
                                ? 'primary'
                                : ['OVERDUE', 'REJECTED'].includes(loan.status)
                                  ? 'danger'
                                  : 'warning'
                          }
                        />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                  {t('home.noLoans')}
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  {t('home.noLoansDesc')}
                </AppText>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function InvestorDashboardScreen() {
  const router = useRouter();
  const { t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const marketplace = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investments = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const currentUser = useAuthStore((state) => state.currentUser);

  const totalInvested = investments.data?.reduce((sum, item) => sum + Number(item.amount || 0), 0) || 0;
  const activeCount = investments.data?.length || 0;
  const availableCount = marketplace.data?.length || 0;

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <HomeHeader
        subtitle={
          currentUser?.fullName
            ? t('home.greeting', { name: currentUser.fullName })
            : t('home.investorSubtitle')
        }
        title={t('home.investorTitle')}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentWrap}>
          {/* Section 1: Thống kê số liệu */}
          <View style={[styles.metricsStrip, { borderBottomColor: dividerColor }]}>
            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.investedCapital')}</AppText>
              <AppText style={[styles.metricValue, { color: theme.foreground }]}>
                {formatVnd(totalInvested)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.portfolio')}</AppText>
              <AppText style={[styles.metricValue, { color: theme.primary }]}>
                {activeCount} {t('home.loansUnit')}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.readyOpportunities')}</AppText>
              <AppText style={[styles.metricValue, { color: '#10B981' }]}>
                {availableCount} {t('home.opportunitiesUnit')}
              </AppText>
            </View>
          </View>

          {/* Section 2: Khoản đầu tư của bạn */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 10 }]}>
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <BriefcaseBusiness color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    {t('home.yourInvestments')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {t('home.managePortfolioSubtitle')}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/portfolio')}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  {t('home.viewAll')}
                </AppText>
                <ChevronRight color={theme.primary} size={11} strokeWidth={2.4} />
              </TouchableOpacity>
            </View>

            {investments.loading ? (
              <LoadingState />
            ) : investments.error ? (
              <ResourceError error={investments.error} reload={investments.reload} />
            ) : investments.data?.length ? (
              <View style={{ marginTop: 6 }}>
                {investments.data.slice(0, 3).map((item, idx) => {
                  const isLast = idx === Math.min(2, investments.data!.length - 1);
                  return (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.7}
                      onPress={() => router.push(`/investments/${item.id}` as Href)}
                      style={[
                        styles.flatListItemRow,
                        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: dividerColor },
                      ]}
                    >
                      <View style={{ flex: 1, marginRight: 10 }}>
                        <AppText numberOfLines={1} style={styles.investRowTitle}>
                          {item.loan?.purpose ?? `${t('ui.common.loan')} #${item.loanId?.slice(-4).toUpperCase()}`}
                        </AppText>
                        <AppText style={[styles.investRowSub, { color: theme.mutedForeground }]}>
                          {t('home.code')} #{item.id.slice(-4).toUpperCase()}
                        </AppText>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <AppText style={[styles.investRowAmount, { color: theme.foreground }]}>
                          {formatVnd(Number(item.amount))}
                        </AppText>
                        <CompactStatusBadge label={item.status} tone="primary" />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                  {t('home.noInvestments')}
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  {t('home.noInvestmentsDesc')}
                </AppText>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push('/marketplace')}
                  style={[styles.primaryActionBtn, { backgroundColor: theme.primary, width: '100%', marginTop: 9 }]}
                >
                  <Zap color="#FFFFFF" fill="#FFFFFF" size={13} />
                  <AppText style={styles.primaryActionBtnText}>
                    {t('home.exploreNow')}
                  </AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Section 3: Cơ hội đang huy động */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 14 }]}>
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                  ]}
                >
                  <TrendingUp color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    {t('home.fundingOpportunities')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {t('home.fundingSubtitle')}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/marketplace')}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  {t('home.marketplace')}
                </AppText>
                <ChevronRight color={theme.primary} size={11} strokeWidth={2.4} />
              </TouchableOpacity>
            </View>

            {marketplace.loading ? (
              <LoadingState />
            ) : marketplace.error ? (
              <ResourceError error={marketplace.error} reload={marketplace.reload} />
            ) : marketplace.data?.length ? (
              <View style={{ marginTop: 6 }}>
                <LoanCard loan={marketplace.data[0]} />
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                  {t('home.noOpportunities')}
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  {t('home.noOpportunitiesDesc')}
                </AppText>
              </View>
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

export { PortfolioScreen } from '@/features/investor/components/portfolio-screen';


const styles = StyleSheet.create({
  scrollContainer: {
    paddingBottom: 24,
  },
  contentWrap: {
    width: '100%',
  },
  sectionBlock: {
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 13,
    paddingBottom: 13,
    borderBottomWidth: 1,
  },
  metricsStrip: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1.5,
  },
  metricDivider: {
    width: 1,
    height: 18,
    opacity: 0.6,
  },

  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  iconSquare: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 10,
    marginTop: 0.5,
  },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  viewAllText: {
    fontSize: 10.5,
    fontWeight: '600',
  },

  highlightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 1,
    marginBottom: 4,
  },
  highlightCol: {
    flex: 1,
  },
  highlightValue: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1.5,
  },
  primaryActionBtn: {
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  flatListItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
  },
  investRowTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  investRowSub: {
    fontSize: 9.5,
    marginTop: 1,
  },
  investRowAmount: {
    fontSize: 12,
    fontWeight: '700',
  },

  loanCardFlat: {
    width: '100%',
    gap: 8,
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 1,
  },
  purposeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  borrowerNameText: {
    fontSize: 10,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  verifiedText: {
    color: '#10B981',
    fontSize: 9.5,
    fontWeight: '600',
  },
  compactBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactBadgeText: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },
  progressSection: {
    marginTop: 2,
  },
  progressBarTrack: {
    height: 3.5,
    borderRadius: 2,
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 10.5,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
});
