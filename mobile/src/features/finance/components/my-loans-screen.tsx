import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { needsApplicationConfirmation } from '@/features/finance/utils/contract-signing';
import {
  AlertCircle,
  CalendarDays,
  Clock,
  Hash,
  Plus,
  ReceiptText,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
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
import { AiRiskLevel, getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getLoanStatusGroup, LOAN_STATUS_GROUP_OPTIONS } from '@/features/finance/utils/loan-status-group';
import type { Locale, TranslationKey } from '@/i18n/types';
import {
  FundingFilterKey,
  LoanQuickFilterPanel,
  LoanSortOption,
  QuickFilterMenuKey,
  QuickLoanStatusKey,
} from './loan-quick-filter-panel';

const PAGE_SIZE = 10;

function formatFullAmount(amount: number, locale: Locale): string {
  return formatVnd(amount, locale);
}

export function getVietnameseStatus(status: string) {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'PENDING_SIGNATURE': return 'Chờ ký hồ sơ';
    case 'CONFIRMATION': return 'Xác nhận hồ sơ vay';
    case 'PENDING_AGREEMENT': return 'Chờ ký hợp đồng';
    case 'AWAITING_PAYOUT': return 'Chờ giải ngân';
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
    case 'CONFIRMATION': return t('signing.confirmApplication');
    case 'PENDING_AGREEMENT': return t('signing.unsigned');
    case 'AWAITING_PAYOUT': return t('signing.pendingPayout');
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

function getStatusBadge(status: string, isDark: boolean) {
  switch (status) {
    case 'COMPLETED':
    case 'REPAID':
    case 'CLOSED':
    case 'SETTLED':
      return isDark
        ? { bg: 'rgba(74, 222, 128, 0.14)', border: 'rgba(74, 222, 128, 0.3)', color: '#4ADE80' }
        : { bg: modernBankingColors.successBackground, border: '#BBF7D0', color: modernBankingColors.success };
    case 'ACTIVE':
    case 'RESCHEDULED':
      return isDark
        ? { bg: 'rgba(96, 165, 250, 0.14)', border: 'rgba(96, 165, 250, 0.3)', color: '#60A5FA' }
        : { bg: modernBankingColors.primaryLight, border: '#BFDBFE', color: modernBankingColors.primary };
    case 'FUNDING':
      return isDark
        ? { bg: 'rgba(167, 139, 250, 0.16)', border: 'rgba(167, 139, 250, 0.32)', color: '#C4B5FD' }
        : { bg: '#F5F3FF', border: '#DDD6FE', color: '#6D28D9' };
    case 'FUNDED':
    case 'APPROVED':
      return isDark
        ? { bg: 'rgba(129, 140, 248, 0.16)', border: 'rgba(129, 140, 248, 0.32)', color: '#A5B4FC' }
        : { bg: '#EEF2FF', border: '#C7D2FE', color: '#4338CA' };
    case 'FINALIZING_AGREEMENT':
    case 'DISBURSING':
    case 'APPLICATION':
    case 'DRAFT':
    case 'PENDING_SIGNATURE':
    case 'CONFIRMATION':
    case 'PENDING_AGREEMENT':
    case 'AWAITING_PAYOUT':
    case 'SUBMITTED':
    case 'CREDIT_ASSESSMENT':
      return isDark
        ? { bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.3)', color: '#FBBF24' }
        : { bg: modernBankingColors.warningBackground, border: '#FDE68A', color: modernBankingColors.warning };
    case 'DISBURSEMENT_FAILED':
    case 'RECONCILIATION_REQUIRED':
    case 'OVERDUE':
    case 'DELINQUENT':
    case 'SERIOUS_DELINQUENT':
    case 'CRITICAL':
    case 'DEFAULTED':
    case 'STOPPED':
    case 'REJECTED':
    case 'CANCELLED':
      return isDark
        ? { bg: 'rgba(248, 113, 113, 0.14)', border: 'rgba(248, 113, 113, 0.3)', color: '#F87171' }
        : { bg: modernBankingColors.errorBackground, border: '#FECACA', color: modernBankingColors.error };
    default:
      return isDark
        ? { bg: 'rgba(96, 165, 250, 0.14)', border: 'rgba(96, 165, 250, 0.3)', color: '#60A5FA' }
        : { bg: modernBankingColors.primaryLight, border: '#BFDBFE', color: modernBankingColors.primary };
  }
}

function getRiskBadgeStyle(
  riskLevel: AiRiskLevel | null,
  isDark: boolean,
  surfaceSecondary: string,
  border: string,
  mutedForeground: string,
) {
  switch (riskLevel) {
    case 'LOW':
      return isDark
        ? { bg: 'rgba(74, 222, 128, 0.14)', border: 'rgba(74, 222, 128, 0.3)', text: '#4ADE80' }
        : { bg: '#F0FDF4', border: '#BBF7D0', text: '#15803D' };
    case 'MEDIUM':
      return isDark
        ? { bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.3)', text: '#FBBF24' }
        : { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309' };
    case 'HIGH':
      return isDark
        ? { bg: 'rgba(248, 113, 113, 0.14)', border: 'rgba(248, 113, 113, 0.3)', text: '#F87171' }
        : { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' };
    default:
      return { bg: surfaceSecondary, border, text: mutedForeground };
  }
}

function isLoanInvested(loan: ApiLoan): boolean {
  const funded = Number(loan.fundedAmount || 0);
  if (funded > 0) return true;
  if (['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status)) return true;
  return false;
}

function isLoanNotInvested(loan: ApiLoan): boolean {
  return !isLoanInvested(loan);
}

function getDisplayLoanStatus(loan: ApiLoan): string {
  if (['ACTIVE', 'OVERDUE'].includes(loan.status) && loan.repaymentStatus && loan.repaymentStatus !== 'CURRENT') {
    return loan.repaymentStatus;
  }
  if (loan.status === 'ACTIVE' && (loan.rescheduleCount ?? 0) > 0) {
    return 'RESCHEDULED';
  }
  if (loan.status === 'APPLICATION') {
    if (loan.contractFlowVersion === 2) {
      if (needsApplicationConfirmation(loan)) return 'CONFIRMATION';
      return loan.applicationStep === 'REVIEW' ? 'CREDIT_ASSESSMENT' : 'SUBMITTED';
    }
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
    if (loan.contractFlowVersion === 2 && loan.signingStatus === 'PENDING') return 'PENDING_AGREEMENT';
    if (loan.contractFlowVersion === 2 && loan.signingStatus === 'SIGNED' &&
        (!loan.disbursementStatus || loan.disbursementStatus === 'PENDING')) return 'AWAITING_PAYOUT';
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

function mapGroupToQuickStatus(groupKey: string): QuickLoanStatusKey {
  if (groupKey === 'COMPLETED') return 'COMPLETED';
  if (groupKey === 'STOPPED') return 'STOPPED';
  if (groupKey === 'ALL') return 'ALL';
  return 'PROCESSING';
}

function LoanListSkeleton({ count = 5 }: { count?: number }) {
  const theme = useTheme();

  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <View style={styles.cardHeader}>
            <View style={styles.loanInfo}>
              <Skeleton borderRadius={4} height={18} width="68%" />
            </View>
            <Skeleton borderRadius={12} height={24} width={76} />
          </View>
          <View style={[styles.detailsGrid, { marginTop: 8 }]}>
            <View style={styles.detailRow}>
              <Skeleton borderRadius={4} height={14} width="44%" />
              <Skeleton borderRadius={4} height={14} width="44%" />
            </View>
            <View style={styles.detailRow}>
              <Skeleton borderRadius={4} height={14} width="44%" />
              <Skeleton borderRadius={4} height={14} width="44%" />
            </View>
            <View style={styles.detailRow}>
              <Skeleton borderRadius={4} height={14} width="44%" />
              <Skeleton borderRadius={4} height={14} width="44%" />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

interface MyLoansScreenProps {
  showBack?: boolean;
}

export function MyLoansScreen({ showBack = false }: MyLoansScreenProps) {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const { contentMaxWidth, horizontalPadding, listColumns, width: viewportWidth } = useResponsive();
  const { locale, t } = useI18n();
  const isDark = mode === 'dark';
  const listWidth = Math.min(viewportWidth, contentMaxWidth) - (listColumns > 1 ? horizontalPadding * 2 : 0);
  const tabletCardWidth = listColumns > 1 ? getGridItemWidth(listWidth, listColumns, 10) : undefined;

  const [items, setItems] = useState<ApiLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [activeQuickStatus, setActiveQuickStatus] = useState<QuickLoanStatusKey>('ALL');
  const [selectedStatusGroup, setSelectedStatusGroup] = useState<string>('ALL');
  const [fundingFilter, setFundingFilter] = useState<FundingFilterKey>('ALL');
  const [sortOption, setSortOption] = useState<LoanSortOption>('NEWEST');
  const [quickFilterMenu, setQuickFilterMenu] = useState<QuickFilterMenuKey>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const generationRef = useRef(0);
  const hasLoaded = useRef(false);
  const requestInFlight = useRef(false);

  const statusCounts = useMemo<Record<QuickLoanStatusKey, number>>(() => {
    let processing = 0;
    let completed = 0;
    let stopped = 0;

    for (const loan of items) {
      if (loan.status === 'COMPLETED') {
        completed++;
      } else if (loan.status === 'STOPPED') {
        stopped++;
      } else {
        processing++;
      }
    }

    return {
      ALL: items.length,
      PROCESSING: processing,
      COMPLETED: completed,
      STOPPED: stopped,
    };
  }, [items]);

  const statusGroupOptions = useMemo(() => {
    const countsMap: Record<string, number> = {};
    for (const loan of items) {
      const group = getLoanStatusGroup(loan.status);
      if (group) countsMap[group] = (countsMap[group] || 0) + 1;
    }

    return LOAN_STATUS_GROUP_OPTIONS.filter(
      (group) => countsMap[group] || selectedStatusGroup === group,
    ).map((group) => ({
      key: group,
      label: t(`ui.loan.statusGroups.${group}`),
      count: countsMap[group] || 0,
    }));
  }, [items, selectedStatusGroup, t]);

  const handleSelectQuickStatus = (status: QuickLoanStatusKey) => {
    setActiveQuickStatus(status);
    setSelectedStatusGroup('ALL');
    setQuickFilterMenu(null);
    setCurrentPage(1);
  };

  const handleSelectStatusGroup = (group: string) => {
    setSelectedStatusGroup(group);
    setActiveQuickStatus(mapGroupToQuickStatus(group));
    setQuickFilterMenu(null);
    setCurrentPage(1);
  };

  const handleSelectFundingFilter = (funding: FundingFilterKey) => {
    setFundingFilter(funding);
    setQuickFilterMenu(null);
    setCurrentPage(1);
  };

  const handleSelectSortOption = (sort: LoanSortOption) => {
    setSortOption(sort);
    setQuickFilterMenu(null);
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setActiveQuickStatus('ALL');
    setSelectedStatusGroup('ALL');
    setFundingFilter('ALL');
    setSortOption('NEWEST');
    setQuickFilterMenu(null);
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

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => {
        void loadLoans(hasLoaded.current);
      }, 0);
      return () => clearTimeout(timer);
    }, [loadLoans]),
  );

  const hasPendingFunding = items.some((loan) => loan.status === 'FUNDING' || loan.status === 'FUNDED');
  useFocusEffect(
    useCallback(() => {
      if (!hasPendingFunding) return;
      return startForegroundPolling(() => {
        if (!requestInFlight.current) void loadLoans(true);
      }, 10_000);
    }, [hasPendingFunding, loadLoans]),
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    void loadLoans(true);
  }, [loadLoans]);

  const activeFilterCount =
    (activeQuickStatus !== 'ALL' ? 1 : 0) +
    (selectedStatusGroup !== 'ALL' ? 1 : 0) +
    (fundingFilter !== 'ALL' ? 1 : 0) +
    (sortOption !== 'NEWEST' ? 1 : 0);

  const displayLoans = useMemo(() => {
    let list = [...items];

    if (activeQuickStatus === 'PROCESSING') {
      list = list.filter((loan) => ['APPLICATION', 'FUNDING', 'FUNDED', 'ACTIVE', 'OVERDUE'].includes(loan.status));
    } else if (activeQuickStatus === 'COMPLETED') {
      list = list.filter((loan) => loan.status === 'COMPLETED');
    } else if (activeQuickStatus === 'STOPPED') {
      list = list.filter((loan) => loan.status === 'STOPPED');
    }

    if (selectedStatusGroup !== 'ALL') {
      list = list.filter((loan) => getLoanStatusGroup(loan.status) === selectedStatusGroup);
    }

    if (fundingFilter === 'INVESTED') {
      list = list.filter(isLoanInvested);
    } else if (fundingFilter === 'NOT_INVESTED') {
      list = list.filter(isLoanNotInvested);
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
  }, [items, activeQuickStatus, selectedStatusGroup, fundingFilter, sortOption]);

  const totalPages = Math.max(1, Math.ceil(displayLoans.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedLoans = useMemo(() => {
    const start = (safeCurrentPage - 1) * PAGE_SIZE;
    return displayLoans.slice(start, start + PAGE_SIZE);
  }, [displayLoans, safeCurrentPage]);

  const renderLoanCard = ({ item: loan }: { item: ApiLoan }) => {
    const amount = Number(loan.amount) || 0;
    const funded = Number(loan.fundedAmount) || 0;
    const termMonths = loan.termMonths ?? 0;
    const annualRate = Number(loan.annualInterestRate);
    const monthlyRate = Number.isFinite(annualRate) ? (annualRate / 12).toFixed(2) : '0.00';
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const shortCode = `#${loan.id.slice(-4).toUpperCase()}`;
    const hasOutstanding = Boolean(loan.outstandingPrincipal && Number(loan.outstandingPrincipal) > 0);
    const outstandingAmount = Number(loan.outstandingPrincipal) || 0;

    const { score, riskLevel, label: riskLabel } = getAiScoringDetails(loan);
    const riskBadgeStyle = getRiskBadgeStyle(
      riskLevel,
      isDark,
      theme.surfaceSecondary,
      theme.border,
      theme.mutedForeground,
    );

    const displayStatus = getDisplayLoanStatus(loan);
    const detailLabel = getLocalizedLoanStatus(displayStatus, t);
    const statusBadge = getStatusBadge(displayStatus, isDark);

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.82}
        onPress={() => router.push(`/loans/${loan.id}`)}
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
          tabletCardWidth ? { width: tabletCardWidth } : null,
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.loanInfo}>
            <AppText numberOfLines={1} style={[styles.loanPurpose, { color: theme.foreground }]}>
              {loan.purpose || loan.loanProductName || t('ui.loan.loanPurposeDefault')}
            </AppText>
          </View>

          <View style={styles.headerActions}>
            <View
              style={[
                styles.statusPill,
                { backgroundColor: statusBadge.bg, borderColor: statusBadge.border },
              ]}
            >
              <AppText numberOfLines={1} style={[styles.statusText, { color: statusBadge.color }]}>
                {detailLabel}
              </AppText>
            </View>
          </View>
        </View>

        <View style={styles.detailsGrid}>
          <View style={styles.detailRow}>
            <View style={[styles.detailCell, styles.detailCellSpacer]}>
              <Hash color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={1}
                  style={[styles.detailLabel, { color: theme.foreground }]}
                >
                  {locale === 'en' ? 'Contract ID' : 'Mã hợp đồng'}
                </AppText>
                <AppText numberOfLines={1} style={[styles.detailValueStrong, { color: theme.primary }]}>
                  {shortCode}
                </AppText>
              </View>
            </View>

            <View style={styles.detailCell}>
              <CalendarDays color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText numberOfLines={1} style={[styles.detailLabel, { color: theme.foreground }]}>
                  {locale === 'en' ? 'Created' : 'Ngày tạo'}
                </AppText>
                <AppText numberOfLines={1} style={[styles.detailValue, { color: theme.mutedForeground }]}>
                  {loan.createdAt ? formatLocaleDate(loan.createdAt, locale) : '—'}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.detailRow}>
            <View style={[styles.detailCell, styles.detailCellSpacer]}>
              <Wallet color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText numberOfLines={1} style={[styles.detailLabel, { color: theme.foreground }]}>
                  {hasOutstanding && displayStatus === 'ACTIVE'
                    ? locale === 'en'
                      ? 'Principal'
                      : 'Dư nợ'
                    : locale === 'en'
                      ? 'Amount'
                      : 'Số tiền'}
                </AppText>
                <AppText
                  numberOfLines={1}
                  style={[styles.detailValueStrong, { color: theme.primary }]}
                >
                  {formatFullAmount(
                    hasOutstanding && displayStatus === 'ACTIVE' ? outstandingAmount : amount,
                    locale,
                  )}
                </AppText>
              </View>
            </View>

            <View style={styles.detailCell}>
              <TrendingUp color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText numberOfLines={1} style={[styles.detailLabel, { color: theme.foreground }]}>
                  {locale === 'en' ? 'Rate' : 'Lãi suất'}
                </AppText>
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.detailValue,
                    { color: isDark ? '#4ADE80' : modernBankingColors.success, fontWeight: '600' },
                  ]}
                >
                  {monthlyRate}%/{locale === 'en' ? 'mo' : 'th'}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.detailRow}>
            <View style={[styles.detailCell, styles.detailCellSpacer]}>
              <Clock color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText numberOfLines={1} style={[styles.detailLabel, { color: theme.foreground }]}>
                  {locale === 'en' ? 'Term' : 'Kỳ hạn'}
                </AppText>
                <AppText numberOfLines={1} style={[styles.detailValue, { color: theme.mutedForeground }]}>
                  {termMonths} {t('home.months')}
                </AppText>
              </View>
            </View>

            <View style={styles.detailCell}>
              <ShieldCheck color={theme.foreground} size={14} strokeWidth={1.85} />
              <View style={styles.detailText}>
                <AppText numberOfLines={1} style={[styles.detailLabel, { color: theme.foreground }]}>
                  AI
                </AppText>
                <AppText
                  numberOfLines={1}
                  style={[
                    styles.detailValue,
                    { color: riskBadgeStyle.text, fontWeight: riskLevel ? '600' : '400' },
                  ]}
                >
                  {score !== null
                    ? `${riskLabel} · ${score}`
                    : riskLevel
                      ? riskLabel
                      : locale === 'en'
                        ? 'No data'
                        : 'Chưa có dữ liệu'}
                </AppText>
              </View>
            </View>
          </View>
        </View>

        {hasOutstanding && displayStatus === 'ACTIVE' && outstandingAmount !== amount ? (
          <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
            {locale === 'en' ? 'Disbursed amount: ' : 'Số tiền giải ngân ban đầu: '}
            {formatFullAmount(amount, locale)}
          </AppText>
        ) : null}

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

            <View
              style={[
                styles.progressBarTrack,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border },
              ]}
            >
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(4, progressPercent)}%`, backgroundColor: theme.primary },
                ]}
              />
            </View>

            <View style={styles.fundingSubRow}>
              <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                {t('ui.loan.fundedOf', {
                  funded: formatVnd(funded, locale),
                  amount: formatVnd(amount, locale),
                })}
              </AppText>
            </View>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={showBack ? () => router.push('/home') : undefined}
        title={locale === 'en' ? 'Loans & Repayments' : 'Khoản vay & Lịch trả nợ'}
      />

      <View style={{ alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' }}>
        <LoanQuickFilterPanel
          activeQuickStatus={activeQuickStatus}
          fundingFilter={fundingFilter}
          horizontalPadding={horizontalPadding}
          onSelectFundingFilter={handleSelectFundingFilter}
          onSelectQuickStatus={handleSelectQuickStatus}
          onSelectSortOption={handleSelectSortOption}
          onSelectStatusGroup={handleSelectStatusGroup}
          onToggleFilterMenu={(menu) =>
            setQuickFilterMenu((current) => (current === menu ? null : menu))
          }
          quickFilterMenu={quickFilterMenu}
          selectedStatusGroup={selectedStatusGroup}
          sortOption={sortOption}
          statusCounts={statusCounts}
          statusGroupOptions={statusGroupOptions}
        />
      </View>

      {loading && items.length === 0 ? (
        <FlatList<ApiLoan>
          ListHeaderComponent={<LoanListSkeleton count={5} />}
          contentContainerStyle={[
            styles.listContent,
            { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' },
            { paddingHorizontal: horizontalPadding, paddingTop: 8 },
          ]}
          data={[]}
          renderItem={() => null}
          showsVerticalScrollIndicator={false}
        />
      ) : error && items.length === 0 ? (
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={[styles.emptyTitle, { color: theme.foreground, marginTop: 10 }]}>
            {locale === 'en' ? 'Unable to load loans' : 'Không thể tải khoản vay'}
          </AppText>
          <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void loadLoans()}
            style={[styles.primaryActionButton, { backgroundColor: theme.primary }]}
          >
            <AppText style={styles.primaryActionButtonText}>{t('ui.common.retry')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={[styles.emptyIconCircle, { backgroundColor: theme.surfaceSecondary }]}>
                <ReceiptText color={theme.primary} size={30} strokeWidth={1.8} />
              </View>
              <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
                {locale === 'en' ? 'No loans found' : 'Chưa có khoản vay nào'}
              </AppText>
              <AppText style={[styles.emptySubtitle, { color: theme.mutedForeground }]}>
                {activeFilterCount > 0
                  ? locale === 'en'
                    ? 'No loans match the selected filters.'
                    : 'Không tìm thấy khoản vay nào phù hợp với bộ lọc hiện tại.'
                  : locale === 'en'
                    ? 'You have not submitted a loan application yet. Apply now to access flexible capital.'
                    : 'Bạn chưa đăng ký khoản vay nào. Hãy tạo hồ sơ vay ngay để nhận nguồn vốn linh hoạt!'}
              </AppText>
              {activeFilterCount > 0 ? (
                <TouchableOpacity
                  activeOpacity={0.78}
                  onPress={handleResetFilters}
                  style={[styles.emptyResetBtn, { borderColor: theme.primary }]}
                >
                  <AppText style={[styles.emptyResetBtnText, { color: theme.primary }]}>
                    {locale === 'en' ? 'Reset filters' : 'Xóa bộ lọc'}
                  </AppText>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  activeOpacity={0.82}
                  onPress={() => router.push('/loans/apply')}
                  style={[styles.primaryActionButton, { backgroundColor: theme.primary }]}
                >
                  <Plus color="#FFFFFF" size={14} strokeWidth={2.4} />
                  <AppText style={styles.primaryActionButtonText}>
                    {locale === 'en' ? 'Apply for a loan' : 'Đăng ký vay ngay'}
                  </AppText>
                </TouchableOpacity>
              )}
            </View>
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <AppPagination
                currentPage={safeCurrentPage}
                itemName={
                  fundingFilter === 'INVESTED'
                    ? 'khoản đã đầu tư'
                    : fundingFilter === 'NOT_INVESTED'
                      ? 'khoản chưa đầu tư'
                      : selectedStatusGroup !== 'ALL'
                        ? `khoản ${(statusGroupOptions.find((opt) => opt.key === selectedStatusGroup)?.label ?? getLocalizedLoanStatus(selectedStatusGroup, t)).toLowerCase()}`
                        : 'khoản vay'
                }
                onPageChange={setCurrentPage}
                pageSize={PAGE_SIZE}
                totalItems={displayLoans.length}
                totalPages={totalPages}
              />
            ) : null
          }
          columnWrapperStyle={listColumns > 1 ? { gap: 10 } : undefined}
          contentContainerStyle={[
            styles.listContent,
            displayLoans.length === 0 && styles.emptyContainer,
            { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' },
            { paddingHorizontal: horizontalPadding, paddingTop: 8 },
          ]}
          data={paginatedLoans}
          key={listColumns}
          keyExtractor={(item) => item.id}
          numColumns={listColumns}
          onScrollBeginDrag={() => setQuickFilterMenu(null)}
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
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingTop: 0,
    paddingBottom: 8,
    gap: 8,
  },
  skeletonList: {
    gap: 8,
  },
  emptyContainer: {
    flexGrow: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },

  card: {
    width: '100%',
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  loanInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  loanPurpose: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  headerActions: {
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    flexShrink: 0,
    maxWidth: 160,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
  },

  detailsGrid: {
    marginTop: 6,
  },
  detailRow: {
    flexDirection: 'row',
    minHeight: 28,
    alignItems: 'center',
  },
  detailCell: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 2,
  },
  detailCellSpacer: {
    marginRight: 4,
    paddingRight: 2,
  },
  detailText: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  detailLabel: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '600',
    flexShrink: 0,
  },
  detailValue: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '400',
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  detailValueStrong: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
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
    marginTop: 6,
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
    fontSize: 13,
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

  emptyState: {
    flex: 1,
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 4,
  },
  emptyResetBtn: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  emptyResetBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  primaryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 9,
  },
  primaryActionButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
