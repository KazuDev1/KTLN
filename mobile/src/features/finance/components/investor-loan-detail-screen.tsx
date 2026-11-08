import { modernBankingColors } from '@/theme/tokens';
import {
  Landmark,
  ShieldCheck,
  UserRound,
  Zap,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { EmptyState, ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { ApiLoan, apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

function LoanSummary({ loan, onInvest }: { loan: ApiLoan; onInvest?: () => void }) {
  const { theme, mode } = useAppTheme();
  const { locale } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const isDark = mode === 'dark';
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount || 0);
  const percent = fundingPercent(funded, amount);
  const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;
  const borrowerName = loan.borrowerName || 'Người vay đã thẩm định';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const remainingMs = loan.fundingExpiresAt ? new Date(loan.fundingExpiresAt).getTime() - now : null;
  const remainingLabel = remainingMs == null
    ? null
    : remainingMs <= 0
      ? 'Đã hết hạn'
      : remainingMs >= 86_400_000
        ? `Còn ${Math.floor(remainingMs / 86_400_000)} ngày`
        : `Còn ${Math.max(1, Math.floor(remainingMs / 3_600_000))} giờ`;

  return (
    <View style={styles.contentWrap}>
      {/* Section 1: Tổng quan cơ hội */}
      <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroHeaderLeft}>
            <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` }]}>
              <Landmark color={theme.primary} size={15} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText numberOfLines={1} style={[styles.heroTitle, { color: theme.foreground }]}>
                {loan.purpose || 'Khoản vay P2P'}
              </AppText>
              <View style={styles.borrowerRow}>
                <UserRound color={theme.mutedForeground} size={10} />
                <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                  Người vay: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{borrowerName}</AppText>
                </AppText>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.verifiedBadge,
              {
                backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground,
                borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : modernBankingColors.border,
              },
            ]}
          >
            <ShieldCheck color={modernBankingColors.success} size={10} strokeWidth={2.4} />
            <AppText style={styles.verifiedText}>Mã {loanCode}</AppText>
          </View>
        </View>

        <View style={styles.amountDisplaySection}>
          <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
            SỐ TIỀN HUY ĐỘNG
          </AppText>
          <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
            {formatVnd(amount, locale)}
          </AppText>
        </View>

        <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
          <View style={styles.metricCol}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
            <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>
              {Number(loan.annualInterestRate).toFixed(1)}%/năm
            </AppText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

          <View style={[styles.metricCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
            <AppText style={[styles.metricVal, { color: theme.foreground }]}>
              {loan.termMonths} tháng
            </AppText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

          <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TIẾN ĐỘ</AppText>
            <AppText style={[styles.metricVal, { color: theme.primary }]}>
              {percent}%
            </AppText>
          </View>
        </View>

        <View style={[styles.fundingSection, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}08`, borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : `${theme.primary}20` }]}>
          <View style={styles.fundingHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Zap color={theme.primary} fill={theme.primary} size={11} />
              <AppText style={[styles.fundingLabel, { color: theme.foreground }]}>
                Tiến độ huy động vốn
              </AppText>
            </View>
            <AppText style={[styles.fundingPercentText, { color: theme.primary }]}>
              {percent}%
            </AppText>
          </View>

          <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(4, percent)}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>

          <View style={styles.fundingSubRow}>
            <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
              Đã huy động: <AppText style={{ fontWeight: '700', color: theme.foreground, fontSize: 9.5 }}>{formatVnd(funded, locale)}</AppText>
            </AppText>
            <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
              Mục tiêu: {formatVnd(amount, locale)}
            </AppText>
          </View>
          {loan.status === 'FUNDING' && loan.fundingExpiresAt ? (
            <AppText style={[styles.fundingSubText, { color: theme.mutedForeground, marginTop: 7 }]}>
              Hạn gọi vốn: {new Date(loan.fundingExpiresAt).toLocaleDateString('vi-VN')} · {remainingLabel}
            </AppText>
          ) : null}
        </View>

        {onInvest ? (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onInvest}
            style={[styles.primaryActionBtn, { backgroundColor: theme.primary, marginTop: 14 }]}
          >
            <Zap color={modernBankingColors.white} fill={modernBankingColors.white} size={13} />
            <AppText style={styles.primaryActionBtnText}>Đầu tư vào khoản vay</AppText>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

export function InvestorLoanDetailScreen() {
  const router = useRouter();
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push('/marketplace');
    }
  }, [router]);

  if (resource.loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader onBack={handleBack} subtitle="Đang tải cơ hội..." title="Chi tiết khoản vay" />
        <LoadingState />
      </View>
    );
  }

  if (resource.error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader onBack={handleBack} subtitle="Sự cố kết nối" title="Chi tiết khoản vay" />
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </View>
    );
  }

  const loan = resource.data?.find((item) => item.id === id);
  if (!loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader onBack={handleBack} subtitle="Không tìm thấy hồ sơ" title="Chi tiết khoản vay" />
        <EmptyState message="Khoản vay không tồn tại hoặc không còn mở để đầu tư." title="Không tìm thấy khoản vay" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={handleBack}
        subtitle={`Mã #${loan.id.slice(-4).toUpperCase()} • Cơ hội đầu tư`}
        title="Chi tiết khoản vay"
      />
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 16) + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        <LoanSummary loan={loan} onInvest={() => router.push(`/investments/invest?loanId=${loan.id}`)} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  contentWrap: {
    width: '100%',
  },
  sectionBlock: {
    width: '100%',
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  iconSquare: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 13,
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
    color: modernBankingColors.success,
    fontSize: 9.5,
    fontWeight: '600',
  },

  amountDisplaySection: {
    paddingVertical: 2,
    marginTop: 2,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 1,
  },
  bigAmountText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginVertical: 1,
  },

  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  metricCol: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
    opacity: 0.6,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
  },

  fundingSection: {
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  fundingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  fundingLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  fundingPercentText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 3.5,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  fundingSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 3,
  },
  fundingSubText: {
    fontSize: 9.5,
  },

  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
