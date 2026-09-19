import {
  BriefcaseBusiness,
  ChevronRight,
  CircleDollarSign,
  Eye,
  EyeOff,
  Landmark,
  Plus,
  ShieldCheck,
  Tag,
  TrendingUp,
  UserRound,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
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
import { ApiInvestment, ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';
import { useCreditScore } from '@/features/credit-score/api/credit-score.api';
import { getVietnameseStatus } from './my-loans-screen';
import { useAppTheme } from '@/theme/theme-provider';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/hooks/use-theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '@/i18n/i18n-provider';
import { AppHeader } from '@/components/navigation/app-header';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';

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
  const { locale, t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const amount = Number(loan.amount);
  const fundedAmount = Number(loan.fundedAmount || 0);
  const percent = fundingPercent(fundedAmount, amount);
  const loanCode = `#${(loan.referenceCode || loan.id).slice(-4).toUpperCase()}`;
  const borrowerName = loan.borrowerName || t('ui.investor.verified');
  const annualRate = Number(loan.annualInterestRate) || 0;
  const purpose = loan.purpose?.trim() || loan.loanProductName || 'Khoản vay P2P';

  return (
    <View style={styles.loanCardFlat}>
      <View style={styles.loanCardHeader}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
            {purpose}
          </AppText>
          <View style={styles.borrowerRow}>
            <View style={styles.codeTag}>
              <Tag color={theme.mutedForeground} size={10} />
              <AppText style={[styles.codeText, { color: theme.mutedForeground }]}>{loanCode}</AppText>
            </View>
            <View style={{ width: 1, height: 10, backgroundColor: isDark ? '#374151' : '#E5E7EB', marginHorizontal: 3 }} />
            <UserRound color={theme.mutedForeground} size={10} />
            <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
              {t('ui.investor.borrower')}<AppText style={{ fontWeight: '600', color: theme.foreground }}>{borrowerName}</AppText>
            </AppText>
          </View>
        </View>

        <View
          style={[
            styles.statusBadgeAmber,
            {
              backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7',
              borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A',
            },
          ]}
        >
          <AppText style={[styles.statusBadgeTextAmber, { color: isDark ? '#FBBF24' : '#D97706' }]}>
            Đang gọi vốn
          </AppText>
        </View>
      </View>

      <View
        style={[
          styles.statsGridBox,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB',
            borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB',
          },
        ]}
      >
        <View style={styles.statsRow}>
          <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>SỐ TIỀN VAY</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
              {formatVnd(amount, locale)}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.primary }]}>
              {annualRate.toFixed(1)}%/năm
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
              {loan.termMonths} {t('home.months')}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>TIẾN ĐỘ</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
              {percent}%
            </AppText>
          </View>
        </View>
      </View>

      <View style={styles.progressSection}>
        <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB' }]}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.max(3, percent)}%`, backgroundColor: theme.primary },
            ]}
          />
        </View>
        <AppText style={{ fontSize: 9.5, color: theme.mutedForeground, marginTop: 3, textAlign: 'right' }}>
          Đã huy động {formatVnd(fundedAmount, locale)} / {formatVnd(amount, locale)}
        </AppText>
      </View>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => {
          accountSecurityApi.getStatus().then((status) => {
            if (!status.transactionPinConfigured) {
              Alert.alert(
                'Thiết lập mã PIN giao dịch',
                'Bạn cần thiết lập mã PIN giao dịch trước khi đầu tư.',
                [
                  { text: 'Huỷ', style: 'cancel' },
                  { text: 'Thiết lập ngay', onPress: () => router.push('/(app)/settings/security' as any) },
                ],
              );
              return;
            }
            if (!status.smartOtpEnabled) {
              Alert.alert(
                'Kích hoạt Smart OTP',
                'Bạn cần kích hoạt Smart OTP trước khi đầu tư.',
                [
                  { text: 'Huỷ', style: 'cancel' },
                  { text: 'Kích hoạt ngay', onPress: () => router.push('/(app)/settings/smart-otp' as any) },
                ],
              );
              return;
            }
            router.push({ pathname: '/(app)/investments/invest', params: { loanId: loan.id } } as Href);
          }).catch(() => {
            // Fallback: let user proceed; backend will enforce
            router.push({ pathname: '/(app)/investments/invest', params: { loanId: loan.id } } as Href);
          });
        }}
        style={[styles.primaryActionBtn, { backgroundColor: theme.primary, marginTop: 6 }]}
      >
        <Zap color="#FFFFFF" fill="#FFFFFF" size={13} />
        <AppText numberOfLines={1} style={styles.primaryActionBtnText}>
          {t('ui.investor.invest')}
        </AppText>
        <ChevronRight color="#FFFFFF" size={13} strokeWidth={2.4} />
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
  const { locale, t } = useI18n();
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
                {formatVnd(totalBorrowed, locale)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('home.activeDebt')}</AppText>
              <AppText style={[styles.metricValue, { color: theme.primary }]}>
                {formatVnd(activeDebt, locale)}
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
                    {formatVnd(creditSummary.maxLoanAmount, locale)}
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
                          {formatVnd(amount, locale)}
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

