import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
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
import { useRouter } from 'expo-router';
import {
  Activity,
  AlertCircle,
  ArrowUpDown,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiLoan,
  apiErrorMessage,
  financeApi,
} from '@/features/finance/api/finance.api';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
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
    case 'FUNDING': return 'Đang gọi vốn';
    case 'FUNDED': return 'Đã đủ vốn';
    case 'FINALIZING_AGREEMENT': return 'Hoàn thiện hợp đồng';
    case 'DISBURSING': return 'Đang giải ngân';
    case 'DISBURSEMENT_FAILED': return 'Giải ngân thất bại';
    case 'RECONCILIATION_REQUIRED': return 'Cần đối soát giải ngân';
    case 'ACTIVE': return 'Đang trả nợ';
    case 'OVERDUE': return 'Quá hạn';
    case 'DELINQUENT': return 'Chậm trả';
    case 'SERIOUS_DELINQUENT': return 'Quá hạn nghiêm trọng';
    case 'CRITICAL': return 'Quá hạn mức cao';
    case 'DEFAULTED': return 'Nợ xấu';
    case 'REPAID':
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
    case 'FUNDING': return t('ui.loan.statuses.FUNDING');
    case 'FUNDED': return t('ui.loan.statuses.FUNDED');
    case 'FINALIZING_AGREEMENT': return t('ui.loan.statuses.FINALIZING_AGREEMENT');
    case 'DISBURSING': return t('ui.loan.statuses.DISBURSING');
    case 'DISBURSEMENT_FAILED': return t('ui.loan.statuses.DISBURSEMENT_FAILED');
    case 'RECONCILIATION_REQUIRED': return t('ui.loan.statuses.RECONCILIATION_REQUIRED');
    case 'ACTIVE': return t('ui.loan.statuses.ACTIVE');
    case 'OVERDUE': return t('ui.loan.statuses.OVERDUE');
    case 'DELINQUENT': return 'Chậm trả';
    case 'SERIOUS_DELINQUENT': return 'Quá hạn nghiêm trọng';
    case 'CRITICAL': return 'Quá hạn mức cao';
    case 'DEFAULTED': return 'Nợ xấu';
    case 'REPAID': return t('ui.loan.statuses.REPAID');
    case 'SETTLED': return t('ui.loan.statuses.SETTLED');
    default: return status;
  }
}

function getStatusBadge(status: string) {
  switch (status) {
    case 'ACTIVE':
    case 'FUNDED':
    case 'APPROVED':
      return {
        bg: '#10B98118',
        border: '#10B98135',
        color: '#10B981',
        icon: CheckCircle,
      };
    case 'FUNDING':
      return {
        bg: '#0284C718',
        border: '#0284C735',
        color: '#0284C7',
        icon: Activity,
      };
    case 'FINALIZING_AGREEMENT':
    case 'DISBURSING':
      return {
        bg: '#F59E0B18',
        border: '#F59E0B35',
        color: '#F59E0B',
        icon: Clock,
      };
    case 'DISBURSEMENT_FAILED':
    case 'RECONCILIATION_REQUIRED':
      return {
        bg: '#EF444418',
        border: '#EF444435',
        color: '#EF4444',
        icon: AlertCircle,
      };
    case 'OVERDUE':
    case 'DELINQUENT':
    case 'SERIOUS_DELINQUENT':
    case 'CRITICAL':
    case 'DEFAULTED':
    case 'REJECTED':
      return {
        bg: '#EF444418',
        border: '#EF444435',
        color: '#EF4444',
        icon: AlertCircle,
      };
    case 'DRAFT':
    case 'PENDING_SIGNATURE':
    case 'SUBMITTED':
    case 'CREDIT_ASSESSMENT':
      return {
        bg: '#F59E0B18',
        border: '#F59E0B35',
        color: '#F59E0B',
        icon: Clock,
      };
    case 'REPAID':
    case 'SETTLED':
      return {
        bg: '#6B728018',
        border: '#6B728035',
        color: '#6B7280',
        icon: CheckCircle,
      };
    default:
      return {
        bg: '#8B5CF618',
        border: '#8B5CF635',
        color: '#8B5CF6',
        icon: Clock,
      };
  }
}

