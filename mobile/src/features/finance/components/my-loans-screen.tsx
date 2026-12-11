import { modernBankingColors } from '@/theme/tokens';
import { useState, useMemo, useCallback, useRef } from 'react';
import {
FlatList,
Modal,
Pressable,
RefreshControl,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import {
Activity,
AlertCircle,
Check,
CheckCircle,
Clock,
Plus,
ShieldCheck,
SlidersHorizontal,
TrendingUp,
X,
} from 'lucide-react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { useResponsive } from '@/hooks/use-responsive';
import { getGridItemWidth } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n';
import { startForegroundPolling } from '@/services/foreground-polling';
import { GradientHeader } from '@/components/navigation/app-header';
import {
ApiLoan,
apiErrorMessage,
financeApi,
} from '@/features/finance/api/finance.api';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getLoanStatusGroup, LOAN_STATUS_GROUP_OPTIONS, LOAN_STATUS_GROUPS } from '@/features/finance/utils/loan-status-group';
import type { Locale, TranslationKey } from '@/i18n/types';

const PAGE_SIZE = 5;

function formatFullAmount(amount: number, locale: Locale): string {
  return formatVnd(amount, locale);
}


export function getVietnameseStatus(status: string) {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'PENDING_SIGNATURE': return 'Chờ ký hồ sơ';
    case 'SUBMITTED': return 'Đã nộp hồ sơ';
    case 'CREDIT_ASSESSMENT': return 'Đang đánh giá';
    case 'APPROVED': return 'Đã phê duyệt';
    case 'REJECTED': return 'Bị từ chối';
    case 'CANCELLED': return 'Đã hủy';
    case 'FUNDING': return 'Đang gọi vốn';
    case 'FUNDED': return 'Đã đủ vốn';
    case 'FINALIZING_AGREEMENT': return 'Hoàn thiện hợp đồng';
    case 'DISBURSING': return 'Đang giải ngân';
    case 'DISBURSEMENT_FAILED': return 'Giải ngân thất bại';
    case 'RECONCILIATION_REQUIRED': return 'Cần đối soát giải ngân';
    case 'ACTIVE': return 'Đang trả nợ';
    case 'RESCHEDULED': return 'Đã cơ cấu';
    case 'OVERDUE': return 'Quá hạn';
    case 'DELINQUENT': return 'Chậm trả';
    case 'SERIOUS_DELINQUENT': return 'Quá hạn nghiêm trọng';
    case 'CRITICAL': return 'Quá hạn mức cao';
    case 'DEFAULTED': return 'Nợ xấu theo chính sách hệ thống';
    case 'APPLICATION': return 'Hồ sơ vay';
    case 'STOPPED': return 'Đã dừng';
    case 'COMPLETED':
    case 'REPAID':
    case 'CLOSED':
    case 'SETTLED': return 'Đã tất toán';
    default: return status;
  }
}

