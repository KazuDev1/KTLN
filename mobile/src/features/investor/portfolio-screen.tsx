import { modernBankingColors, typography } from '@/theme/tokens';
import { isHistoricalInvestment, TRANSFERRED_INVESTMENT_LABEL } from './investor-exit-actions';
import React, { useState, useMemo, useCallback } from 'react';
import { Modal, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Href, useRouter } from 'expo-router';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  UserRound,
  Wallet,
  X,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiInvestment,
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { TranslationKey } from '@/i18n/types';

type FilterTab = 'ALL' | 'ACTIVE' | 'FUNDING' | 'COMPLETED';

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function getStatusDisplay(status: string, t: Translate) {
  const normalized = (status || '').toUpperCase();
  switch (normalized) {
    case 'ACTIVE':
      return {
        label: t('ui.investor.earningInvestments'),
        bg: modernBankingColors.successBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.success,
        icon: CheckCircle2,
      };
    case 'CONFIRMED':
      return {
        label: t('ui.investor.confirmed'),
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
        color: modernBankingColors.primary,
        icon: CheckCircle2,
      };
    case 'COMMITTED':
    case 'PENDING':
    case 'FUNDING':
      return {
        label: t('ui.investor.fundingInvestments'),
        bg: modernBankingColors.warningBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.warning,
        icon: Clock,
      };
    case 'REFUND_PENDING':
      return {
        label: t('ui.investor.refundPending'),
        bg: modernBankingColors.warningBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.warning,
        icon: Clock,
      };
    case 'REFUND_RECONCILIATION':
      return {
        label: t('ui.investor.refundReconciliation'),
        bg: modernBankingColors.warningBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.warning,
        icon: Clock,
      };
    case 'REFUNDED':
      return {
        label: t('ui.investor.refunded'),
        bg: modernBankingColors.successBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.success,
        icon: CheckCircle2,
      };
    case 'TRANSFERRED':
      return { label: TRANSFERRED_INVESTMENT_LABEL, bg: modernBankingColors.primaryLight, border: modernBankingColors.border, color: modernBankingColors.primary, icon: FileCheck };
    case 'COMPLETED':
    case 'REPAID':
    case 'SETTLED':
      return {
        label: t('ui.investor.settledInvestments'),
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
        color: modernBankingColors.primary,
        icon: FileCheck,
      };
    default:
      return {
        label: status || t('ui.investor.active'),
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
        color: modernBankingColors.primary,
        icon: CheckCircle2,
      };
  }
}