type SortOption = 'NEWEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'RATE_DESC';

type InvestmentFilter = 'ALL' | 'INVESTED' | 'NOT_INVESTED';

// Đã được đầu tư: có fundedAmount > 0 hoặc trạng thái đã gọi vốn / đang trả nợ / tất toán
function isLoanInvested(loan: ApiLoan): boolean {
  const funded = Number(loan.fundedAmount || 0);
  if (funded > 0) return true;
  if (['FUNDED', 'ACTIVE', 'REPAID', 'SETTLED'].includes(loan.status)) return true;
  return false;
}

function getDisplayLoanStatus(loan: ApiLoan): string {
  if (['ACTIVE', 'OVERDUE'].includes(loan.status) && loan.repaymentStatus && loan.repaymentStatus !== 'CURRENT') {
    return loan.repaymentStatus;
  }
  if (loan.status === 'SUBMITTED' && loan.applicationSignatureStatus !== 'SIGNED') {
    return 'PENDING_SIGNATURE';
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
  const { locale, t } = useI18n();
  const isDark = mode === 'dark';
  const [items, setItems] = useState<ApiLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sortOption, setSortOption] = useState<SortOption>('NEWEST');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [investmentFilter, setInvestmentFilter] = useState<InvestmentFilter>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const generationRef = useRef(0);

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

  const handleFilterChange = (filter: InvestmentFilter) => {
    setInvestmentFilter(filter);
    setCurrentPage(1);
  };

  const loadLoans = useCallback(async (isRefresh = false) => {
    const gen = ++generationRef.current;
    if (!isRefresh) setLoading(true);
    setError(null);

    try {
      const response = await financeApi.borrowerLoans({ page: 1, limit: 50 });
      if (gen !== generationRef.current) return;
      setItems(response.items || []);
    } catch (err) {
      if (gen === generationRef.current && !isRefresh) setError(err);
    } finally {
      if (gen === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadLoans();
  }, [loadLoans]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void loadLoans(true);
  }, [loadLoans]);

  const displayLoans = useMemo(() => {
    let list = [...items];

    if (investmentFilter === 'INVESTED') {
      list = list.filter(isLoanInvested);
    } else if (investmentFilter === 'NOT_INVESTED') {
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
  }, [items, investmentFilter, sortOption]);

  const totalPages = Math.max(1, Math.ceil(displayLoans.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedLoans = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return displayLoans.slice(start, start + PAGE_SIZE);
  }, [displayLoans, currentPage]);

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
    const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;

    const { score, defaultProbability, label: riskLabel, tone } = getAiScoringDetails(loan);
    const displayStatus = getDisplayLoanStatus(loan);
    const statusBadge = getStatusBadge(displayStatus);
    const StatusIcon = statusBadge.icon;

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => router.push(`/loans/${loan.id}`)}
        style={[styles.card, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}
      >
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
              {loan.loanProductName ? loan.loanProductName.toUpperCase() : t('ui.loan.purpose')}
            </AppText>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.purpose || t('ui.loan.loanPurposeDefault')}
            </AppText>
            <View style={styles.borrowerRow}>
              <Tag color={theme.mutedForeground} size={11} />
              <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                {t('ui.loan.code')}: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 11 }}>{loanCode}</AppText>
              </AppText>
            </View>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusBadge.bg, borderColor: statusBadge.border }]}>
            <StatusIcon color={statusBadge.color} size={11} />
            <AppText style={[styles.statusText, { color: statusBadge.color }]}>
              {getLocalizedLoanStatus(displayStatus, t)}
            </AppText>
          </View>
        </View>

        <View
          style={[
            styles.statsRow,
            {
              backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
            },
          ]}
        >
          <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground, marginBottom: 2 }]}>{t('ui.loan.amount')}</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {formatFullAmount(amount, locale)}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground, marginBottom: 2 }]}>{t('ui.loan.interestRate')}</AppText>
            <AppText style={[styles.statValue, { color: theme.primary }]}>
              {monthlyRate}%<AppText style={[styles.rateSub, { color: theme.mutedForeground }]}>{t('ui.loan.perMonth')}</AppText>
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground, marginBottom: 2 }]}>{t('ui.loan.term')}</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} {t('home.months')}
            </AppText>
          </View>
        </View>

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
              {t('ui.loan.aiScoreLabel')}: {score !== null ? `${score} điểm` : t('ui.loan.noAiData')}
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              {t('ui.loan.defaultProbLabel')}: {defaultProbability !== null ? `${(defaultProbability * 100).toFixed(1)}%` : t('ui.loan.noAiData')} · {riskLabel}
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={11} />
          </View>
        </View>

        {loan.status === 'FUNDING' ? (
          <View style={styles.progressSection}>
            <View style={styles.progressTextRow}>
              <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>{t('ui.loan.fundingProgress')}</AppText>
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
            <AppText style={{ fontSize: 9.5, color: theme.mutedForeground, marginTop: 3, textAlign: 'right' }}>
              {t('ui.loan.fundedOf', { funded: formatVnd(funded, locale), amount: formatVnd(amount, locale) })}
            </AppText>
          </View>
        ) : loan.status === 'ACTIVE' || loan.status === 'OVERDUE' ? (
          <View style={styles.progressSection}>
            <View style={styles.progressTextRow}>
              <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>{t('ui.loan.repaymentStatus')}</AppText>
              <AppText style={[styles.progressPercent, { color: displayStatus === 'ACTIVE' ? theme.success : '#EF4444' }]}>
                {displayStatus === 'ACTIVE' ? t('ui.loan.onTimeRepayment') : getVietnameseStatus(displayStatus)}
              </AppText>
            </View>
            {(loan.overdueDays ?? 0) > 0 ? <AppText style={{ fontSize: 10, color: '#EF4444', marginTop: 2 }}>Quá hạn {loan.overdueDays} ngày · nghĩa vụ trả nợ vẫn còn</AppText> : null}
            {loan.outstandingPrincipal ? (
              <AppText style={{ fontSize: 10, color: theme.mutedForeground, marginTop: 2 }}>
                {t('ui.loan.remainingPrincipal')} <AppText style={{ fontWeight: '600', color: theme.foreground }}>{formatVnd(Number(loan.outstandingPrincipal), locale)}</AppText>
              </AppText>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.cardFooter, { borderTopColor: isDark ? 'rgba(255,255,255,0.06)' : `${theme.border}70` }]}>
          <AppText numberOfLines={1} style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            {loan.createdAt ? `${t('ui.loan.createdOn')} ${formatLocaleDate(loan.createdAt, locale)}` : `${t('ui.loan.code')} ${loanCode}`}
          </AppText>

          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => router.push(`/loans/${loan.id}`)}
            style={[
              styles.detailButton,
              {
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}12`,
                borderColor: isDark ? 'rgba(245, 158, 11, 0.32)' : `${theme.primary}32`,
              },
            ]}
          >
            <AppText numberOfLines={1} style={[styles.detailButtonText, { color: theme.primary }]}>
              {t('ui.loan.detail')}
            </AppText>
            <ChevronRight color={theme.primary} size={13} strokeWidth={2.4} />
          </TouchableOpacity>
        </View>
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
          {[
            { key: 'ALL' as InvestmentFilter, label: t('common.all'), count: counts.all },
            { key: 'INVESTED' as InvestmentFilter, label: t('ui.loan.filterInvested'), count: counts.invested },
            { key: 'NOT_INVESTED' as InvestmentFilter, label: t('ui.loan.filterNotInvested'), count: counts.notInvested },
          ].map((tab) => {
            const isSelected = investmentFilter === tab.key;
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
                    { color: isSelected ? '#FFFFFF' : theme.foreground },
                    isSelected && { fontWeight: '700' },
                  ]}
                >
                  {tab.label}{' '}
                  <AppText
                    style={{
                      color: isSelected ? 'rgba(255,255,255,0.9)' : theme.mutedForeground,
                      fontWeight: isSelected ? '700' : '500',
                      fontSize: 10.5,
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
            <SlidersHorizontal color={theme.primary} size={11} />
            <AppText style={[styles.filterChipText, { color: theme.foreground }]}>
              {getSortLabel()}
            </AppText>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={32} />
          <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 12 }}>
            Đang tải khoản vay...
          </AppText>
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 10 }}>Không thể tải khoản vay</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 3, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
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
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 10 }}>Chưa có khoản vay nào</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 3, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
            {investmentFilter !== 'ALL'
              ? 'Không tìm thấy khoản vay nào phù hợp với bộ lọc hiện tại.'
              : 'Bạn chưa đăng ký khoản vay nào. Hãy tạo hồ sơ vay ngay để nhận nguồn vốn linh hoạt!'}
          </AppText>
          {investmentFilter !== 'ALL' ? (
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
              <Plus color="#FFFFFF" size={13} />
              <AppText style={styles.actionButtonText}>Đăng ký vay ngay</AppText>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          contentContainerStyle={styles.listContent}
          data={paginatedLoans}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<SmoothRefreshHeader refreshing={refreshing} />}
          ListFooterComponent={
            <AppPagination
              currentPage={currentPage}
              itemName={
                investmentFilter === 'INVESTED'
                  ? 'khoản đã đầu tư'
                  : investmentFilter === 'NOT_INVESTED'
                    ? 'khoản chưa đầu tư'
                    : 'khoản vay'
              }
              onPageChange={setCurrentPage}
              pageSize={PAGE_SIZE}
              totalItems={displayLoans.length}
              totalPages={totalPages}
            />
          }
          refreshControl={
            <RefreshControl
              colors={['transparent']}
              onRefresh={refresh}
              progressBackgroundColor="transparent"
              progressViewOffset={-1000}
              refreshing={refreshing}
              tintColor="transparent"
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
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : '#CBD5E1' }]} />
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
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' },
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
                          : (isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC'),
                        borderColor: isSelected
                          ? theme.primary
                          : (isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'),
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
                          borderColor: isSelected ? theme.primary : (isDark ? '#475569' : '#CBD5E1'),
                          backgroundColor: isSelected ? theme.primary : 'transparent',
                        },
                      ]}
                    >
                      {isSelected ? <Check color="#FFFFFF" size={12} strokeWidth={3} /> : null}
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
    paddingVertical: 5.5,
    borderRadius: 16,
    borderWidth: 1,
    flexShrink: 0,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '500',
  },
  listContent: {
    paddingTop: 0,
    paddingHorizontal: 0,
    paddingBottom: 10,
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
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  microLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  purposeTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  borrowerNameText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  rateSub: {
    fontSize: 9.5,
    fontWeight: '500',
  },

  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 12,
    fontWeight: '700',
  },

  aiScoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 8,
  },
  aiPdText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  aiGradeText: {
    fontSize: 9.5,
    marginTop: 1,
  },
  shieldBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },

  progressSection: {
    marginTop: 8,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 10,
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

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  verifiedCodeText: {
    fontSize: 10,
    fontWeight: '500',
  },
  detailButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  detailButtonText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  modalOverlay: {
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
    fontSize: 16,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 11.5,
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
    fontSize: 13,
  },
  sortOptionDesc: {
    fontSize: 11,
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
