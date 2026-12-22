import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useState, useMemo, useCallback, useEffect } from 'react';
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

CircleCheck,
TriangleAlert,
OctagonAlert,
CircleHelp,
SlidersHorizontal,

TrendingUp,

X,

} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { useResponsive } from '@/hooks/use-responsive';
import { getGridItemWidth } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/components/navigation/app-header';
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
  const { contentMaxWidth, horizontalPadding, listColumns, sheetMaxWidth, width: viewportWidth } = useResponsive();
  const { locale, t } = useI18n();
  const listWidth = Math.min(viewportWidth, contentMaxWidth) - horizontalPadding * 2;
  const tabletCardWidth = listColumns > 1 ? getGridItemWidth(listWidth, listColumns, 10) : undefined;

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

    const { score, defaultProbability, riskLevel, status } = getAiScoringDetails(loan);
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

    const RiskIcon = riskLevel === 'LOW' ? CircleCheck
      : riskLevel === 'MEDIUM' ? TriangleAlert
      : riskLevel === 'HIGH' ? OctagonAlert : CircleHelp;
    const riskColor = riskLevel === 'LOW' ? (isDark ? '#4ADE80' : '#15803D')
      : riskLevel === 'MEDIUM' ? (isDark ? '#FBBF24' : '#A16207')
      : riskLevel === 'HIGH' ? (isDark ? '#FB7185' : '#BE123C')
      : theme.mutedForeground;

    const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Đầu tư vào khoản vay ${loan.id}`}
        onPress={() => handleInvestPress(loan)}
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
          tabletCardWidth ? { width: tabletCardWidth } : null,
        ]}
      >
        {/* Header: Tên người vay + Mã/Mục đích + Pill mức rủi ro */}
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.borrowerName || loanCode}
            </AppText>
            <AppText numberOfLines={1} style={[styles.cardSubtitle, { color: theme.mutedForeground }]}>
              {loanCode}{purpose ? ` · ${purpose}` : ''}
            </AppText>
          </View>

          <View style={[styles.riskPill, { backgroundColor: `${riskColor}14`, borderColor: `${riskColor}35` }]}>
            <RiskIcon color={riskColor} size={12} strokeWidth={2.4} />
            <AppText style={[styles.riskPillText, { color: riskColor }]}>
              {riskLabel}
            </AppText>
          </View>
        </View>

        {/* Khung 3 thông số chính chuẩn Chi tiết khoản vay */}
        <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
          <View style={[styles.metricCol, { flex: 1.2, alignItems: 'flex-start' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>SỐ TIỀN VAY</AppText>
            <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
              {formatVnd(amount, locale)}
            </AppText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

          <View style={[styles.metricCol, { flex: 1, alignItems: 'center' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.interestRate')}</AppText>
            <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: modernBankingColors.success }]}>
              {annualRate.toFixed(1)}%/năm
            </AppText>
          </View>

          <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

          <View style={[styles.metricCol, { flex: 0.9, alignItems: 'flex-end' }]}>
            <AppText numberOfLines={1} style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.term')}</AppText>
            <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
              {termMonths} {t('ui.common.months')}
            </AppText>
          </View>
        </View>

        {/* Dải thông tin AI gọn */}
        <View style={[styles.aiSummaryStrip, { backgroundColor: `${riskColor}10` }]}>
          <AppText style={[styles.aiSummaryText, { color: theme.foreground }]}>
            Điểm AI:{' '}
            <AppText style={{ fontWeight: '700', color: theme.primary }}>
              {score !== null ? `${score}` : '—'}
            </AppText>
          </AppText>
          <AppText style={[styles.aiSummaryText, { color: theme.foreground }]}>
            Xác suất vỡ nợ:{' '}
            <AppText style={{ fontWeight: '700', color: riskColor }}>
              {defaultProbability !== null ? `${(defaultProbability * 100).toFixed(1)}%` : '—'}
            </AppText>
          </AppText>
        </View>

        {/* Thanh tiến độ gọi vốn & ước tính thu hồi */}
        <View style={styles.progressSection}>
          <View style={styles.progressTextRow}>
            <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>
              {formatVnd(funded, locale)} / {formatVnd(amount, locale)}
            </AppText>
            <AppText style={[styles.progressPercent, { color: theme.primary }]}>
              {progressPercent}%
            </AppText>
          </View>
          <View style={[styles.progressBarTrack, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${progressPercent}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
          <AppText style={[styles.estimateText, { color: theme.mutedForeground }]}>
            Ước tính thu hồi:{' '}
            <AppText style={{ fontSize: 12.5, fontWeight: '700', color: theme.foreground }}>
              {calcMonthlyEstimate(amount, termMonths, annualRate, locale)}/tháng
            </AppText>
          </AppText>
        </View>

        {/* Nút Đầu tư ngay */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleInvestPress(loan)}
          style={[styles.investBtnPill, { backgroundColor: theme.primary }]}
        >
          <AppText numberOfLines={1} style={styles.investBtnPillText}>
            {t('ui.investor.invest')}
          </AppText>
        </TouchableOpacity>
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
        title={locale === 'en' ? 'Investment Marketplace' : 'Cơ hội đầu tư & Thị trường'}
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
          columnWrapperStyle={listColumns > 1 ? { gap: 10 } : undefined}
          contentContainerStyle={[
            styles.listContent,
            { maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding },
          ]}
          data={paginatedLoans}
          key={listColumns}
          keyExtractor={(item) => item.id}
          numColumns={listColumns}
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
              colors={[theme.primary]}
              onRefresh={resource.reload}
              progressBackgroundColor={theme.surface}
              refreshing={resource.loading}
              tintColor={theme.primary}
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
                alignSelf: 'center',
                backgroundColor: theme.surface,
                borderColor: theme.border,
                maxWidth: sheetMaxWidth,
                paddingBottom: Math.max(insets.bottom, 20),
                width: '100%',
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
    alignSelf: 'center',
    maxWidth: 520,
    paddingBottom: 0,
    paddingHorizontal: 12,
    paddingTop: 4,
    width: '100%',
  },
  centerContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 28,
  },

  /* Card chuẩn Chi tiết khoản vay */
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingBottom: 11,
    paddingHorizontal: cardLayout.inset,
    paddingTop: 11,
    width: '100%',
  },
  cardTopRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  purposeTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  cardSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  riskPill: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    flexShrink: 0,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  riskPillText: {
    fontSize: 12,
    fontWeight: '700',
  },

  /* Metrics Strip chuẩn Chi tiết khoản vay */
  metricsStrip: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  metricCol: {
    flex: 1,
    minWidth: 0,
  },
  metricDivider: {
    height: 22,
    marginHorizontal: 6,
    opacity: 0.6,
    width: 1,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 2,
  },
  metricVal: {
    fontSize: 14.5,
    fontWeight: '700',
  },

  /* AI Summary Strip */
  aiSummaryStrip: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  aiSummaryText: {
    fontSize: 13,
    fontWeight: '500',
  },

  /* Progress Bar */
  progressSection: {
    marginTop: 10,
  },
  progressTextRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  progressLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarTrack: {
    borderRadius: 3,
    height: 5,
    overflow: 'hidden',
  },
  progressBarFill: {
    borderRadius: 3,
    height: '100%',
  },
  estimateText: {
    fontSize: 12.5,
    marginTop: 6,
  },

  investBtnPill: {
    alignItems: 'center',
    borderRadius: 8,
    height: 46,
    justifyContent: 'center',
    marginTop: 10,
    width: '100%',
  },
  investBtnPillText: {
    color: modernBankingColors.white,
    fontSize: 15,
    fontWeight: '700',
  },

  /* Bottom Sheet Modal */
  modalOverlay: {
    alignItems: 'center',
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
    fontSize: 16,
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
    fontSize: 15,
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
