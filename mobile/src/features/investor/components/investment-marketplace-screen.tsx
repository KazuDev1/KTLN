import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import {
  ArrowUpDown,
  ChevronDown,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiLoan,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { useI18n } from '@/i18n/i18n-provider';

const PAGE_SIZE = 5;

function formatFullAmount(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

function calcMonthlyEstimate(amount: number, termMonths: number, annualRate: number): string {
  if (amount <= 0 || termMonths <= 0 || annualRate < 0) return '—';
  const principalMonthly = amount / termMonths;
  const interestMonthly = amount * (annualRate / 100 / 12);
  const total = Math.round(principalMonthly + interestMonthly);
  return `~${total.toLocaleString('vi-VN')} đ`;
}

type SortOption = 'NEWEST' | 'RATE_DESC' | 'AMOUNT_ASC' | 'RISK_LOW';

export function InvestmentMarketplaceScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const [sortOption, setSortOption] = useState<SortOption>('NEWEST');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const sortParams = useMemo(() => {
    switch (sortOption) {
      case 'RATE_DESC':
        return { sortBy: 'annualInterestRate', sortOrder: 'desc' as const };
      case 'AMOUNT_ASC':
        return { sortBy: 'amount', sortOrder: 'asc' as const };
      case 'RISK_LOW':
        return { sortBy: 'aiProbabilityOfDefault', sortOrder: 'asc' as const };
      case 'NEWEST':
      default:
        return { sortBy: 'createdAt', sortOrder: 'desc' as const };
    }
  }, [sortOption]);
  const resource = useFinanceResource(
    useCallback(
      () => financeApi.marketplacePage({ page: currentPage, limit: PAGE_SIZE, ...sortParams }),
      [currentPage, sortParams],
    ),
  );

  const displayLoans = resource.data?.items ?? [];

  const totalPages = resource.data?.pagination.totalPages ?? 1;

  useEffect(() => {
    if (currentPage > totalPages) {
      const timeout = setTimeout(() => setCurrentPage(totalPages), 0);
      return () => clearTimeout(timeout);
    }
  }, [currentPage, totalPages]);

  const paginatedLoans = displayLoans;

  const getSortLabel = () => {
    switch (sortOption) {
      case 'RATE_DESC':
        return t('ui.investor.sortRate');
      case 'AMOUNT_ASC':
        return t('ui.investor.sortAmount');
      case 'RISK_LOW':
        return t('ui.investor.sortRisk');
      case 'NEWEST':
      default:
        return t('ui.investor.sortNewest');
    }
  };

  const handleInvestPress = (loan: ApiLoan) => {
    router.push({
      pathname: '/(app)/investments/invest',
      params: { loanId: loan.id },
    });
  };

  const renderLoanCard = ({ item: loan }: { item: ApiLoan }) => {
    const amount = Number(loan.amount) || 0;
    const funded = Number(loan.fundedAmount) || 0;
    const termMonths = loan.termMonths ?? 0;
    const annualRate = Number(loan.annualInterestRate);
    const monthlyRate = (annualRate / 12).toFixed(2);
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;

    const { score, defaultProbability, riskLevel, status, tone } = getAiScoringDetails(loan);
    const riskLabel = riskLevel === 'LOW'
      ? t('ui.investor.riskLow')
      : riskLevel === 'MEDIUM'
        ? t('ui.investor.riskMedium')
        : riskLevel === 'HIGH'
          ? t('ui.investor.riskHigh')
          : status === 'RUNNING' || status === 'PROCESSING'
            ? t('ui.investor.riskEvaluating')
            : status === 'RETRY_REQUIRED' || status === 'FAILED'
              ? t('ui.investor.riskUnavailable')
              : t('ui.investor.noScore');

    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1, marginRight: 6 }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.purpose')}</AppText>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.purpose || '—'}
            </AppText>
            {loan.borrowerName ? (
              <View style={styles.borrowerRow}>
                <UserRound color={theme.mutedForeground} size={10} />
                <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                  {t('ui.investor.borrower')}<AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{loan.borrowerName}</AppText>
                </AppText>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.loan')}</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {formatFullAmount(amount)}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
            <AppText style={[styles.statValue, { color: theme.primary }]}>
              {monthlyRate}%<AppText style={[styles.rateSub, { color: theme.mutedForeground }]}>{t('ui.common.perMonth')}</AppText>
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} {t('ui.common.months')}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.common.monthly')}</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {calcMonthlyEstimate(amount, termMonths, annualRate)}
            </AppText>
          </View>
        </View>

        <View style={[styles.aiScoreBox, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}18` }]}>
          <View style={{ flex: 1 }}>
            <AppText style={[styles.aiPdText, { color: theme.foreground }]}>
              {t('ui.loan.aiScore')}: <AppText style={{ fontWeight: '700', color: theme.primary }}>
                {score !== null ? t('ui.investor.scorePoints', { score }) : t('ui.investor.noScore')}
              </AppText>
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              {t('ui.loan.defaultProbability')}: {defaultProbability !== null ? `${(defaultProbability * 100).toFixed(1)}%` : t('ui.investor.noScore')} · {riskLabel}
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={10} />
          </View>
        </View>

        <View style={styles.progressSection}>
          <View style={styles.progressTextRow}>
            <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>{t('ui.investor.fundingProgress')}</AppText>
            <AppText style={[styles.progressPercent, { color: theme.foreground }]}>{progressPercent}%</AppText>
          </View>
          <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(4, progressPercent)}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
        </View>

        <View style={[styles.cardFooter, { borderTopColor: `${theme.border}60` }]}>
          <AppText numberOfLines={1} style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            {t('ui.investor.loanCode', { code: loanCode })} · {t('ui.investor.verified')}
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleInvestPress(loan)}
            style={[styles.investButton, { backgroundColor: theme.primary }]}
          >
            <Zap color="#FFFFFF" fill="#FFFFFF" size={11} />
            <AppText numberOfLines={1} style={styles.investButtonText}>
              {t('ui.investor.invest')}
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        subtitle={t('ui.investor.marketplaceSubtitle')}
        title={t('ui.investor.marketplaceTitle')}
        rightIcon={SlidersHorizontal}
        onRightPress={() => setSortModalVisible(true)}
      />

      <View style={[styles.filterBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View style={styles.countBadge}>
          <View style={[styles.countDot, { backgroundColor: theme.primary }]} />
          <AppText style={[styles.loanCountText, { color: theme.foreground }]}>
            {t('ui.investor.loanCount', { count: resource.data?.pagination.totalItems ?? displayLoans.length })}{totalPages > 1 ? t('ui.investor.pageCount', { current: currentPage, total: totalPages }) : ''}
          </AppText>
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setSortModalVisible(true)}
          style={[styles.sortSelector, { backgroundColor: theme.input, borderColor: theme.border }]}
        >
          <ArrowUpDown color={theme.primary} size={10} />
          <AppText style={[styles.sortText, { color: theme.foreground }]}>{getSortLabel()}</AppText>
          <ChevronDown color={theme.mutedForeground} size={10} />
        </TouchableOpacity>
      </View>

      {resource.loading && !resource.data ? (
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={32} />
          <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 12 }}>
            {t('ui.investor.loadingOpportunities')}
          </AppText>
        </View>
      ) : displayLoans.length === 0 ? (
        <View style={styles.centerContainer}>
          <TrendingUp color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 10 }}>{t('ui.investor.noOpportunities')}</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 3, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
            {t('ui.investor.noOpportunitiesMessage')}
          </AppText>
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          contentContainerStyle={styles.listContent}
          data={paginatedLoans}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<SmoothRefreshHeader refreshing={resource.loading} />}
          ListFooterComponent={
            <AppPagination
              currentPage={currentPage}
              itemName={t('ui.investor.exploreInvestments')}
              onPageChange={setCurrentPage}
              pageSize={PAGE_SIZE}
              totalItems={resource.data?.pagination.totalItems ?? displayLoans.length}
              totalPages={totalPages}
            />
          }
          refreshControl={
            <RefreshControl
              colors={['transparent']}
              onRefresh={resource.reload}
              progressBackgroundColor="transparent"
              progressViewOffset={-1000}
              refreshing={resource.loading}
              tintColor="transparent"
            />
          }
          renderItem={renderLoanCard}
        />
      )}

      <Modal
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
        transparent
        visible={sortModalVisible}
      >
        <Pressable onPress={() => setSortModalVisible(false)} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <AppText style={{ fontSize: 14, fontWeight: '700', marginBottom: 8 }}>{t('ui.loan.sortLoans')}</AppText>

            {[
              { key: 'NEWEST' as SortOption, label: t('ui.investor.sortNewest') },
              { key: 'RATE_DESC' as SortOption, label: t('ui.investor.sortRate') },
              { key: 'AMOUNT_ASC' as SortOption, label: t('ui.investor.sortAmount') },
              { key: 'RISK_LOW' as SortOption, label: t('ui.investor.sortRiskAi') },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  setSortOption(opt.key);
                  setCurrentPage(1);
                  setSortModalVisible(false);
                }}
                style={[
                  styles.sortOptionRow,
                  sortOption === opt.key && { backgroundColor: `${theme.primary}12`, borderRadius: 6 },
                ]}
              >
                <AppText
                  style={{
                    color: sortOption === opt.key ? theme.primary : theme.foreground,
                    fontWeight: sortOption === opt.key ? '700' : '500',
                    fontSize: 12,
                  }}
                >
                  {opt.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  countDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  loanCountText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sortSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  sortText: {
    fontSize: 10,
    fontWeight: '600',
  },
  listContent: {
    padding: 8,
    gap: 6,
    paddingBottom: 16,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },

  card: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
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
    letterSpacing: -0.1,
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1.5,
  },
  borrowerNameText: {
    fontSize: 10,
    fontWeight: '500',
  },
  rateSub: {
    fontSize: 9,
    fontWeight: '500',
  },

  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  aiScoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
  },
  aiPdText: {
    fontSize: 10,
    fontWeight: '600',
  },
  aiGradeText: {
    fontSize: 9,
    marginTop: 0,
  },
  shieldBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },

  progressSection: {
    marginTop: 6,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  progressLabel: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 9.5,
    fontWeight: '700',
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

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  verifiedCodeText: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  investButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 120,
    paddingHorizontal: 18,
    paddingVertical: 6.5,
    borderRadius: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 10,
    padding: 12,
    elevation: 6,
  },
  sortOptionRow: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
});
