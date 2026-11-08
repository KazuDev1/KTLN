import { modernBankingColors } from '@/theme/tokens';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import {
  Check,
  ChevronRight,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  UserRound,
  X,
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
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiLoan,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';
import type { Locale } from '@/i18n/types';

const PAGE_SIZE = 5;

function calcMonthlyEstimate(amount: number, termMonths: number, annualRate: number, locale: Locale): string {
  if (amount <= 0 || termMonths <= 0 || annualRate < 0) return '—';
  const principalMonthly = amount / termMonths;
  const interestMonthly = amount * (annualRate / 100 / 12);
  const total = Math.round(principalMonthly + interestMonthly);
  return `~${formatVnd(total, locale)}`;
}

type SortOption = 'NEWEST' | 'RATE_DESC' | 'AMOUNT_ASC' | 'RISK_LOW';

export function InvestmentMarketplaceScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();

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

  const sortOptionsList = useMemo(() => [
    {
      key: 'NEWEST' as SortOption,
      label: t('ui.investor.sortNewest'),
      desc: 'Khoản vay vừa được gửi duyệt và gọi vốn gần đây nhất',
    },
    {
      key: 'RATE_DESC' as SortOption,
      label: t('ui.investor.sortRate'),
      desc: 'Ưu tiên các cơ hội có lãi suất sinh lời cao nhất',
    },
    {
      key: 'AMOUNT_ASC' as SortOption,
      label: t('ui.investor.sortAmount'),
      desc: 'Xếp từ khoản vay nhỏ đến lớn, dễ dàng phân bổ vốn',
    },
    {
      key: 'RISK_LOW' as SortOption,
      label: t('ui.investor.sortRiskAi'),
      desc: 'Hồ sơ có điểm tín nhiệm AI cao và xác suất vỡ nợ thấp nhất',
    },
  ], [t]);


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
    const annualRate = Number(loan.annualInterestRate) || 0;
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const loanCode = `#${(loan.referenceCode || loan.id).slice(-4).toUpperCase()}`;
    const rawPurpose = loan.purpose?.trim() || '';
    const isRedundantPurpose =
      !rawPurpose ||
      (loan.borrowerName &&
        (rawPurpose.toLowerCase().includes(`khoản vay vốn - ${loan.borrowerName.toLowerCase()}`) ||
         rawPurpose.toLowerCase().includes(`khoản vay - ${loan.borrowerName.toLowerCase()}`)));
    const purpose = isRedundantPurpose ? '' : rawPurpose;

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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Đầu tư vào khoản vay ${loan.id}`}
        onPress={() => handleInvestPress(loan)}
        style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}
      >
        {/* Header hàng */}
        <View style={[styles.cardTopRow, !purpose && { alignItems: 'center' }]}>
          <View style={{ flex: 1, marginRight: 10 }}>
            {purpose ? (
              <AppText numberOfLines={2} style={[styles.purposeTitle, { color: theme.foreground }]}>
                {purpose}
              </AppText>
            ) : null}
            <View style={[styles.metaSubRow, !purpose && { marginTop: 0 }]}>
              <View style={styles.codeTag}>
                <Tag color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={10} />
                <AppText style={[styles.codeText, { color: theme.mutedForeground }]}>{loanCode}</AppText>
              </View>
              {loan.borrowerName ? (
                <>
                  <AppText style={{ color: theme.mutedForeground, fontSize: 13 }}>·</AppText>
                  <View style={styles.borrowerRow}>
                    <UserRound color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={10} />
                    <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                      {t('ui.investor.borrower')}<AppText style={{ fontSize: 13, fontWeight: '600', color: theme.foreground }}>{loan.borrowerName}</AppText>
                    </AppText>
                  </View>
                </>
              ) : null}
            </View>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground, borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : modernBankingColors.border }]}>
            <AppText style={[styles.statusBadgeText, { color: isDark ? '#FBBF24' : modernBankingColors.warning }]}>
              Đang gọi vốn
            </AppText>
          </View>
        </View>

        {/* Khung 3 thông số chính */}
        <View
          style={[
            styles.statsBox,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border,
            },
          ]}
        >
          <View style={[styles.statCol, { flex: 1.25, alignItems: 'flex-start' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>SỐ TIỀN VAY</AppText>
            <AppText numberOfLines={1} style={[styles.statValueAmount, { color: theme.foreground }]}>
              {formatVnd(amount, locale)}
            </AppText>
          </View>

          <View style={[styles.statCol, { flex: 1, alignItems: 'center' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.primary }]}>
              {annualRate.toFixed(1)}%/năm
            </AppText>
          </View>

          <View style={[styles.statCol, { flex: 1, alignItems: 'flex-end' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
            <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} {t('ui.common.months')}
            </AppText>
          </View>
        </View>

        {/* Dòng ước tính thu hồi gốc + lãi */}
        <View style={styles.estimateSubRow}>
          <AppText style={[styles.estimateSubText, { color: theme.mutedForeground }]}>
            Ước tính thu hồi: <AppText style={{ fontSize: 13, fontWeight: '600', color: theme.foreground }}>{calcMonthlyEstimate(amount, termMonths, annualRate, locale)}/tháng</AppText> (gốc + lãi)
          </AppText>
        </View>

        {/* Khung điểm AI */}
        <View
          style={[
            styles.aiScoreBox,
            {
              backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}0a`,
              borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : `${theme.primary}25`,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <AppText style={[styles.aiPdText, { color: theme.foreground }]}>
              {t('ui.loan.aiScore')}: <AppText style={{ fontSize: 13, fontWeight: '700', color: theme.primary }}>
                {score !== null ? t('ui.investor.scorePoints', { score }) : t('ui.investor.noScore')}
              </AppText>
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              {t('ui.loan.defaultProbability')}: {defaultProbability !== null ? `${(defaultProbability * 100).toFixed(1)}%` : t('ui.investor.noScore')} · {riskLabel}
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={13} strokeWidth={2.4} />
          </View>
        </View>

        {/* Thanh tiến độ gọi vốn */}
        <View style={styles.progressSection}>
          <View style={styles.progressTextRow}>
            <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>{t('ui.investor.fundingProgress')}</AppText>
            <AppText style={[styles.progressPercent, { color: theme.foreground }]}>{progressPercent}%</AppText>
          </View>
          <View style={[styles.progressBarTrack, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(4, progressPercent)}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
          <AppText style={{ fontSize: 13, color: theme.mutedForeground, marginTop: 3, textAlign: 'right' }}>
            {t('ui.loan.fundedOf', { funded: formatVnd(funded, locale), amount: formatVnd(amount, locale) })}
          </AppText>
        </View>

        {/* Chân mục: Mã xác thực + Nút Đầu tư */}
        <View style={[styles.cardFooter, { borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : `${theme.border}70` }]}>
          <AppText numberOfLines={1} style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            {loan.createdAt ? `Đăng ngày ${new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US').format(new Date(loan.createdAt))}` : `${t('ui.investor.loanCode', { code: loanCode })} · ${t('ui.investor.verified')}`}
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleInvestPress(loan)}
            style={[
              styles.investBtnPill,
              {
                backgroundColor: theme.primary,
              },
            ]}
          >
            <Zap color={modernBankingColors.white} fill={modernBankingColors.white} size={11} />
            <AppText numberOfLines={1} style={styles.investBtnPillText}>
              {t('ui.investor.invest')}
            </AppText>
            <ChevronRight color={modernBankingColors.white} size={12} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onRightPress={() => setSortModalVisible(true)}
        rightIcon={SlidersHorizontal}
        subtitle={t('ui.investor.marketplaceSubtitle')}
        title={t('ui.investor.marketplaceTitle')}
      />


      {resource.loading && !resource.data ? (
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={32} />
          <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 14 }}>
            {t('ui.investor.loadingOpportunities')}
          </AppText>
        </View>
      ) : displayLoans.length === 0 ? (
        <View style={styles.centerContainer}>
          <TrendingUp color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 10 }}>{t('ui.investor.noOpportunities')}</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 3, textAlign: 'center', paddingHorizontal: 32, fontSize: 13 }}>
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

      {/* Modal Sắp xếp dạng Bottom Sheet sang trọng với BlurView & useSafeAreaInsets */}
      <Modal
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={() => setSortModalVisible(false)}
        statusBarTranslucent
        transparent
        visible={sortModalVisible}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            accessibilityLabel="Đóng"
            onPress={() => setSortModalVisible(false)}
            style={StyleSheet.absoluteFill}
          >
            <BlurView
              blurMethod="none"
              intensity={35}
              style={StyleSheet.absoluteFill}
              tint="dark"
            />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0, 0, 0, 0.6)' }]} />
          </Pressable>

          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : modernBankingColors.disabled }]} />
            </View>

            <View style={styles.modalHeaderRow}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
                  Sắp xếp cơ hội đầu tư
                </AppText>
                <AppText style={[styles.modalSubtitle, { color: theme.mutedForeground }]}>
                  Lựa chọn tiêu chí hiển thị phù hợp với chiến lược của bạn
                </AppText>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSortModalVisible(false)}
                style={[styles.closeButton, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : modernBankingColors.surfaceSecondary }]}
              >
                <X color={theme.foreground} size={15} />
              </TouchableOpacity>
            </View>

            <View style={styles.optionsList}>
              {sortOptionsList.map((opt) => {
                const isSelected = sortOption === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => {
                      setSortOption(opt.key);
                      setCurrentPage(1);
                      setSortModalVisible(false);
                    }}
                    style={[
                      styles.sortOptionItem,
                      {
                        backgroundColor: isSelected
                          ? (isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`)
                          : 'transparent',
                        borderColor: isSelected
                          ? (isDark ? 'rgba(245, 158, 11, 0.35)' : `${theme.primary}40`)
                          : (isDark ? 'rgba(255, 255, 255, 0.06)' : modernBankingColors.borderSubtle),
                      },
                    ]}
                  >
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <AppText
                        style={[
                          styles.sortOptionLabel,
                          {
                            color: isSelected ? theme.primary : theme.foreground,
                            fontWeight: isSelected ? '700' : '600',
                          },
                        ]}
                      >
                        {opt.label}
                      </AppText>
                      <AppText style={[styles.sortOptionDesc, { color: theme.mutedForeground }]}>
                        {opt.desc}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.radioCircle,
                        {
                          borderColor: isSelected ? theme.primary : (isDark ? modernBankingColors.border : modernBankingColors.border),
                          backgroundColor: isSelected ? theme.primary : 'transparent',
                        },
                      ]}
                    >
                      {isSelected ? <Check color={modernBankingColors.white} size={12} strokeWidth={3} /> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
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
  listContent: {
    gap: 0,
    paddingBottom: 10,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  centerContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 28,
  },

  /* Edge-to-Edge card style */
  card: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    width: '100%',
  },
  cardTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  purposeTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  metaSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 3,
  },
  codeTag: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  codeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  borrowerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
  borrowerNameText: {
    fontSize: 13,
  },
  statusBadge: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  statusBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },

  /* 4 Stats Grid */
  statsBox: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statCol: {
    flex: 1,
  },
  microLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  statValueAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  estimateSubRow: {
    marginTop: 4,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  estimateSubText: {
    fontSize: 13,
    lineHeight: 19,
  },
  rateSub: {
    fontSize: 13,
    fontWeight: '500',
  },

  /* AI Score Box */
  aiScoreBox: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  aiPdText: {
    fontSize: 13,
    fontWeight: '600',
  },
  aiGradeText: {
    fontSize: 13,
    marginTop: 1,
  },
  shieldBadge: {
    alignItems: 'center',
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },

  /* Progress Bar */
  progressSection: {
    marginTop: 8,
  },
  progressTextRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarTrack: {
    borderRadius: 2,
    height: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    borderRadius: 2,
    height: '100%',
  },

  /* Card Footer */
  cardFooter: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 9,
    paddingTop: 8,
  },
  verifiedCodeText: {
    fontSize: 13,
  },
  investBtnPill: {
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 5.5,
  },
  investBtnPillText: {
    color: modernBankingColors.white,
    fontSize: 13,
    fontWeight: '700',
  },

  /* Bottom Sheet Modal */
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  sheetHandle: {
    borderRadius: 2,
    height: 4,
    width: 38,
  },
  modalHeaderRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingBottom: 10,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  optionsList: {
    gap: 8,
    paddingTop: 4,
  },
  sortOptionItem: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sortOptionLabel: {
    fontSize: 14,
  },
  sortOptionDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },
  radioCircle: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
});