export function getLocalizedLoanStatus(status: string, t: (key: TranslationKey) => string) {
  switch (status) {
    case 'DRAFT': return t('ui.loan.statuses.DRAFT');
    case 'PENDING_SIGNATURE': return t('ui.loan.statuses.PENDING_SIGNATURE');
    case 'SUBMITTED': return t('ui.loan.statuses.SUBMITTED');
    case 'CREDIT_ASSESSMENT': return t('ui.loan.statuses.CREDIT_ASSESSMENT');
    case 'APPROVED': return t('ui.loan.statuses.APPROVED');
    case 'REJECTED': return t('ui.loan.statuses.REJECTED');
    case 'CANCELLED': return t('ui.loan.statuses.CANCELLED');
    case 'FUNDING': return t('ui.loan.statuses.FUNDING');
    case 'FUNDED': return t('ui.loan.statuses.FUNDED');
    case 'FINALIZING_AGREEMENT': return t('ui.loan.statuses.FINALIZING_AGREEMENT');
    case 'DISBURSING': return t('ui.loan.statuses.DISBURSING');
    case 'DISBURSEMENT_FAILED': return t('ui.loan.statuses.DISBURSEMENT_FAILED');
    case 'RECONCILIATION_REQUIRED': return t('ui.loan.statuses.RECONCILIATION_REQUIRED');
    case 'ACTIVE': return t('ui.loan.statuses.ACTIVE');
    case 'RESCHEDULED': return t('ui.loan.statuses.RESCHEDULED');
    case 'OVERDUE': return t('ui.loan.statuses.OVERDUE');
    case 'DELINQUENT': return t('ui.loan.statuses.DELINQUENT');
    case 'SERIOUS_DELINQUENT': return t('ui.loan.statuses.SERIOUS_DELINQUENT');
    case 'CRITICAL': return t('ui.loan.statuses.CRITICAL');
    case 'DEFAULTED': return t('ui.loan.statuses.DEFAULTED');
    case 'APPLICATION': return t('ui.loan.statuses.APPLICATION');
    case 'STOPPED': return t('ui.loan.statuses.STOPPED');
    case 'COMPLETED': return t('ui.loan.statuses.COMPLETED');
    case 'REPAID': return t('ui.loan.statuses.REPAID');
    case 'CLOSED':
    case 'SETTLED': return t('ui.loan.statuses.SETTLED');
    default: return status;
  }
}

function getStatusBadge(status: string) {
  switch (status) {
    case 'COMPLETED':
    case 'REPAID':
    case 'CLOSED':
    case 'SETTLED':
      return {
        bg: modernBankingColors.successBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.success,
        icon: CheckCircle,
      };
    case 'ACTIVE':
    case 'RESCHEDULED':
      return {
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
        color: modernBankingColors.primary,
        icon: Activity,
      };
    case 'FUNDING':
      return {
        bg: '#F5F3FF',
        border: '#DDD6FE',
        color: '#6D28D9',
        icon: TrendingUp,
      };
    case 'FUNDED':
    case 'APPROVED':
      return {
        bg: '#EEF2FF',
        border: '#C7D2FE',
        color: '#4338CA',
        icon: CheckCircle,
      };
    case 'FINALIZING_AGREEMENT':
    case 'DISBURSING':
      return {
        bg: modernBankingColors.warningBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.warning,
        icon: Clock,
      };
    case 'DISBURSEMENT_FAILED':
    case 'RECONCILIATION_REQUIRED':
      return {
        bg: modernBankingColors.errorBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.error,
        icon: AlertCircle,
      };
    case 'OVERDUE':
    case 'DELINQUENT':
    case 'SERIOUS_DELINQUENT':
    case 'CRITICAL':
    case 'DEFAULTED':
    case 'STOPPED':
    case 'REJECTED':
    case 'CANCELLED':
      return {
        bg: modernBankingColors.errorBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.error,
        icon: AlertCircle,
      };
    case 'APPLICATION':
    case 'DRAFT':
    case 'PENDING_SIGNATURE':
    case 'SUBMITTED':
    case 'CREDIT_ASSESSMENT':
      return {
        bg: modernBankingColors.warningBackground,
        border: modernBankingColors.border,
        color: modernBankingColors.warning,
        icon: Clock,
      };
    default:
      return {
        bg: modernBankingColors.primaryLight,
        border: modernBankingColors.border,
        color: modernBankingColors.primary,
        icon: Clock,
      };
  }
}

type SortOption = 'NEWEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'RATE_DESC';