export function PortfolioScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBalance, setShowBalance] = useState(true);
  const [selectedContract, setSelectedContract] = useState<ApiInvestment | null>(null);

  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const summaryResource = useFinanceResource(useCallback(() => financeApi.investmentSummary(), []));
  const rawInvestments = resource.data ?? [];

  const reloadPortfolio = useCallback(async () => {
    await Promise.all([resource.reload(), summaryResource.reload()]);
  }, [resource.reload, summaryResource.reload]);

  const stats = useMemo(() => {
    let totalInvested = 0;
    let totalInterestEarned = 0;
    let activeContracts = 0;
    let weightedRateSum = 0;

    for (const item of rawInvestments) {
      const amt = Number(item.investedPrincipal ?? item.amount) || 0;
      const rate = Number(item.loan?.annualInterestRate) || 0;
      const normStatus = (item.status || '').toUpperCase();

      if (!['FAILED', 'CANCELLED', 'REFUNDED'].includes(normStatus)) {
        totalInvested += amt;
        weightedRateSum += rate * amt;
      }
      totalInterestEarned += Number(item.interestReceived) || 0;

      if (normStatus === 'ACTIVE' || normStatus === 'CONFIRMED' || normStatus === 'COMMITTED') {
        activeContracts++;
      }
    }

    const avgRate = totalInvested > 0 ? weightedRateSum / totalInvested : 0;

    return {
      totalInvested: summaryResource.data?.totalInvested ?? totalInvested,
      interestEarned: summaryResource.data?.interestEarned ?? totalInterestEarned,
      activeContracts: summaryResource.data?.activeInvestments ?? activeContracts,
      totalContracts: rawInvestments.length,
      avgRate,
    };
  }, [rawInvestments, summaryResource.data]);

  const filteredInvestments = useMemo(() => {
    return rawInvestments.filter((item) => {
      const normStatus = (item.status || '').toUpperCase();

      if (activeTab === 'ACTIVE') {
        if (normStatus !== 'ACTIVE' && normStatus !== 'CONFIRMED') return false;
      } else if (activeTab === 'FUNDING') {
        if (!['COMMITTED', 'PENDING', 'FUNDING', 'REFUND_PENDING', 'REFUND_RECONCILIATION'].includes(normStatus)) return false;
      } else if (activeTab === 'COMPLETED') {
        if (!isHistoricalInvestment(normStatus)) return false;
      }

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const refCode = (item.referenceCode || item.id || '').toLowerCase();
        const purpose = (item.loan?.purpose || '').toLowerCase();
        const borrower = (item.loan?.borrowerName || '').toLowerCase();
        const loanCode = (item.loan?.referenceCode || item.loanId || '').toLowerCase();

        return (
          refCode.includes(query) ||
          purpose.includes(query) ||
          borrower.includes(query) ||
          loanCode.includes(query)
        );
      }

      return true;
    });
  }, [rawInvestments, activeTab, searchQuery]);

  const counts = useMemo(() => {
    let active = 0;
    let funding = 0;
    let completed = 0;

    for (const item of rawInvestments) {
      const s = (item.status || '').toUpperCase();
      if (s === 'ACTIVE' || s === 'CONFIRMED') active++;
      else if (s === 'COMMITTED' || s === 'PENDING' || s === 'FUNDING') funding++;
      else if (isHistoricalInvestment(s)) completed++;
    }

    return {
      all: rawInvestments.length,
      active,
      funding,
      completed,
    };
  }, [rawInvestments]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        subtitle={t('ui.investor.portfolioSubtitle')}
        title={t('ui.investor.portfolio')}
      />

      <View style={{ paddingHorizontal: 18, paddingTop: 10 }}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => router.push('/(app)/investor-exits' as Href)}
          style={{ alignItems: 'center', backgroundColor: `${theme.primary}12`, borderColor: `${theme.primary}35`, borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', padding: 11 }}
        >
          <ArrowUpRight color={theme.primary} size={16} />
          <AppText style={{ color: theme.primary, fontSize: 14, fontWeight: '800' }}>Chợ chuyển nhượng đầu tư</AppText>
        </TouchableOpacity>
      </View>

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={reloadPortfolio}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={resource.loading}
            tintColor="transparent"
          />
        }
      >
        <SmoothRefreshHeader refreshing={resource.loading} />
        <View
          style={[
            styles.overviewCard,
            {
              borderBottomColor: isDark ? '#374151' : modernBankingColors.border,
            },
          ]}
        >
          <View style={styles.overviewTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.cardIconWrapper, { backgroundColor: `${theme.primary}15` }]}>
                <Wallet color={theme.primary} size={15} />
              </View>
              <AppText color="mutedForeground" style={styles.overviewLabel} variant="caption">
                {t('ui.investor.portfolioTotalCapital')}
              </AppText>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              hitSlop={8}
              onPress={() => setShowBalance(!showBalance)}
              style={styles.eyeBtn}
            >
              {showBalance ? (
                <Eye color={theme.mutedForeground} size={17} />
              ) : (
                <EyeOff color={theme.mutedForeground} size={17} />
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.amountWrap}>
            <AppText style={[styles.mainAmount, { color: theme.foreground }]}>
              {showBalance ? formatVnd(stats.totalInvested, locale) : '•••••••• ₫'}
            </AppText>
          </View>

          <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

          <View style={styles.subStatsRow}>
            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <TrendingUp color={modernBankingColors.success} size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  {t('ui.investor.portfolioInterestReceived')}
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: modernBankingColors.success }]}>
                {showBalance ? `+${formatVnd(stats.interestEarned, locale)}` : '•••••• ₫'}
              </AppText>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: `${theme.border}70` }]} />

            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <FileCheck color={theme.primary} size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  {t('ui.investor.portfolioContracts')}
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: theme.foreground }]}>
                {stats.activeContracts} / {stats.totalContracts} {t('ui.investor.portfolioContractsEffective')}
              </AppText>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: `${theme.border}70` }]} />

            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Percent color={modernBankingColors.warning} size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  {t('ui.investor.portfolioAverageRate')}
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: modernBankingColors.warning }]}>
                {stats.avgRate.toFixed(1)}%/năm
              </AppText>
            </View>
          </View>

          <View style={styles.quickActionRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/marketplace' as Href)}
              style={[styles.quickBtn, { backgroundColor: `${theme.primary}12`, borderColor: `${theme.primary}30` }]}
            >
              <Zap color={theme.primary} size={13} />
              <AppText style={[styles.quickBtnText, { color: theme.primary }]}>
                {t('ui.investor.investMore')}
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/wallet' as Href)}
              style={[styles.quickBtn, { backgroundColor: theme.input, borderColor: theme.border }]}
            >
              <CircleDollarSign color={theme.mutedForeground} size={13} />
              <AppText style={[styles.quickBtnText, { color: theme.foreground }]}>
                {t('ui.investor.walletAccount')}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.filterSection}>
          <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Search color={theme.mutedForeground} size={15} />
            <TextInput
              onChangeText={setSearchQuery}
              placeholder={t('ui.investor.searchContracts')}
              placeholderTextColor={theme.mutedForeground}
              style={[styles.searchInput, { color: theme.foreground }]}
              value={searchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <X color={theme.mutedForeground} size={15} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('ALL')}
              style={[
                styles.tabPill,
                activeTab === 'ALL'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'ALL' ? modernBankingColors.white : theme.mutedForeground },
                ]}
              >
                {t('ui.investor.allInvestments')} ({counts.all})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('ACTIVE')}
              style={[
                styles.tabPill,
                activeTab === 'ACTIVE'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'ACTIVE' ? modernBankingColors.white : theme.mutedForeground },
                ]}
              >
                {t('ui.investor.earningInvestments')} ({counts.active})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('FUNDING')}
              style={[
                styles.tabPill,
                activeTab === 'FUNDING'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'FUNDING' ? modernBankingColors.white : theme.mutedForeground },
                ]}
              >
                {t('ui.investor.fundingInvestments')} ({counts.funding})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('COMPLETED')}
              style={[
                styles.tabPill,
                activeTab === 'COMPLETED'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'COMPLETED' ? modernBankingColors.white : theme.mutedForeground },
                ]}
              >
                {t('ui.investor.settledInvestments')} ({counts.completed})
              </AppText>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <View style={styles.listSection}>
          <View style={styles.sectionHeaderRow}>
            <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
              {t('ui.investor.contractList')}
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13 }}>
              {t('ui.investor.contractCount', { count: filteredInvestments.length })}
            </AppText>
          </View>

          {resource.loading ? (
            <View style={styles.loadingBox}>
              <IosSpokesSpinner color={theme.primary} size={36} />
              <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 14 }}>
                {t('ui.investor.loadingPortfolio')}
              </AppText>
            </View>
          ) : resource.error ? (
            <View style={[styles.errorBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <AppText style={{ color: modernBankingColors.error, fontWeight: '600', fontSize: 14 }}>
                {t('ui.investor.portfolioLoadError')}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 13, marginVertical: 4 }}>
                {apiErrorMessage(resource.error)}
              </AppText>
              <TouchableOpacity
                onPress={resource.reload}
                style={[styles.retryBtn, { backgroundColor: theme.primary }]}
              >
                <RefreshCw color={modernBankingColors.white} size={12} />
                <AppText style={{ color: modernBankingColors.white, fontSize: 13, fontWeight: '700' }}>
                  {t('ui.investor.retry')}
                </AppText>
              </TouchableOpacity>
            </View>
          ) : filteredInvestments.length > 0 ? (
            filteredInvestments.map((item) => {
              const statusCfg = getStatusDisplay(item.status, t);
              const StatusIcon = statusCfg.icon;

              const contractNo = item.referenceCode || `IV-${item.id.slice(-6).toUpperCase()}`;
              const loanNo = item.loan?.referenceCode || (item.loanId ? `#${item.loanId.slice(-4).toUpperCase()}` : '—');
              const borrowerName = item.loan?.borrowerName || '—';
              const purpose = item.loan?.purpose || '—';
              const investedAmt = Number(item.investedPrincipal ?? item.amount) || 0;
              const rate = Number(item.loan?.annualInterestRate) || 0;
              const term = item.loan?.termMonths || 0;
              const interestReceived = Number(item.interestReceived) || 0;
              const totalReceived = Number(item.totalCashReceived ?? item.totalReceived) || 0;
              const outstandingPrincipal = Number(item.outstandingPrincipal) || 0;
              const dateStr = item.acceptedAt || item.signedAt || item.createdAt
                ? formatLocaleDate(item.acceptedAt || item.signedAt || item.createdAt, locale)
                : t('ui.investor.newlyCreated');

              return (
                <View
                  key={item.id}
                  style={[
                    styles.contractCard,
                    {
                      borderBottomColor: isDark ? '#374151' : modernBankingColors.border,
                    },
                  ]}
                >
                  <View style={styles.contractHeader}>
                    <View style={styles.contractCodeRow}>
                      <View style={[styles.docIconWrap, { backgroundColor: `${theme.primary}15` }]}>
                        <FileText color={theme.primary} size={14} />
                      </View>
                      <View>
                        <AppText style={[styles.contractCodeText, { color: theme.foreground }]}>
                          {t('ui.investor.contractTitle', { code: contractNo })}
                        </AppText>
                        <AppText color="mutedForeground" style={styles.loanCodeText}>
                          {t('ui.investor.loanLabel')} {loanNo}
                        </AppText>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: statusCfg.bg,
                          borderColor: statusCfg.border,
                        },
                      ]}
                    >
                      <StatusIcon color={statusCfg.color} size={11} />
                      <AppText style={[styles.statusText, { color: statusCfg.color }]}>
                        {statusCfg.label}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.loanInfoBox}>
                    <AppText numberOfLines={2} style={[styles.purposeText, { color: theme.foreground }]}>
                      {purpose}
                    </AppText>

                    <View style={styles.borrowerBadgeRow}>
                      <View style={styles.borrowerTag}>
                        <UserRound color={theme.mutedForeground} size={12} />
                        <AppText color="mutedForeground" numberOfLines={1} style={styles.borrowerName}>
                          {t('ui.investor.borrowerLabel')} <AppText style={[styles.borrowerNameBold, { color: theme.foreground }]}>{borrowerName}</AppText>
                        </AppText>
                      </View>

                      <View style={styles.verifiedTag}>
                        <ShieldCheck color={modernBankingColors.success} size={12} />
                        <AppText style={styles.verifiedTagText}>{t('ui.investor.ekycValidShort')}</AppText>
                      </View>
                    </View>
                  </View>

                  <View style={[styles.financialGrid, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        {t('ui.investor.investedCapital')}
                      </AppText>
                      <AppText style={[styles.gridValue, { color: theme.primary }]}>
                        {formatVnd(investedAmt, locale)}
                      </AppText>
                    </View>

                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        {t('ui.investor.interestRateUpper')}
                      </AppText>
                      <AppText style={[styles.gridValue, { color: modernBankingColors.warning }]}>
                        {rate.toFixed(1)}%/năm
                      </AppText>
                    </View>

                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        {t('ui.investor.termUpper')}
                      </AppText>
                      <AppText style={[styles.gridValue, { color: theme.foreground }]}>
                        {term} tháng
                      </AppText>
                    </View>

                    <View style={[styles.gridCol, { alignItems: 'flex-end' }]}> 
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        {t('ui.investor.interestReceivedUpper')}
                      </AppText>
                      <AppText style={[styles.gridValue, { color: modernBankingColors.success }]}>
                        +{formatVnd(interestReceived, locale)}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.signatureRow}>
                    <AppText color="mutedForeground" style={styles.signDateText}>
                      {t('ui.investor.principalOutstanding', { amount: formatVnd(outstandingPrincipal, locale) })}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.signDateText}>
                      {t('ui.investor.receivedTotal', { amount: formatVnd(totalReceived, locale) })}
                    </AppText>
                  </View>

                  <View style={styles.signatureRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Calendar color={theme.mutedForeground} size={11} />
                      <AppText color="mutedForeground" style={styles.signDateText}>
                        {t('ui.investor.acceptedDate', { date: dateStr })}
                      </AppText>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <ShieldCheck color={modernBankingColors.success} size={11} />
                      <AppText style={styles.legalNoticeText}>
                        {t('ui.investor.acceptanceEvidence')}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.contractActionsRow}>
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setSelectedContract(item)}
                      style={[
                        styles.contractBtnSecondary,
                        {
                          backgroundColor: `${theme.primary}10`,
                          borderColor: `${theme.primary}35`,
                        },
                      ]}
                    >
                      <FileText color={theme.primary} size={13} />
                      <AppText style={[styles.contractBtnSecText, { color: theme.primary }]}>
                        {t('ui.investor.viewContract')}
                      </AppText>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => router.push(`/investments/${item.id}` as Href)}
                      style={[
                        styles.contractBtnPrimary,
                        {
                          backgroundColor: theme.primary,
                        },
                      ]}
                    >
                      <AppText style={styles.contractBtnPriText}>
                        {t('ui.investor.detail')}
                      </AppText>
                      <ChevronRight color={modernBankingColors.white} size={13} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyStateCard}>
              <View style={[styles.emptyIconCircle, { backgroundColor: `${theme.primary}15` }]}>
                <BriefcaseBusiness color={theme.primary} size={30} />
              </View>

              <AppText style={[styles.emptyStateTitle, { color: theme.foreground }]}>
                {searchQuery ? t('ui.investor.noContractFound') : t('ui.investor.noInvestmentContracts')}
              </AppText>

              <AppText color="mutedForeground" style={styles.emptyStateDesc}>
                {searchQuery
                  ? t('ui.investor.noContractSearchMessage', { query: searchQuery })
                  : t('ui.investor.noInvestmentContractsMessage')}
              </AppText>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/marketplace' as Href)}
                style={[styles.exploreMarketplaceBtn, { backgroundColor: theme.primary }]}
              >
                <Zap color={modernBankingColors.white} fill={modernBankingColors.white} size={13} />
                <AppText style={styles.exploreBtnText}>
                  {t('ui.investor.discoverInvestmentsNow')}
                </AppText>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedContract(null)}
        transparent
        visible={!!selectedContract}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={[styles.docIconWrap, { backgroundColor: `${theme.primary}15` }]}>
                  <FileText color={theme.primary} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
                    {t('ui.investor.p2pInvestmentContract')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('ui.investor.codeLabel', { code: selectedContract?.referenceCode || selectedContract?.id || '' })}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                hitSlop={8}
                onPress={() => setSelectedContract(null)}
                style={[styles.closeModalBtn, { backgroundColor: theme.input }]}
              >
                <X color={theme.foreground} size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {selectedContract && (
                <View style={{ gap: 8, paddingVertical: 12 }}>
                  <View style={[styles.legalBanner, { backgroundColor: modernBankingColors.successBackground, borderColor: modernBankingColors.border }]}>
                    <ShieldCheck color={modernBankingColors.success} size={16} />
                    <View style={{ flex: 1 }}>
                      <AppText style={{ color: modernBankingColors.success, fontWeight: '700', fontSize: 14 }}>
                        {t('ui.investor.legalP2pContract')}
                      </AppText>
                      <AppText style={{ color: modernBankingColors.success, fontSize: 13, marginTop: 1 }}>
                        {t('ui.investor.legalP2pDescription')}
                      </AppText>
                    </View>
                  </View>

                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      {t('ui.investor.contractPartiesSection')}
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.investorLender')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>{t('ui.investor.verifiedInvestorEkyc')}</AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.borrowerRaising')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>{selectedContract.loan?.borrowerName || t('ui.investor.borrowerCustomer')}</AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.p2pPlatform')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>{t('ui.investor.platformName')}</AppText>
                    </View>
                  </View>

                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      {t('ui.investor.investmentInfoSection')}
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.contributionAmount')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.primary, fontWeight: '800' }]}>
                        {formatVnd(Number(selectedContract.investedPrincipal ?? selectedContract.amount) || 0, locale)}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.appliedInterestRate')}</AppText>
                      <AppText style={[styles.detailValue, { color: modernBankingColors.warning, fontWeight: '700' }]}>
                        {Number(selectedContract.loan?.annualInterestRate || 0).toFixed(1)}%/năm
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.contractDuration')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.loan?.termMonths || 0} tháng
                    </AppText>
                  </View>
                  <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.interestReceivedModal')}</AppText>
                      <AppText style={[styles.detailValue, { color: modernBankingColors.success, fontWeight: '700' }]}>
                        +{formatVnd(Number(selectedContract.interestReceived) || 0, locale)}
                      </AppText>
                  </View>
                  <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.totalReceivedModal')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.primary, fontWeight: '700' }]}> 
                        {formatVnd(Number(selectedContract.totalCashReceived ?? selectedContract.totalReceived) || 0, locale)}
                      </AppText>
                  </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.repaymentMethodModal')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>{t('ui.investor.monthlyPrincipalAndInterest')}</AppText>
                    </View>
                  </View>

                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      {t('ui.investor.signingSection')}
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.acceptanceMethod')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.signatureMethod === 'SMART_OTP'
                          ? t('ui.investor.acceptanceEvidence')
                          : selectedContract.signatureMethod === 'SMART_CA'
                            ? t('ui.investor.signatureSmartCa')
                            : t('ui.investor.signatureElectronic')}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.acceptanceTime')}</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.acceptedAt || selectedContract.signedAt
                          ? formatLocaleDateTime(selectedContract.acceptedAt || selectedContract.signedAt, locale)
                          : t('ui.investor.confirmedAt')}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>{t('ui.investor.contractEffectiveStatus')}</AppText>
                      <AppText style={[styles.detailValue, { color: modernBankingColors.success, fontWeight: '700' }]}>
                        {t('ui.investor.contractEffectiveUpper')}
                      </AppText>
                    </View>
                  </View>
                </View>
              )}
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSelectedContract(null)}
                style={[styles.closeBottomBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={{ color: modernBankingColors.white, fontWeight: '700', fontSize: 14 }}>
                  {t('ui.investor.understoodAndClose')}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 36,
  },

  overviewCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  overviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardIconWrapper: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  eyeBtn: {
    padding: 4,
  },
  amountWrap: {
    marginTop: 4,
    marginBottom: 6,
  },
  mainAmount: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  subStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  subStatLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  subStatValue: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 1,
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
  },
  quickBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },

  filterSection: {
    paddingHorizontal: 12,
    marginBottom: 8,
    gap: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  tabsScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },

  listSection: {
    gap: 0,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },

  contractCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    width: '100%',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  contractHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contractCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  docIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contractCodeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  loanCodeText: {
    fontSize: 13,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '700',
  },

  loanInfoBox: {
    gap: 5,
  },
  purposeText: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
  },
  borrowerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  borrowerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    marginRight: 4,
  },
  borrowerName: {
    fontSize: 13,
    flex: 1,
  },
  borrowerNameBold: {
    fontSize: 13,
    fontWeight: '600',
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: modernBankingColors.successBackground,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  verifiedTagText: {
    color: modernBankingColors.success,
    fontSize: 13,
    fontWeight: '600',
  },

  financialGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  gridCol: {
    gap: 2,
  },
  gridLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  gridValue: {
    fontSize: 13,
    fontWeight: '700',
  },

  signatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  signDateText: {
    fontSize: 13,
  },
  legalNoticeText: {
    color: modernBankingColors.success,
    fontSize: 13,
    fontWeight: '500',
  },

  contractActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  contractBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
  },
  contractBtnSecText: {
    fontSize: 13,
    fontWeight: '700',
  },
  contractBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  contractBtnPriText: {
    color: modernBankingColors.white,
    fontSize: 13,
    fontWeight: '700',
  },

  emptyStateCard: {
    padding: 32,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyStateTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyStateDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 10,
  },
  exploreMarketplaceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  exploreBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },

  loadingBox: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    marginTop: 6,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  closeModalBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    paddingHorizontal: 12,
  },
  legalBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  modalSection: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  modalSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailLabel: {
    fontSize: 13,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalFooter: {
    paddingHorizontal: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  closeBottomBtn: {
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