function getInvestmentStatusDisplay(status: string) {
  const normalized = (status || '').toUpperCase();
  switch (normalized) {
    case 'ACTIVE':
      return { label: 'Đang sinh lời', tone: 'success' as const };
    case 'CONFIRMED':
      return { label: 'Đã xác nhận', tone: 'primary' as const };
    case 'COMMITTED':
    case 'PENDING':
    case 'FUNDING':
      return { label: 'Đang huy động', tone: 'warning' as const };
    case 'COMPLETED':
    case 'REPAID':
    case 'SETTLED':
      return { label: 'Đã tất toán', tone: 'success' as const };
    default:
      return { label: status, tone: 'primary' as const };
  }
}

function InvestorDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { locale, t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const [showBalance, setShowBalance] = useState(true);

  const marketplace = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investments = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const currentUser = useAuthStore((state) => state.currentUser);

  const investmentList: ApiInvestment[] = useMemo(() => {
    if (Array.isArray(investments.data)) return investments.data;
    if (investments.data && Array.isArray((investments.data as any).items)) return (investments.data as any).items;
    return [];
  }, [investments.data]);

  const marketplaceList: ApiLoan[] = useMemo(() => {
    if (Array.isArray(marketplace.data)) return marketplace.data;
    if (marketplace.data && Array.isArray((marketplace.data as any).items)) return (marketplace.data as any).items;
    return [];
  }, [marketplace.data]);

  const totalInvested = investmentList.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const activeCount = investmentList.length;
  const availableCount = marketplaceList.length;

  const isRefreshing = investments.loading || marketplace.loading;
  const handleRefresh = useCallback(() => {
    investments.reload();
    marketplace.reload();
  }, [investments, marketplace]);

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
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[styles.scrollContainer, { paddingBottom: 12 }]}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={handleRefresh}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={isRefreshing}
            tintColor="transparent"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={isRefreshing} />
        <View style={styles.contentWrap}>
          {/* Section 1: Thẻ tài sản nhà đầu tư cao cấp */}
          <View
            style={[
              styles.portfolioHeroCard,
              {
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.05)' : '#FFFDF5',
                borderColor: isDark ? 'rgba(245, 158, 11, 0.15)' : '#FEF3C7',
                borderBottomColor: dividerColor,
              },
            ]}
          >
            <View style={styles.portfolioHeroHeader}>
              <View style={styles.portfolioHeroLabelRow}>
                <Wallet color={theme.primary} size={15} />
                <AppText numberOfLines={1} style={[styles.portfolioHeroLabel, { color: theme.mutedForeground }]}>
                  {t('home.investedCapital')}
                </AppText>
                <TouchableOpacity
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => setShowBalance(!showBalance)}
                  style={{ marginLeft: 6 }}
                >
                  {showBalance ? (
                    <Eye color={theme.mutedForeground} size={14} />
                  ) : (
                    <EyeOff color={theme.mutedForeground} size={14} />
                  )}
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.profitRatePill,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0',
                  },
                ]}
              >
                <TrendingUp color="#10B981" size={11} strokeWidth={2.4} />
                <AppText style={styles.profitRatePillText}>~18.0%/năm</AppText>
              </View>
            </View>

            <AppText numberOfLines={1} style={[styles.portfolioHeroAmount, { color: theme.foreground }]}>
              {showBalance ? formatVnd(totalInvested, locale) : '•••••••• đ'}
            </AppText>

            {/* 3 Thống kê chi tiết */}
            <View style={[styles.portfolioHeroStatsRow, { borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }]}>
              <View style={styles.heroStatItem}>
                <AppText numberOfLines={1} style={[styles.heroStatLabel, { color: theme.mutedForeground }]}>
                  {t('home.portfolio')}
                </AppText>
                <AppText numberOfLines={1} style={[styles.heroStatVal, { color: theme.foreground }]}>
                  {activeCount} {t('home.loansUnit')}
                </AppText>
              </View>

              <View style={[styles.heroStatDivider, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#E5E7EB' }]} />

              <View style={styles.heroStatItem}>
                <AppText numberOfLines={1} style={[styles.heroStatLabel, { color: theme.mutedForeground }]}>
                  Lãi suất TB
                </AppText>
                <AppText numberOfLines={1} style={[styles.heroStatVal, { color: theme.primary }]}>
                  18.0%/năm
                </AppText>
              </View>

              <View style={[styles.heroStatDivider, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#E5E7EB' }]} />

              <View style={styles.heroStatItem}>
                <AppText numberOfLines={1} style={[styles.heroStatLabel, { color: theme.mutedForeground }]}>
                  {t('home.readyOpportunities')}
                </AppText>
                <AppText numberOfLines={1} style={[styles.heroStatVal, { color: '#10B981' }]}>
                  {availableCount} {t('home.opportunitiesUnit')}
                </AppText>
              </View>
            </View>

            {/* 2 Quick Action Buttons */}
            <View style={styles.heroActionsRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/marketplace')}
                style={[styles.heroActionBtn, { backgroundColor: theme.primary }]}
              >
                <Zap color="#FFFFFF" fill="#FFFFFF" size={13} />
                <AppText numberOfLines={1} style={styles.heroActionBtnText}>
                  Khám phá cơ hội
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/portfolio')}
                style={[
                  styles.heroActionBtnOutlined,
                  {
                    borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : `${theme.primary}50`,
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : `${theme.primary}12`,
                  },
                ]}
              >
                <BriefcaseBusiness color={theme.primary} size={13} />
                <AppText numberOfLines={1} style={[styles.heroActionBtnOutlinedText, { color: theme.primary }]}>
                  Quản lý danh mục
                </AppText>
              </TouchableOpacity>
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

            {investments.loading && !investments.data ? (
              <LoadingState />
            ) : investments.error ? (
              <ResourceError error={investments.error} reload={investments.reload} />
            ) : investmentList.length ? (
              <View style={{ marginTop: 6 }}>
                {investmentList.slice(0, 3).map((item, idx) => {
                  const isLast = idx === Math.min(2, investmentList.length - 1);
                  const purpose =
                    item.loan?.purpose?.trim() ||
                    (item.loan?.borrowerName
                      ? `Khoản vay - ${item.loan.borrowerName}`
                      : `Khoản vay #${(item.loan?.referenceCode || item.loanId || item.id).slice(-4).toUpperCase()}`);
                  const code = item.referenceCode || `#${item.id.slice(-4).toUpperCase()}`;
                  const statusInfo = getInvestmentStatusDisplay(item.status);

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
                          {purpose}
                        </AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                          <Tag color={theme.mutedForeground} size={9.5} />
                          <AppText style={[styles.investRowSub, { color: theme.mutedForeground }]}>
                            {code}
                            {item.loan?.annualInterestRate ? ` · ${Number(item.loan.annualInterestRate).toFixed(1)}%/năm` : ''}
                            {item.loan?.termMonths ? ` · ${item.loan.termMonths}T` : ''}
                          </AppText>
                        </View>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 3 }}>
                        <AppText style={[styles.investRowAmount, { color: theme.foreground }]}>
                          {formatVnd(Number(item.amount), locale)}
                        </AppText>
                        <CompactStatusBadge label={statusInfo.label} tone={statusInfo.tone} />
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
                  <AppText numberOfLines={1} style={styles.primaryActionBtnText}>
                    {t('home.exploreNow')}
                  </AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Section 3: Cơ hội đang huy động */}
          <View style={[styles.sectionBlock, { borderBottomWidth: 0, paddingBottom: 8 }]}>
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

            {marketplace.loading && !marketplace.data ? (
              <LoadingState />
            ) : marketplace.error ? (
              <ResourceError error={marketplace.error} reload={marketplace.reload} />
            ) : marketplaceList.length ? (
              <View style={{ marginTop: 6 }}>
                <LoanCard loan={marketplaceList[0]} />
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

  /* Hero Card for Investor Portfolio */
  portfolioHeroCard: {
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  portfolioHeroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  portfolioHeroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  portfolioHeroLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  profitRatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  profitRatePillText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
  },
  portfolioHeroAmount: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 6,
    marginBottom: 12,
  },
  portfolioHeroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
  },
  heroStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  heroStatLabel: {
    fontSize: 10.5,
    fontWeight: '500',
    marginBottom: 2,
  },
  heroStatVal: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  heroStatDivider: {
    width: 1,
    height: 18,
  },
  heroActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  heroActionBtn: {
    flex: 1,
    height: 38,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroActionBtnOutlined: {
    flex: 1,
    height: 38,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroActionBtnOutlinedText: {
    fontSize: 12,
    fontWeight: '700',
  },

  /* Loan Card styles */
  codeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
  },
  codeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  statusBadgeAmber: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  statusBadgeTextAmber: {
    fontSize: 10,
    fontWeight: '600',
  },
  statsGridBox: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 2,
  },
});