// Đã được đầu tư: có fundedAmount > 0 hoặc trạng thái đã gọi vốn / đang trả nợ / tất toán
function isLoanInvested(loan: ApiLoan): boolean {
  const funded = Number(loan.fundedAmount || 0);
  if (funded > 0) return true;
  if (['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status)) return true;
  return false;
}

function getDisplayLoanStatus(loan: ApiLoan): string {
  if (['ACTIVE', 'OVERDUE'].includes(loan.status) && loan.repaymentStatus && loan.repaymentStatus !== 'CURRENT') {
    return loan.repaymentStatus;
  }
  if (loan.status === 'ACTIVE' && (loan.rescheduleCount ?? 0) > 0) {
    return 'RESCHEDULED';
  }
  if (loan.status === 'APPLICATION') {
    if (loan.applicationStep === 'DRAFT') return 'DRAFT';
    if (loan.applicationStep === 'SIGNATURE' || loan.applicationSignatureStatus !== 'SIGNED') {
      return 'PENDING_SIGNATURE';
    }
    if (loan.applicationStep === 'REVIEW') return 'CREDIT_ASSESSMENT';
    return 'SUBMITTED';
  }
  if (loan.status === 'FUNDING' && !loan.fundingStartedAt) {
    return 'APPROVED';
  }
  if (loan.status === 'STOPPED') {
    return loan.decisionOutcome === 'REJECTED' ? 'REJECTED' : 'CANCELLED';
  }
  if (loan.status === 'FUNDED') {
    if (loan.operationalStatus) return loan.operationalStatus;
    if (loan.disbursementStatus === 'FAILED') return 'DISBURSEMENT_FAILED';
    if (loan.disbursementStatus === 'RECONCILIATION_REQUIRED') {
      return 'RECONCILIATION_REQUIRED';
    }
    if (
      loan.disbursementStatus === 'PROCESSING' ||
      loan.fineractProvisioningStatus === 'PROVISIONING' ||
      loan.fineractDisbursementStatus === 'DISBURSING'
    ) {
      return 'DISBURSING';
    }
    if (loan.fundedOrchestrationStep === 'FINAL_AGREEMENT') {
      return 'FINALIZING_AGREEMENT';
    }
  }
  return loan.status;
}

// Chưa đầu tư: bao gồm đã duyệt nhưng fundedAmount = 0, hoặc chưa được duyệt (DRAFT, SUBMITTED, CREDIT_ASSESSMENT, REJECTED)
function isLoanNotInvested(loan: ApiLoan): boolean {
  return !isLoanInvested(loan);
}

interface MyLoansScreenProps {
  showBack?: boolean;
}

export function MyLoansScreen({ showBack = false }: MyLoansScreenProps) {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode } = useAppTheme();
  const { contentMaxWidth, horizontalPadding, listColumns, sheetMaxWidth, width: viewportWidth } = useResponsive();
  const { locale, t } = useI18n();
  const isDark = mode === 'dark';
  const listWidth = Math.min(viewportWidth, contentMaxWidth) - (listColumns > 1 ? horizontalPadding * 2 : 0);
  const tabletCardWidth = listColumns > 1 ? getGridItemWidth(listWidth, listColumns, 10) : undefined;
  const [items, setItems] = useState<ApiLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sortOption, setSortOption] = useState<SortOption>('NEWEST');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const generationRef = useRef(0);
  const hasLoaded = useRef(false);
  const requestInFlight = useRef(false);

  const counts = useMemo(() => {
    let invested = 0;
    let notInvested = 0;
    for (const loan of items) {
      if (isLoanInvested(loan)) {
        invested++;
      } else {
        notInvested++;
      }
    }
    return { all: items.length, invested, notInvested };
  }, [items]);

  const statusTabs = useMemo(() => {
    const countsMap: Record<string, number> = {};
    for (const loan of items) {
      const group = getLoanStatusGroup(loan.status);
      if (group) countsMap[group] = (countsMap[group] || 0) + 1;
    }

    return LOAN_STATUS_GROUP_OPTIONS.filter(
      (group) => countsMap[group] || selectedFilter === `STATUS:${group}`,
    ).map((group) => {
      const badge = getStatusBadge(LOAN_STATUS_GROUPS[group][0]);
      return {
        key: `STATUS:${group}`,
        label: t(`ui.loan.statusGroups.${group}`),
        count: countsMap[group] || 0,
        dotColor: badge.color,
      };
    });
  }, [items, selectedFilter, t]);

  const handleFilterChange = (filter: string) => {
    setSelectedFilter(filter);
    setCurrentPage(1);
  };

  const loadLoans = useCallback(async (isRefresh = false) => {
    const gen = ++generationRef.current;
    requestInFlight.current = true;
    if (!isRefresh) setLoading(true);
    setError(null);

    try {
      const response = await financeApi.borrowerLoans({ page: 1, limit: 50 });
      if (gen !== generationRef.current) return;
      setItems(response.items || []);
      hasLoaded.current = true;
    } catch (err) {
      if (gen === generationRef.current && !isRefresh) setError(err);
    } finally {
      if (gen === generationRef.current) {
        requestInFlight.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    const timer = setTimeout(() => {
      void loadLoans(hasLoaded.current);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadLoans]));

  const hasPendingFunding = items.some((loan) => loan.status === 'FUNDING' || loan.status === 'FUNDED');
  useFocusEffect(useCallback(() => {
    if (!hasPendingFunding) return;
    return startForegroundPolling(() => {
      if (!requestInFlight.current) void loadLoans(true);
    }, 10_000);
  }, [hasPendingFunding, loadLoans]));

  const refresh = useCallback(() => {
    setRefreshing(true);
    void loadLoans(true);
  }, [loadLoans]);

  const displayLoans = useMemo(() => {
    let list = [...items];

    if (selectedFilter === 'INVESTED') {
      list = list.filter(isLoanInvested);
    } else if (selectedFilter === 'NOT_INVESTED') {
      list = list.filter(isLoanNotInvested);
    } else if (selectedFilter.startsWith('STATUS:')) {
      const targetGroup = selectedFilter.slice('STATUS:'.length);
      list = list.filter((loan) => getLoanStatusGroup(loan.status) === targetGroup);
    }

    switch (sortOption) {
      case 'AMOUNT_DESC':
        return list.sort((a, b) => Number(b.amount) - Number(a.amount));
      case 'AMOUNT_ASC':
        return list.sort((a, b) => Number(a.amount) - Number(b.amount));
      case 'RATE_DESC':
        return list.sort((a, b) => Number(b.annualInterestRate) - Number(a.annualInterestRate));
      case 'NEWEST':
      default:
        return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
  }, [items, selectedFilter, sortOption]);

  const totalPages = Math.max(1, Math.ceil(displayLoans.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  if (currentPage > totalPages) {
    setCurrentPage(totalPages);
  }

  const paginatedLoans = useMemo(() => {
    const start = (safeCurrentPage - 1) * PAGE_SIZE;
    return displayLoans.slice(start, start + PAGE_SIZE);
  }, [displayLoans, safeCurrentPage]);

  const getSortLabel = () => {
    switch (sortOption) {
      case 'AMOUNT_DESC':
        return t('ui.loan.sortAmountDesc');
      case 'AMOUNT_ASC':
        return t('ui.loan.sortAmountAsc');
      case 'RATE_DESC':
        return t('ui.loan.sortRateDesc');
      case 'NEWEST':
      default:
        return t('ui.loan.sortNewest');
    }
  };

  const renderLoanCard = ({ item: loan }: { item: ApiLoan }) => {
    const amount = Number(loan.amount) || 0;
    const funded = Number(loan.fundedAmount) || 0;
    const termMonths = loan.termMonths ?? 0;
    const annualRate = Number(loan.annualInterestRate);
    const monthlyRate = (annualRate / 12).toFixed(2);
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const shortCode = `#${loan.id.slice(-4).toUpperCase()}`;
    const hasOutstanding = Boolean(loan.outstandingPrincipal && Number(loan.outstandingPrincipal) > 0);
    const outstandingAmount = Number(loan.outstandingPrincipal) || 0;

    const { score, defaultProbability, label: riskLabel, tone } = getAiScoringDetails(loan);
    const displayStatus = getDisplayLoanStatus(loan);
    const group = getLoanStatusGroup(displayStatus);
    const detailLabel = getLocalizedLoanStatus(displayStatus, t);
    const statusLabel = group ? t(`ui.loan.statusGroups.${group}`) : detailLabel;
    const statusBadge = getStatusBadge(displayStatus);
    const StatusIcon = statusBadge.icon;

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => router.push(`/loans/${loan.id}`)}
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
          tabletCardWidth ? { borderColor: theme.border, borderRadius: 10, borderWidth: 1, marginBottom: 10, width: tabletCardWidth } : null,
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <AppText numberOfLines={2} style={[styles.heroTitle, { color: theme.foreground }]}>
              {loan.purpose || loan.loanProductName || t('ui.loan.loanPurposeDefault')}
            </AppText>
            <AppText numberOfLines={1} style={[styles.heroSubTitle, { color: theme.mutedForeground }]}>
              {shortCode}{loan.createdAt ? ` · ${formatLocaleDate(loan.createdAt, locale)}` : ''}
            </AppText>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusBadge.bg, borderColor: statusBadge.border }]}>
            <StatusIcon color={statusBadge.color} size={12} />
            <AppText numberOfLines={1} style={[styles.statusText, { color: statusBadge.color }]}>
              {statusLabel}
            </AppText>
          </View>
        </View>
        {statusLabel !== detailLabel && (
          <AppText style={[styles.heroSubTitle, { color: theme.mutedForeground }]}>
            {detailLabel}
          </AppText>
        )}

        {/* Bảng thông số khoản vay dạng bảng (2x2 Grid Table) */}
        <View
          style={[
            styles.specTable,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
            },
          ]}
        >
          {/* Hàng 1 */}
          <View style={styles.tableRow}>
            <View style={[styles.tableCell, styles.cellBorderRight, { borderRightColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border }]}>
              <AppText numberOfLines={1} style={[styles.tableLabel, { color: theme.mutedForeground }]}>
                {hasOutstanding && displayStatus === 'ACTIVE' ? 'DƯ NỢ GỐC' : 'SỐ TIỀN VAY GỐC'}
              </AppText>
              <AppText numberOfLines={1} style={[styles.tableAmountValue, { color: theme.primary }]}>
                {formatFullAmount(hasOutstanding && displayStatus === 'ACTIVE' ? outstandingAmount : amount, locale)}
              </AppText>
            </View>

            <View style={styles.tableCell}>
              <AppText numberOfLines={1} style={[styles.tableLabel, { color: theme.mutedForeground }]}>
                {t('ui.loan.interestRate')}
              </AppText>
              <AppText numberOfLines={1} style={[styles.tableValue, { color: modernBankingColors.success }]}>
                {monthlyRate}%<AppText style={[styles.tableUnit, { color: theme.mutedForeground }]}>{t('ui.loan.perMonth')}</AppText>
              </AppText>
            </View>
          </View>

          {/* Đường kẻ ngang chia hàng */}
          <View style={[styles.tableRowDivider, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border }]} />

          {/* Hàng 2 */}
          <View style={styles.tableRow}>
            <View style={[styles.tableCell, styles.cellBorderRight, { borderRightColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border }]}>
              <AppText numberOfLines={1} style={[styles.tableLabel, { color: theme.mutedForeground }]}>
                {t('ui.loan.term')}
              </AppText>
              <AppText numberOfLines={1} style={[styles.tableValue, { color: theme.foreground }]}>
                {termMonths} {t('home.months')}
              </AppText>
            </View>

            <View style={styles.tableCell}>
              <AppText numberOfLines={1} style={[styles.tableLabel, { color: theme.mutedForeground }]}>
                {t('ui.loan.aiScoreLabel')}
              </AppText>
              <AppText numberOfLines={1} style={[styles.tableValue, { color: tone }]}>
                {score !== null
                  ? defaultProbability !== null
                    ? `${score} / ${(defaultProbability * 100).toFixed(1)}%`
                    : `${score} điểm`
                  : t('ui.loan.noAiData')}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <ShieldCheck color={tone} size={11.5} strokeWidth={2.2} />
                <AppText numberOfLines={1} style={{ fontSize: 11.5, fontWeight: '600', color: tone }}>
                  {riskLabel}
                </AppText>
              </View>
            </View>
          </View>
        </View>

        {hasOutstanding && displayStatus === 'ACTIVE' && outstandingAmount !== amount ? (
          <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
            Số tiền giải ngân ban đầu: {formatFullAmount(amount, locale)}
          </AppText>
        ) : null}

        {/* Tiến độ huy động vốn (nếu đang gọi vốn) */}
        {loan.status === 'FUNDING' ? (
          <View
            style={[
              styles.fundingSection,
              {
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}08`,
                borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : `${theme.primary}20`,
              },
            ]}
          >
            <View style={styles.fundingHeaderRow}>
              <AppText style={[styles.fundingLabel, { color: theme.foreground }]}>
                {t('ui.loan.fundingProgress')}
              </AppText>
              <AppText style={[styles.fundingPercentText, { color: theme.primary }]}>
                {progressPercent}%
              </AppText>
            </View>

            <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(4, progressPercent)}%`, backgroundColor: theme.primary },
                ]}
              />
            </View>

            <View style={styles.fundingSubRow}>
              <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                {t('ui.loan.fundedOf', { funded: formatVnd(funded, locale), amount: formatVnd(amount, locale) })}
              </AppText>
            </View>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={showBack ? () => router.push('/home') : undefined}
        subtitle={t('ui.loan.myLoansSubtitle')}
        title={t('ui.loan.myLoansTitle')}
      />

      <View style={[styles.filterChipsRow, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <ScrollView
          contentContainerStyle={styles.filterChipsContent}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {/* Chip Tất cả */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => handleFilterChange('ALL')}
            style={[
              styles.filterChip,
              {
                backgroundColor: selectedFilter === 'ALL' ? theme.primary : theme.input,
                borderColor: selectedFilter === 'ALL' ? theme.primary : theme.border,
              },
            ]}
          >
            <AppText
              numberOfLines={1}
              style={[
                styles.filterChipText,
                { color: selectedFilter === 'ALL' ? modernBankingColors.white : theme.foreground },
                selectedFilter === 'ALL' && { fontWeight: '700' },
              ]}
            >
              {t('common.all')}{' '}
              <AppText
                style={{
                  color: selectedFilter === 'ALL' ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                  fontWeight: selectedFilter === 'ALL' ? '700' : '500',
                  fontSize: 12.5,
                }}
              >
                ({counts.all})
              </AppText>
            </AppText>
          </TouchableOpacity>

          {/* Các chip trạng thái thực tế có khoản vay */}
          {statusTabs.map((tab) => {
            const isSelected = selectedFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.7}
                onPress={() => handleFilterChange(tab.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.input,
                    borderColor: isSelected ? theme.primary : theme.border,
                  },
                ]}
              >
                {!isSelected && tab.dotColor ? (
                  <View style={[styles.statusDot, { backgroundColor: tab.dotColor }]} />
                ) : null}
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.filterChipText,
                    { color: isSelected ? modernBankingColors.white : theme.foreground },
                    isSelected && { fontWeight: '700' },
                  ]}
                >
                  {tab.label}{' '}
                  <AppText
                    style={{
                      color: isSelected ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                      fontWeight: isSelected ? '700' : '500',
                      fontSize: 12.5,
                    }}
                  >
                    ({tab.count})
                  </AppText>
                </AppText>
              </TouchableOpacity>
            );
          })}

          {/* Các chip đầu tư */}
          {[
            { key: 'INVESTED', label: t('ui.loan.filterInvested'), count: counts.invested },
            { key: 'NOT_INVESTED', label: t('ui.loan.filterNotInvested'), count: counts.notInvested },
          ].map((tab) => {
            const isSelected = selectedFilter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                activeOpacity={0.7}
                onPress={() => handleFilterChange(tab.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.input,
                    borderColor: isSelected ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.filterChipText,
                    { color: isSelected ? modernBankingColors.white : theme.foreground },
                    isSelected && { fontWeight: '700' },
                  ]}
                >
                  {tab.label}{' '}
                  <AppText
                    style={{
                      color: isSelected ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                      fontWeight: isSelected ? '700' : '500',
                      fontSize: 12.5,
                    }}
                  >
                    ({tab.count})
                  </AppText>
                </AppText>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setSortModalVisible(true)}
            style={[
              styles.filterChip,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
              },
            ]}
          >
            <SlidersHorizontal color={theme.primary} size={13.5} />
            <AppText style={[styles.filterChipText, { color: theme.foreground }]}>
              {getSortLabel()}
            </AppText>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={32} />
          <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 13.5 }}>
            Đang tải khoản vay...
          </AppText>
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 16, fontWeight: '700', marginTop: 10 }}>Không thể tải khoản vay</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 13 }}>
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            onPress={() => void loadLoans()}
            style={[styles.actionButton, { backgroundColor: theme.primary, marginTop: 12, paddingHorizontal: 16, paddingVertical: 8 }]}
          >
            <AppText style={styles.actionButtonText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      ) : displayLoans.length === 0 ? (
        <View style={styles.centerContainer}>
          <TrendingUp color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 16, fontWeight: '700', marginTop: 10 }}>Chưa có khoản vay nào</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 13 }}>
            {selectedFilter !== 'ALL'
              ? 'Không tìm thấy khoản vay nào phù hợp với bộ lọc hiện tại.'
              : 'Bạn chưa đăng ký khoản vay nào. Hãy tạo hồ sơ vay ngay để nhận nguồn vốn linh hoạt!'}
          </AppText>
          {selectedFilter !== 'ALL' ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => handleFilterChange('ALL')}
              style={[styles.actionButton, { backgroundColor: theme.primary, marginTop: 14, paddingHorizontal: 16, paddingVertical: 8 }]}
            >
              <AppText style={styles.actionButtonText}>Xem tất cả khoản vay</AppText>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/loans/apply')}
              style={[styles.actionButton, { backgroundColor: theme.primary, marginTop: 14, paddingHorizontal: 16, paddingVertical: 8 }]}
            >
              <Plus color={modernBankingColors.white} size={13} />
              <AppText style={styles.actionButtonText}>Đăng ký vay ngay</AppText>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          columnWrapperStyle={listColumns > 1 ? { gap: 10 } : undefined}
          contentContainerStyle={[
            styles.listContent,
            { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' },
            listColumns > 1 ? { paddingHorizontal: horizontalPadding, paddingTop: 10 } : null,
          ]}
          data={paginatedLoans}
          key={listColumns}
          keyExtractor={(item) => item.id}
          numColumns={listColumns}
          ListFooterComponent={
            totalPages > 1 ? (
              <AppPagination
                currentPage={currentPage}
                itemName={
                  selectedFilter === 'INVESTED'
                    ? 'khoản đã đầu tư'
                    : selectedFilter === 'NOT_INVESTED'
                      ? 'khoản chưa đầu tư'
                      : selectedFilter.startsWith('STATUS:')
                        ? `khoản ${getLocalizedLoanStatus(selectedFilter.replace('STATUS:', ''), t).toLowerCase()}`
                        : 'khoản vay'
                }
                onPageChange={setCurrentPage}
                pageSize={PAGE_SIZE}
                totalItems={displayLoans.length}
                totalPages={totalPages}
              />
            ) : null
          }
          refreshControl={
            <RefreshControl
              colors={[theme.primary]}
              onRefresh={refresh}
              progressBackgroundColor={theme.surface}
              refreshing={refreshing}
              tintColor={theme.primary}
            />
          }
          renderItem={renderLoanCard}
        />
      )}

      <Modal
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={() => setSortModalVisible(false)}
        statusBarTranslucent
        transparent
        visible={sortModalVisible}
      >
        <View style={styles.modalOverlay}>
          {/* Lớp nền đen mờ bao phủ toàn màn hình */}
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

          {/* Khung nội dung sắp xếp dạng sheet ở đáy màn hình với useSafeAreaInsets */}
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                maxWidth: sheetMaxWidth,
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
                  {t('ui.loan.sortLoans')}
                </AppText>
                <AppText style={[styles.modalSubtitle, { color: theme.mutedForeground }]}>
                  {t('ui.loan.myLoansSubtitle')}
                </AppText>
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSortModalVisible(false)}
                style={[
                  styles.modalCloseBtn,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : modernBankingColors.surfaceSecondary },
                ]}
              >
                <X color={theme.foreground} size={18} />
              </TouchableOpacity>
            </View>

            <View style={styles.optionsList}>
              {[
                { key: 'NEWEST' as SortOption, label: t('ui.loan.sortNewest'), desc: 'Hồ sơ vừa tạo gần đây nhất' },
                { key: 'AMOUNT_DESC' as SortOption, label: t('ui.loan.sortAmountDesc'), desc: 'Số tiền vay từ cao đến thấp' },
                { key: 'AMOUNT_ASC' as SortOption, label: t('ui.loan.sortAmountAsc'), desc: 'Số tiền vay từ thấp đến cao' },
                { key: 'RATE_DESC' as SortOption, label: t('ui.loan.sortRateDesc'), desc: 'Lãi suất hàng tháng từ cao đến thấp' },
              ].map((opt) => {
                const isSelected = sortOption === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => {
                      setSortOption(opt.key);
                      setSortModalVisible(false);
                    }}
                    style={[
                      styles.sortOptionItem,
                      {
                        backgroundColor: isSelected
                          ? (isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`)
                          : (isDark ? 'rgba(255,255,255,0.03)' : modernBankingColors.surfaceSecondary),
                        borderColor: isSelected
                          ? theme.primary
                          : (isDark ? 'rgba(255,255,255,0.08)' : modernBankingColors.border),
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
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
  filterChipsRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  filterChipsContent: {
    paddingHorizontal: 16,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    flexShrink: 0,
  },
  filterChipText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  listContent: {
    paddingTop: 0,
    paddingHorizontal: 0,
    paddingBottom: 8,
    gap: 0,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },

  card: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroSubTitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    paddingHorizontal: 8.5,
    paddingVertical: 3.5,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },

  specTable: {
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 8,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tableCell: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  cellBorderRight: {
    borderRightWidth: 1,
  },
  tableRowDivider: {
    height: 1,
    width: '100%',
  },
  tableLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  tableAmountValue: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  tableValue: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  tableUnit: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  originalAmountText: {
    fontSize: 12,
    marginTop: 4,
    marginLeft: 2,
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
    marginBottom: 5,
  },
  fundingLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  fundingPercentText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  fundingSubRow: {
    marginTop: 4,
  },
  fundingSubText: {
    fontSize: 12,
  },

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 12,
    borderWidth: 1,
  },
  detailButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionButtonText: {
    color: modernBankingColors.white,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  modalOverlay: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingTop: 12,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 16,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingBottom: 12,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsList: {
    gap: 8,
  },
  sortOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  sortOptionLabel: {
    fontSize: 14.5,
  },
  sortOptionDesc: {
    fontSize: 12.5,
    marginTop: 2,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
});
