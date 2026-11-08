import { modernBankingColors } from '@/theme/tokens';
import React, { useMemo, useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useI18n } from '@/i18n/i18n-provider';

export function InvestPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
  }>();

  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();

  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const constraintsResource = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const unitAmount = constraintsResource.data?.inMultiplesOf ?? 0;

  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : quantityParam && unitAmount > 0
      ? Math.max(0, Number(quantityParam)) * unitAmount
      : 0;
  const quantity = unitAmount > 0 ? Math.max(0, Math.round(investmentAmount / unitAmount)) : 0;

  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;

  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;
  const sharePercentage = (shareRatio * 100).toFixed(1);

  const { totalProfit, totalIncome, schedule } = useMemo(() => {
    const n = termMonths;
    const r = annualRate / 100 / 12; // Lãi suất tháng
    const L = totalLoanPrincipal;

    // Tính số tiền người vay trả cố định mỗi kỳ (PMT)
    let pmt = 0;
    if (r > 0) {
      const compound = Math.pow(1 + r, n);
      pmt = (L * r * compound) / (compound - 1);
    } else {
      pmt = n > 0 ? L / n : 0;
    }

    // 1. Lập bảng trả nợ đầy đủ của Người vay
    let remainingBalance = L;
    let totalBorrowerInterest = 0;
    const borrowerSchedule = [];

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

      let principal = isLast ? remainingBalance : pmt - interest;
      if (principal > remainingBalance) {
        principal = remainingBalance;
      }
      remainingBalance = Math.max(0, remainingBalance - principal);

      borrowerSchedule.push({
        period: i,
        principal,
        interest,
        total: principal + interest,
      });
    }

    // 2. Tính số tiền gốc và lãi Nhà đầu tư nhận được theo % góp vốn
    const totalInvestorProfit = Math.round(totalBorrowerInterest * shareRatio);
    let accInvestorPrincipal = 0;
    let accInvestorInterest = 0;
    const investorSchedule = [];

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const bItem = borrowerSchedule[i - 1];

      let investorPrincipal = 0;
      let investorInterest = 0;

      if (isLast) {
        // Đảm bảo không bị lệch do làm tròn số học
        investorPrincipal = Math.max(0, investmentAmount - accInvestorPrincipal);
        investorInterest = Math.max(0, totalInvestorProfit - accInvestorInterest);
      } else {
        investorPrincipal = Math.round((bItem?.principal ?? 0) * shareRatio);
        investorInterest = Math.round((bItem?.interest ?? 0) * shareRatio);

        accInvestorPrincipal += investorPrincipal;
        accInvestorInterest += investorInterest;
      }

      const investorTotal = investorPrincipal + investorInterest;

      investorSchedule.push({
        period: i,
        principal: investorPrincipal,
        interest: investorInterest,
        total: investorTotal,
        isLast,
      });
    }

    const income = investmentAmount + totalInvestorProfit;

    return { totalProfit: totalInvestorProfit, totalIncome: income, schedule: investorSchedule };
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio]);

  const monthlyPayout = schedule[0]?.total ?? 0;

  const isCollapsible = schedule.length > 6;

  const yearFilters = useMemo(() => {
    if (schedule.length <= 12) return [];
    const list = [{ id: 'all', label: t('ui.investor.allPeriods', { count: schedule.length }) }];
    const totalYears = Math.ceil(schedule.length / 12);
    for (let y = 1; y <= totalYears; y++) {
      const startM = (y - 1) * 12 + 1;
      const endM = Math.min(y * 12, schedule.length);
      list.push({
        id: String(y),
        label: t('ui.investor.yearPeriod', { year: y, start: startM, end: endM }),
      });
    }
    return list;
  }, [schedule.length, t]);

  const displayedItems = useMemo(() => {
    if (!isCollapsible || isExpanded) {
      if (selectedYear === 'all') return schedule;
      const yNum = Number(selectedYear);
      return schedule.filter((item) => Math.ceil(item.period / 12) === yNum);
    }
    return schedule.slice(0, 3);
  }, [isCollapsible, isExpanded, selectedYear, schedule]);

  const lastItem = useMemo(() => {
    if (!isCollapsible || isExpanded) return null;
    return schedule[schedule.length - 1] ?? null;
  }, [isCollapsible, isExpanded, schedule]);

  const hiddenCount = Math.max(0, schedule.length - 4); // 3 kỳ đầu + 1 kỳ cuối = 4

  const handleContinue = () => {
    if (!currentLoan || unitAmount <= 0 || investmentAmount <= 0) return;
    router.push({
      pathname: '/(app)/investments/payment-source',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        amount: String(investmentAmount),
      },
    });
  };

  const renderScheduleRow = (item: (typeof schedule)[0], isLastInList: boolean) => {
    return (
      <View
        key={item.period}
        style={[
          styles.tableRow,
          !isLastInList && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `${theme.border}80` },
          item.isLast && { backgroundColor: `${theme.primary}06` },
        ]}
      >
        <View style={styles.rowLeft}>
          <View
            style={[
              styles.periodBadge,
              {
                backgroundColor: item.isLast ? `${theme.primary}18` : theme.input,
                borderColor: item.isLast ? theme.primary : 'transparent',
                borderWidth: item.isLast ? 1 : 0,
              },
            ]}
          >
            <AppText
              style={[
                styles.periodBadgeText,
                { color: item.isLast ? theme.primary : theme.foreground },
              ]}
            >
              {item.period}
            </AppText>
          </View>

          <View>
            <View style={styles.periodTitleRow}>
              <AppText style={[styles.periodTitle, { color: theme.foreground }]}>
                {t('ui.investor.period', { period: item.period })}
              </AppText>
              {item.isLast ? (
                <View style={[styles.lastPeriodTag, { backgroundColor: modernBankingColors.successBackground }]}>
                  <AppText style={[styles.lastPeriodTagText, { color: modernBankingColors.success }]}>
                    {t('ui.investor.finalSettlement')}
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText style={[styles.periodSub, { color: theme.mutedForeground }]}>
              {t('ui.investor.principalShort', { amount: formatVnd(item.principal, locale) })}
            </AppText>
          </View>
        </View>

        <View style={styles.rowRight}>
          <AppText style={[styles.periodTotalText, { color: theme.foreground }]}>
            {formatVnd(item.total, locale)}
          </AppText>
          <AppText style={styles.periodInterestText}>
            {t('ui.investor.interestShort', { amount: formatVnd(item.interest, locale) })}
          </AppText>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.previewStep')}
        title={t('ui.investor.previewTitle')}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 24, 40) },
        ]}
        style={styles.scrollView}
        {...SMOOTH_SCROLL_PROPS}
      >
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
          <View style={styles.cardHeaderRow}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.totalExpectedIncome')}
            </AppText>
            <View style={[styles.shareBadge, { backgroundColor: `${theme.primary}12` }]}>
              <AppText style={[styles.shareBadgeText, { color: theme.primary }]}>
                {t('ui.investor.shares', { quantity, percentage: sharePercentage })}
              </AppText>
            </View>
          </View>

          <AppText style={[styles.summaryCardAmount, { color: theme.foreground }]}>
            {formatVnd(totalIncome, locale)}
          </AppText>

          <View style={[styles.summaryCardColumns, { borderTopColor: `${theme.border}50` }]}>
            <View style={styles.summaryCardCol}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.principal')}</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {formatVnd(investmentAmount, locale)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'center' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.profit')}</AppText>
              <AppText style={[styles.statValue, { color: modernBankingColors.success }]}>
                +{formatVnd(totalProfit, locale)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'flex-end' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.monthlyIncome')}</AppText>
              <AppText style={[styles.statValue, { color: theme.primary }]}>
                ~{formatVnd(monthlyPayout, locale)}
              </AppText>
            </View>
          </View>
        </View>

        <View style={styles.scheduleHeader}>
          <View>
            <AppText style={[styles.scheduleTitle, { color: theme.foreground }]}>
              {t('ui.investor.scheduleTitle', { months: termMonths })}
            </AppText>
            <AppText style={[styles.scheduleCount, { color: theme.mutedForeground }]}>
              {t('ui.investor.scheduleSubtitle')}
            </AppText>
          </View>

          {isCollapsible ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setIsExpanded(!isExpanded)}
              style={[styles.headerToggleBtn, { backgroundColor: `${theme.primary}12` }]}
            >
              <AppText style={[styles.headerToggleText, { color: theme.primary }]}>
                {isExpanded ? t('ui.investor.collapseSummary') : t('ui.investor.showAllPeriods', { count: schedule.length })}
              </AppText>
              {isExpanded ? (
                <ChevronUp color={theme.primary} size={13} />
              ) : (
                <ChevronDown color={theme.primary} size={13} />
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        {isExpanded && yearFilters.length > 0 ? (
          <ScrollView
            contentContainerStyle={styles.yearTabsContainer}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {yearFilters.map((tab) => {
              const active = selectedYear === tab.id;
              return (
                <TouchableOpacity
                  activeOpacity={0.75}
                  key={tab.id}
                  onPress={() => setSelectedYear(tab.id)}
                  style={[
                    styles.yearChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.yearChipText,
                      { color: active ? modernBankingColors.white : theme.mutedForeground, fontWeight: active ? '700' : '500' },
                    ]}
                  >
                    {tab.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={[styles.tableCard, { borderTopColor: isDark ? '#374151' : modernBankingColors.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
          <View style={[styles.tableHeaderRow, { borderBottomColor: `${theme.border}60`, backgroundColor: `${theme.primary}04` }]}>
            <AppText style={[styles.tableHeaderLabel, { color: theme.mutedForeground }]}>
              {t('ui.investor.tablePrincipal')}
            </AppText>
            <AppText style={[styles.tableHeaderLabel, { color: theme.mutedForeground, textAlign: 'right' }]}>
              {t('ui.investor.tableIncome')}
            </AppText>
          </View>

          {displayedItems.map((item, index) =>
            renderScheduleRow(
              item,
              !lastItem && index === displayedItems.length - 1 && !isExpanded,
            ),
          )}

          {isCollapsible && !isExpanded ? (
            <>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsExpanded(true)}
                style={[
                  styles.collapsedIntervalCard,
                  {
                    backgroundColor: `${theme.primary}07`,
                    borderColor: `${theme.primary}25`,
                  },
                ]}
              >
                <View style={styles.collapsedIntervalLeft}>
                  <View style={[styles.collapsedIconBox, { backgroundColor: `${theme.primary}16` }]}>
                    <Layers color={theme.primary} size={15} />
                  </View>
                  <View style={{ flex: 1, paddingRight: 6 }}>
                    <AppText style={[styles.collapsedTitle, { color: theme.foreground }]}>
                      {t('ui.investor.middlePeriods', { count: hiddenCount, last: schedule.length - 1 })}
                    </AppText>
                    <AppText style={[styles.collapsedSubtitle, { color: theme.mutedForeground }]}>
                      {t('ui.investor.middlePeriodsSubtitle', { amount: formatVnd(monthlyPayout, locale) })}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.expandPill, { backgroundColor: theme.primary }]}>
                  <AppText style={styles.expandPillText}>{t('ui.investor.viewAll')}</AppText>
                  <ChevronDown color={modernBankingColors.white} size={11} />
                </View>
              </TouchableOpacity>

              {lastItem ? renderScheduleRow(lastItem, true) : null}

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setIsExpanded(true)}
                style={[styles.toggleExpandButton, { borderTopColor: `${theme.border}60` }]}
              >
                <AppText style={[styles.toggleExpandButtonText, { color: theme.primary }]}>
                  {t('ui.investor.showAllPeriods', { count: schedule.length })}
                </AppText>
                <ChevronDown color={theme.primary} size={13} />
              </TouchableOpacity>
            </>
          ) : null}

          {isCollapsible && isExpanded ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                setIsExpanded(false);
                setSelectedYear('all');
              }}
              style={[styles.toggleExpandButton, { borderTopColor: `${theme.border}60` }]}
            >
              <AppText style={[styles.toggleExpandButtonText, { color: theme.primary }]}>
                {t('ui.investor.collapseSummary')}
              </AppText>
              <ChevronUp color={theme.primary} size={13} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: 12, marginTop: 16 }}>
          <AppButton
            disabled={!currentLoan || investmentAmount <= 0}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            onPress={handleContinue}
            style={styles.continueButton}
            textStyle={styles.continueButtonText}
          >
            {t('ui.investor.continueStep', { step: 3 })}
          </AppButton>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
    paddingBottom: 24,
  },

  summaryCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  microLabel: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  shareBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  shareBadgeText: {
    fontSize: 13,
    fontWeight: '500',
  },
  summaryCardAmount: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 6,
    marginBottom: 8,
  },
  summaryCardColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summaryCardCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '600',
  },

  scheduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingHorizontal: 12,
  },
  scheduleTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  scheduleCount: {
    fontSize: 14,
    fontWeight: '400',
  },
  headerToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  headerToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },

  yearTabsContainer: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 2,
  },
  yearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  yearChipText: {
    fontSize: 13,
  },

  tableCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    width: '100%',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableHeaderLabel: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },

  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  periodBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  periodTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  periodTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  lastPeriodTag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  lastPeriodTagText: {
    fontSize: 13,
    fontWeight: '500',
  },
  periodSub: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 1,
  },
  rowRight: {
    alignItems: 'flex-end',
  },
  periodTotalText: {
    fontSize: 14,
    fontWeight: '600',
  },
  periodInterestText: {
    fontSize: 14,
    fontWeight: '500',
    color: modernBankingColors.success,
    marginTop: 1,
  },

  collapsedIntervalCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderStyle: 'dashed',
  },
  collapsedIntervalLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  collapsedIconBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  collapsedSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 1,
  },
  expandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 12,
  },
  expandPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: modernBankingColors.white,
  },

  toggleExpandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleExpandButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },

  continueButton: {
    height: 50,
    minHeight: 50,
    width: '100%',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueButtonText: {
    color: modernBankingColors.white,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
