import {
  Bell,
  BriefcaseBusiness,
  ChevronRight,
  CircleDollarSign,
  Landmark,
  ShieldCheck,
  TrendingUp,
  UserRound,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { Href, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { useTheme } from '@/hooks/use-theme';
import { spacing } from '@/theme/tokens';
import { useCreditScore } from '@/features/credit-score/api/credit-score.api';
import { getVietnameseStatus } from '@/features/finance/components/my-loans-screen';

function LoanCard({ loan }: { loan: ApiLoan }) {
  const router = useRouter();
  const theme = useTheme();
  const amount = Number(loan.amount);
  const fundedAmount = Number(loan.fundedAmount || 0);
  const percent = fundingPercent(fundedAmount, amount);
  const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;
  const borrowerName = loan.borrowerName || 'Người vay đã thẩm định';

  return (
    <View
      style={[
        styles.loanCard,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      {/* Header card: Mục đích + Người vay + Mã */}
      <View style={styles.loanCardHeader}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỤC ĐÍCH VAY</AppText>
          <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
            {loan.purpose}
          </AppText>
          <View style={styles.borrowerRow}>
            <UserRound color={theme.mutedForeground} size={10} />
            <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
              Người vay: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{borrowerName}</AppText>
            </AppText>
          </View>
        </View>

        <View style={styles.verifiedBadge}>
          <ShieldCheck color="#10B981" size={11} />
          <AppText style={styles.verifiedText}>Mã {loanCode}</AppText>
        </View>
      </View>

      {/* 4 Cột thông số khoản vay */}
      <View style={styles.statsRow}>
        <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN VAY</AppText>
          <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
            {formatVnd(amount)}
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'center' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
          <AppText style={[styles.statValue, { color: theme.primary }]}>
            {Number(loan.annualInterestRate).toFixed(1)}%/năm
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'center' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
          <AppText style={[styles.statValue, { color: theme.foreground }]}>
            {loan.termMonths} tháng
          </AppText>
        </View>

        <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TIẾN ĐỘ</AppText>
          <AppText style={[styles.statValue, { color: theme.foreground }]}>
            {percent}%
          </AppText>
        </View>
      </View>

      {/* Progress Bar */}
      <View style={styles.progressSection}>
        <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.max(3, percent)}%`, backgroundColor: theme.primary },
            ]}
          />
        </View>
      </View>

      {/* Nút Đầu tư ngay */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => router.push({ pathname: '/(app)/investments/invest', params: { loanId: loan.id } } as Href)}
        style={[styles.investButton, { backgroundColor: theme.primary }]}
      >
        <Zap color="#FFFFFF" fill="#FFFFFF" size={11} />
        <AppText numberOfLines={1} style={styles.investButtonText}>
          ĐẦU TƯ NGAY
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
          paddingTop: Math.max(insets.top, 12) + 4,
          paddingBottom: 12,
          paddingHorizontal: 14,
          width: '100%',
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <AppText
              numberOfLines={1}
              style={{ color: '#FFFFFF', fontSize: 15.5, fontWeight: '700' }}
            >
              {title}
            </AppText>
            <AppText style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 1 }}>
              {subtitle}
            </AppText>
          </View>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/notifications')}
            style={styles.notificationBtn}
          >
            <Bell color="#FFFFFF" size={16} />
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </View>
  );
}

function BorrowerDashboardScreen() {
  const router = useRouter();
  const theme = useTheme();
  const currentUser = useAuthStore((state) => state.currentUser);
  const { data: creditSummary, loading: creditLoading } = useCreditScore();
  const loansResource = useFinanceResource(useCallback(() => financeApi.borrowerLoans({ page: 1, limit: 50 }), []));

  const loanItems = loansResource.data?.items || [];
  const totalBorrowed = loanItems.reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const activeLoans = loanItems.filter((l) => ['ACTIVE', 'OVERDUE', 'FUNDED', 'FUNDING'].includes(l.status));
  const activeDebt = activeLoans.reduce((sum, l) => sum + Number(l.outstandingPrincipal || l.amount || 0), 0);
  const totalCount = loanItems.length;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <HomeHeader
        subtitle="Theo dõi hồ sơ vay và lịch trả nợ của bạn"
        title={currentUser?.fullName || 'Người vay P2P'}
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
      >
        <SmoothRefreshHeader refreshing={loansResource.loading} />
        <View style={styles.contentWrap}>
          {/* Quick Metrics Strip: Tổng quan đã vay */}
          <View style={[styles.metricsStrip, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TỔNG ĐÃ VAY</AppText>
              <AppText style={[styles.metricValue, { color: theme.foreground }]}>
                {formatVnd(totalBorrowed)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>DƯ NỢ HIỆN TẠI</AppText>
              <AppText style={[styles.metricValue, { color: theme.primary }]}>
                {formatVnd(activeDebt)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>HỒ SƠ VAY</AppText>
              <AppText style={[styles.metricValue, { color: '#10B981' }]}>
                {totalCount} khoản
              </AppText>
            </View>
          </View>

          {/* Card: Đăng ký vay vốn P2P */}
          <View
            style={[
              styles.dashboardCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
                  <Landmark color={theme.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    Vay vốn P2P linh hoạt
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {creditSummary?.ratingLabel ? `Điểm tín dụng: ${creditSummary.score} (${creditSummary.ratingLabel})` : 'Duyệt hồ sơ nhanh 24/7'}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}50` }]} />

            {/* 3 Highlight Columns */}
            <View style={styles.highlightRow}>
              <View style={styles.highlightCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  HẠN MỨC CỦA BẠN
                </AppText>
                {creditLoading || !creditSummary ? (
                  <View style={{ backgroundColor: theme.border, height: 12, width: 65, borderRadius: 3, opacity: 0.6, marginTop: 2 }} />
                ) : (
                  <AppText style={[styles.highlightValue, { color: theme.primary }]}>
                    {formatVnd(creditSummary.maxLoanAmount)}
                  </AppText>
                )}
              </View>

              <View style={[styles.highlightCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  LÃI SUẤT TỪ
                </AppText>
                <AppText style={[styles.highlightValue, { color: '#10B981' }]}>
                  8.5%/năm
                </AppText>
              </View>

              <View style={[styles.highlightCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  DUYỆT HỒ SƠ
                </AppText>
                <AppText style={[styles.highlightValue, { color: theme.foreground }]}>
                  Tự động 24/7
                </AppText>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/loans/apply')}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <AppText style={styles.primaryActionBtnText}>Đăng ký khoản vay mới</AppText>
            </TouchableOpacity>
          </View>

          {/* Card: Khoản vay của bạn */}
          <View
            style={[
              styles.dashboardCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
                  <CircleDollarSign color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    Khoản vay của bạn
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    {activeLoans.length > 0
                      ? `${activeLoans.length} khoản đang hoạt động`
                      : 'Quản lý hồ sơ và lịch trả nợ'}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/(app)/(tabs)/loans' as any)}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  Xem tất cả
                </AppText>
                <ChevronRight color={theme.primary} size={12} />
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}50` }]} />

            {loansResource.loading && !loansResource.data ? (
              <LoadingState />
            ) : loansResource.error ? (
              <ResourceError error={loansResource.error} reload={loansResource.reload} />
            ) : loanItems.length > 0 ? (
              <View style={{ gap: 6 }}>
                {loanItems.slice(0, 2).map((loan) => {
                  const amount = Number(loan.amount) || 0;
                  return (
                    <TouchableOpacity
                      key={loan.id}
                      activeOpacity={0.7}
                      onPress={() => router.push(`/loans/${loan.id}` as Href)}
                      style={[styles.investmentRowItem, { backgroundColor: theme.input, borderColor: theme.border }]}
                    >
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <AppText numberOfLines={1} style={styles.investRowTitle}>
                          {loan.purpose || loan.loanProductName || 'Khoản vay tiêu dùng'}
                        </AppText>
                        <AppText style={[styles.investRowSub, { color: theme.mutedForeground }]}>
                          Mã #{loan.id.slice(-4).toUpperCase()} · {loan.termMonths} tháng
                        </AppText>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <AppText style={[styles.investRowAmount, { color: theme.foreground }]}>
                          {formatVnd(amount)}
                        </AppText>
                        <StatusBadge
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
                  Chưa có khoản vay
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  Bạn chưa có khoản vay nào. Hãy đăng ký vay để nhận giải ngân nhanh!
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
  const theme = useTheme();
  const marketplace = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investments = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const currentUser = useAuthStore((state) => state.currentUser);

  // Tính tổng số tiền đang đầu tư
  const totalInvested = investments.data?.reduce((sum, item) => sum + Number(item.amount || 0), 0) || 0;
  const activeCount = investments.data?.length || 0;
  const availableCount = marketplace.data?.length || 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <HomeHeader
        subtitle="Tìm kiếm và quản lý danh mục đầu tư P2P"
        title={currentUser?.fullName || 'Nhà đầu tư'}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentWrap}>
          {/* Quick Metrics Strip */}
          <View style={[styles.metricsStrip, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>VỐN ĐẦU TƯ</AppText>
              <AppText style={[styles.metricValue, { color: theme.foreground }]}>
                {formatVnd(totalInvested)}
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>DANH MỤC</AppText>
              <AppText style={[styles.metricValue, { color: theme.primary }]}>
                {activeCount} khoản
              </AppText>
            </View>

            <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

            <View style={styles.metricItem}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>SẴN SÀNG</AppText>
              <AppText style={[styles.metricValue, { color: '#10B981' }]}>
                {availableCount} cơ hội
              </AppText>
            </View>
          </View>

          {/* Card: Khoản đầu tư của bạn */}
          <View
            style={[
              styles.dashboardCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
                  <BriefcaseBusiness color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    Khoản đầu tư của bạn
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    Quản lý danh mục và lợi nhuận
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/portfolio')}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  Xem tất cả
                </AppText>
                <ChevronRight color={theme.primary} size={12} />
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}50` }]} />

            {investments.loading ? (
              <LoadingState />
            ) : investments.error ? (
              <ResourceError error={investments.error} reload={investments.reload} />
            ) : investments.data?.length ? (
              <View style={{ gap: 6 }}>
                {investments.data
                  .slice(0, 2)
                  .map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      activeOpacity={0.7}
                      onPress={() => router.push(`/investments/${item.id}` as Href)}
                      style={[styles.investmentRowItem, { backgroundColor: theme.input, borderColor: theme.border }]}
                    >
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <AppText numberOfLines={1} style={styles.investRowTitle}>
                          {item.loan?.purpose ?? `Khoản vay #${item.loanId?.slice(-4).toUpperCase()}`}
                        </AppText>
                        <AppText style={[styles.investRowSub, { color: theme.mutedForeground }]}>
                          Mã #{item.id.slice(-4).toUpperCase()}
                        </AppText>
                      </View>

                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <AppText style={[styles.investRowAmount, { color: theme.foreground }]}>
                          {formatVnd(Number(item.amount))}
                        </AppText>
                        <StatusBadge label={item.status} tone="primary" />
                      </View>
                    </TouchableOpacity>
                  ))}
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                  Chưa có khoản đầu tư
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  Bạn chưa thực hiện khoản đầu tư nào.
                </AppText>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push('/marketplace')}
                  style={[styles.investButton, { backgroundColor: theme.primary, width: '100%', marginTop: 8 }]}
                >
                  <Zap color="#FFFFFF" fill="#FFFFFF" size={11} />
                  <AppText numberOfLines={1} style={styles.investButtonText}>
                    KHÁM PHÁ CƠ HỘI NGAY
                  </AppText>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Card: Cơ hội đang huy động */}
          <View
            style={[
              styles.dashboardCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={styles.cardHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
                  <TrendingUp color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.cardTitle}>
                    Cơ hội đang huy động
                  </AppText>
                  <AppText color="mutedForeground" style={styles.cardSubtitle}>
                    Các khoản vay P2P mở gọi vốn
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => router.push('/marketplace')}
                style={styles.viewAllRow}
              >
                <AppText style={[styles.viewAllText, { color: theme.primary }]}>
                  Thị trường
                </AppText>
                <ChevronRight color={theme.primary} size={12} />
              </TouchableOpacity>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}50` }]} />

            {marketplace.loading ? (
              <LoadingState />
            ) : marketplace.error ? (
              <ResourceError error={marketplace.error} reload={marketplace.reload} />
            ) : marketplace.data?.length ? (
              <LoanCard loan={marketplace.data[0]} />
            ) : (
              <View style={styles.emptyContainer}>
                <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                  Chưa có cơ hội
                </AppText>
                <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                  Hiện chưa có khoản vay nào đang huy động vốn.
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
    alignItems: 'center',
    paddingBottom: 24,
    paddingHorizontal: 10,
    paddingTop: 10,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 440,
    gap: 10,
  },

  /* Notification Bell */
  notificationBtn: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },

  /* Metrics Strip */
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 20,
    opacity: 0.6,
  },

  /* Dashboard Cards */
  dashboardCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 10.5,
    marginTop: 0.5,
  },
  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewAllText: {
    fontSize: 11,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
    width: '100%',
  },

  /* Borrower Highlights */
  highlightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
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
    height: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  /* Investment Item Row */
  investmentRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  investRowTitle: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  investRowSub: {
    fontSize: 9.5,
    marginTop: 1,
  },
  investRowAmount: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* Loan Card */
  loanCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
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
    marginTop: 1,
  },
  borrowerNameText: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: '#10B98115',
  },
  verifiedText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#10B981',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressSection: {
    marginTop: 2,
  },
  progressBarTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  /* Empty State inside Card */
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  emptyTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 10.5,
    marginTop: 2,
    textAlign: 'center',
  },

  investButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 42,
    borderRadius: 8,
    marginTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
