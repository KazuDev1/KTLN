import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import { signingProgress, signingRoute } from '@/features/finance/utils/contract-signing';
import { StatusBar } from 'expo-status-bar';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';

import { GradientHeader } from '@/components/navigation/app-header';
import { AppText } from '@/components/ui/app-text';
import { Skeleton } from '@/components/ui/skeleton';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import {
  type ApiContractRecord,
  type Signing,
  type ApiInvestment,
  type ApiLoan,
  apiErrorMessage,
  financeApi,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useResponsive } from '@/hooks/use-responsive';
import { useI18n } from '@/i18n';
import { useAppTheme } from '@/theme/theme-provider';

type ContractScope = 'APPLICATION' | 'FUNDED';
type ContractStatusKey = 'ACTIVE' | 'COMPLETED' | 'PENDING' | 'CANCELLED';
type StatusFilter = 'ALL' | ContractStatusKey;
type ScopeFilter = 'ALL' | ContractScope;

interface ContractListItem {
  signing?: Signing;
  id: string;
  loanId: string;
  investmentId?: string;
  role: 'borrower' | 'investor';
  contractNumber: string;
  purpose: string;
  scope: ContractScope;
  version: number;
  status: ContractStatusKey;
  amount: number;
  termMonths: number;
  annualInterestRate: number;
  signatureMethod: string | null;
  createdAt: string;
  signedAt: string | null;
}

const SKELETON_ROWS = [0, 1, 2, 3];

function normalizeContractStatus(raw?: string | null): ContractStatusKey {
  const value = String(raw || '').toUpperCase();
  if (value === 'ACTIVE' || value === 'CONFIRMED' || value === 'DISBURSED' || value === 'SIGNED') {
    return 'ACTIVE';
  }
  if (value === 'COMPLETED' || value === 'CLOSED' || value === 'REPAID' || value === 'SETTLED') {
    return 'COMPLETED';
  }
  if (value === 'CANCELLED' || value === 'REJECTED' || value === 'FAILED' || value === 'REFUNDED' || value === 'STOPPED') {
    return 'CANCELLED';
  }
  return 'PENDING';
}

function mapBorrowerContracts(
  records: ApiContractRecord[],
  loans: ApiLoan[],
): ContractListItem[] {
  const loansById = new Map(loans.map((loan) => [loan.id, loan]));
  return records
    .filter((record): record is ApiContractRecord & { loanId: string } => Boolean(record.loanId))
    .map((record) => {
      const loan = loansById.get(record.loanId);
      const terms = record.termsSnapshot ?? {};
      const parsedAmount = Number(terms.amount ?? loan?.amount ?? 0);
      const parsedTerm = Number(terms.termMonths ?? loan?.termMonths ?? 0);
      const parsedRate = Number(terms.annualInterestRate ?? loan?.annualInterestRate ?? 0);
      const shortId = record.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();

      return {
        id: record.id,
        loanId: record.loanId,
        investmentId: record.investmentId ?? undefined,
        role: 'borrower',
        contractNumber: record.referenceCode?.trim() || `HD-${shortId}`,
        purpose:
          loan?.purpose?.trim() ||
          loan?.loanProductName?.trim() ||
          (typeof terms.purpose === 'string' && terms.purpose.trim() ? terms.purpose.trim() : '') ||
          (typeof terms.loanProductName === 'string' && terms.loanProductName.trim()
            ? terms.loanProductName.trim()
            : '') ||
          `#${record.loanId.slice(-4).toUpperCase()}`,
        scope: record.scope === 'APPLICATION' ? 'APPLICATION' : 'FUNDED',
        version: Number(record.version) || 1,
        status: normalizeContractStatus(record.status),
        amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
        termMonths: Number.isFinite(parsedTerm) ? parsedTerm : 0,
        annualInterestRate: Number.isFinite(parsedRate) ? parsedRate : 0,
        signatureMethod: record.signatureMethod ?? null,
        createdAt: record.createdAt || '',
        signedAt: record.signedAt ?? record.finalizedAt ?? null,
      };
    });
}

function mapInvestorContracts(investments: ApiInvestment[]): ContractListItem[] {
  return investments
    .filter((inv) => Boolean(inv.loanId) && inv.loan?.contractFlowVersion !== 2)
    .map((inv) => {
      const loan = inv.loan;
      const loanStatus = loan?.status ?? '';
      const isFinal = ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loanStatus);
      const amount = Number(inv.investedPrincipal || inv.amount || 0);
      const termMonths = Number(loan?.termMonths ?? 0);
      const annualInterestRate = Number(loan?.annualInterestRate ?? 0);
      const shortId = inv.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();

      return {
        id: inv.id,
        loanId: inv.loanId,
        investmentId: inv.id,
        role: 'investor',
        contractNumber: inv.referenceCode?.trim() || `IV-${shortId}`,
        purpose:
          loan?.purpose?.trim() ||
          loan?.loanProductName?.trim() ||
          `#${inv.loanId.slice(-4).toUpperCase()}`,
        scope: isFinal ? 'FUNDED' : 'APPLICATION',
        version: Number(inv.loanOfferVersion) || 1,
        status: normalizeContractStatus(inv.contractStatus || inv.status),
        amount: Number.isFinite(amount) ? amount : 0,
        termMonths: Number.isFinite(termMonths) ? termMonths : 0,
        annualInterestRate: Number.isFinite(annualInterestRate) ? annualInterestRate : 0,
        signatureMethod: inv.authorizationMethod ?? inv.signatureMethod ?? null,
        createdAt: inv.createdAt || inv.fundingDate || '',
        signedAt: inv.acceptedAt ?? inv.signedAt ?? null,
      };
    });
}

function formatSignatureMethod(method: string | null, isEn: boolean): string {
  switch (String(method || '').toUpperCase()) {
    case 'SMART_CA':
      return 'SmartCA';
    case 'HANDWRITTEN':
      return isEn ? 'Handwritten' : 'Chữ ký tay';
    case 'SMART_OTP':
      return 'Smart OTP';
    case 'AUTO_INVEST_MANDATE':
      return isEn ? 'Auto-Invest' : 'Tự động';
    default:
      return '—';
  }
}

function getStatusBadgeTheme(status: ContractStatusKey, isDark: boolean) {
  switch (status) {
    case 'ACTIVE':
    case 'COMPLETED':
      return isDark
        ? { bg: 'rgba(74, 222, 128, 0.14)', border: 'rgba(74, 222, 128, 0.3)', text: '#4ADE80' }
        : { bg: '#F0FDF4', border: '#BBF7D0', text: '#15803D' };
    case 'CANCELLED':
      return isDark
        ? { bg: 'rgba(248, 113, 113, 0.14)', border: 'rgba(248, 113, 113, 0.3)', text: '#F87171' }
        : { bg: '#FEF2F2', border: '#FECACA', text: '#B91C1C' };
    case 'PENDING':
    default:
      return isDark
        ? { bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.3)', text: '#FBBF24' }
        : { bg: '#FFFBEB', border: '#FDE68A', text: '#B45309' };
  }
}

function getStatusLabel(status: ContractStatusKey, isEn: boolean): string {
  switch (status) {
    case 'ACTIVE':
      return isEn ? 'Active' : 'Có hiệu lực';
    case 'COMPLETED':
      return isEn ? 'Completed' : 'Hoàn tất';
    case 'CANCELLED':
      return isEn ? 'Cancelled' : 'Đã hủy';
    case 'PENDING':
    default:
      return isEn ? 'Pending' : 'Chờ ký';
  }
}

export function ContractsScreen() {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const role = useAuthStore((state) => state.currentUser?.role);
  const isInvestor = role === 'investor';

  const [now, setNow] = useState(() => Date.now());
  const [contracts, setContracts] = useState<ContractListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);

  const hasLoadedRef = useRef(false);
  const requestSeqRef = useRef(0);

  const loadContracts = useCallback(
    async (fetchMode: 'initial' | 'refresh' | 'silent' = 'initial') => {
      const seq = ++requestSeqRef.current;
      if (fetchMode === 'refresh') setRefreshing(true);
      else if (fetchMode === 'initial') setLoading(true);
      setErrorMessage(null);

      try {
        const [agreements, existing] = await Promise.all([
          financeApi.mySignings(),
          isInvestor
            ? financeApi.investments().then(mapInvestorContracts)
            : Promise.all([
                financeApi.borrowerContracts(),
                financeApi.borrowerLoans({ page: 1, limit: 50 }).catch(() => ({ items: [] as ApiLoan[] })),
              ]).then(([records, loans]) => mapBorrowerContracts(records, loans.items ?? [])),
        ]);
        // /mine already groups all contributions from one user into one signature.
        const signingLoans = new Set(agreements.map((agreement) => agreement.loanId));
        const mapped = existing.filter((entry) => !signingLoans.has(entry.loanId));
        for (const agreement of agreements) {
          const { me } = signingProgress(agreement, Date.now());
          if (!me || me.role !== (isInvestor ? 'INVESTOR' : 'BORROWER')) continue;
          mapped.push({
            signing: agreement,
            id: agreement.contractId,
            loanId: agreement.loanId,
            role: isInvestor ? 'investor' : 'borrower',
            contractNumber: agreement.referenceCode,
            purpose: agreement.signers.find((p) => p.role === 'BORROWER')?.displayName ?? agreement.referenceCode,
            scope: 'FUNDED',
            version: agreement.version,
            status: agreement.status,
            amount: isInvestor ? me.amount : agreement.amount,
            termMonths: agreement.termMonths,
            annualInterestRate: agreement.annualInterestRate,
            signatureMethod: me.signatureMethod ?? null,
            signedAt: me.signedAt ?? null,
            createdAt: agreement.generatedAt,
          });
        }

        if (seq !== requestSeqRef.current) return;
        mapped.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        setContracts(mapped);
        hasLoadedRef.current = true;
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        if (fetchMode !== 'silent' || !hasLoadedRef.current) {
          setErrorMessage(apiErrorMessage(err));
        }
      } finally {
        if (seq === requestSeqRef.current && fetchMode !== 'silent') {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [isInvestor],
  );

  useFocusEffect(
    useCallback(() => {
      void loadContracts(hasLoadedRef.current ? 'silent' : 'initial');
    }, [loadContracts]),
  );

  // Refresh the signing action when a pending agreement reaches its deadline.
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout>;
      const updateDeadline = () => {
        const current = Date.now();
        setNow(current);
        let next = Infinity;
        for (const { signing } of contracts) {
          if (signing?.signingStatus !== 'PENDING' || signing.status !== 'PENDING') continue;
          const deadline = Date.parse(signing.deadlineAt);
          if (deadline > current) next = Math.min(next, deadline);
        }
        if (Number.isFinite(next)) {
          timer = setTimeout(updateDeadline, Math.min(next - current, 2_147_483_647));
        }
      };
      updateDeadline();
      return () => clearTimeout(timer);
    }, [contracts]),
  );

  const filteredContracts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return contracts.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (scopeFilter !== 'ALL' && item.scope !== scopeFilter) return false;
      if (query) {
        const hay = `${item.contractNumber} ${item.purpose} ${item.loanId}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [contracts, searchQuery, statusFilter, scopeFilter]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ALL: contracts.length,
      ACTIVE: 0,
      PENDING: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const item of contracts) {
      counts[item.status] += 1;
    }
    return counts;
  }, [contracts]);

  const summary = useMemo(() => {
    let activeOrCompleted = 0;
    const uniqueLoanAmount = new Map<string, number>();

    for (const item of filteredContracts) {
      if (item.status === 'ACTIVE' || item.status === 'COMPLETED') {
        activeOrCompleted += 1;
      }
      const dedupeKey = isInvestor ? item.id : item.loanId;
      if (!uniqueLoanAmount.has(dedupeKey) || item.scope === 'FUNDED') {
        uniqueLoanAmount.set(dedupeKey, item.amount);
      }
    }

    let totalValue = 0;
    for (const amount of uniqueLoanAmount.values()) {
      totalValue += amount;
    }

    return {
      totalCount: filteredContracts.length,
      activeCount: activeOrCompleted,
      totalValue,
    };
  }, [filteredContracts, isInvestor]);

  const activeDropdownCount = (statusFilter !== 'ALL' ? 1 : 0) + (scopeFilter !== 'ALL' ? 1 : 0);
  const hasAnyFilter = activeDropdownCount > 0 || searchQuery.trim().length > 0;

  const filterButtonLabel =
    statusFilter !== 'ALL'
      ? getStatusLabel(statusFilter, isEn)
      : scopeFilter === 'FUNDED'
        ? isEn
          ? 'Final'
          : 'HĐ cuối'
        : scopeFilter === 'APPLICATION'
          ? isEn
            ? 'Offer'
            : 'Đề nghị'
          : isEn
            ? 'Filter'
            : 'Lọc';

  const statusOptions: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'ALL', label: isEn ? 'All statuses' : 'Tất cả trạng thái', count: statusCounts.ALL },
    { key: 'ACTIVE', label: getStatusLabel('ACTIVE', isEn), count: statusCounts.ACTIVE },
    { key: 'PENDING', label: getStatusLabel('PENDING', isEn), count: statusCounts.PENDING },
    { key: 'COMPLETED', label: getStatusLabel('COMPLETED', isEn), count: statusCounts.COMPLETED },
    { key: 'CANCELLED', label: getStatusLabel('CANCELLED', isEn), count: statusCounts.CANCELLED },
  ];

  const scopeOptions: { key: ScopeFilter; label: string }[] = [
    { key: 'ALL', label: isEn ? 'All types' : 'Tất cả loại hợp đồng' },
    { key: 'FUNDED', label: isEn ? 'Final loan agreement' : 'Hợp đồng vay cuối' },
    { key: 'APPLICATION', label: isEn ? 'Loan application offer' : 'Đề nghị vay vốn' },
  ];

  const handleOpenContract = (item: ContractListItem) => {
    if (item.signing) return router.push(signingRoute(item.loanId));
    router.push({
      pathname: '/(app)/loans/contract-viewer',
      params: {
        loanId: item.loanId,
        ...(item.role === 'investor' ? { role: 'investor' } : {}),
        ...(item.scope === 'FUNDED' ? { final: 'true' } : {}),
      },
    } as Href);
  };

  const handleClearFilters = () => {
    setStatusFilter('ALL');
    setScopeFilter('ALL');
    setSearchQuery('');
    setFilterMenuOpen(false);
  };

  const renderContractCard = ({ item }: { item: ContractListItem }) => {
    const progress = item.signing ? signingProgress(item.signing, now) : null;
    const statusStyle = getStatusBadgeTheme(item.status, isDark);
    const monthlyRate = item.annualInterestRate > 0 ? (item.annualInterestRate / 12).toFixed(2) : null;
    const termRateText =
      item.termMonths > 0
        ? monthlyRate
          ? `${item.termMonths} ${isEn ? 'mo' : 'th'} · ${monthlyRate}%`
          : `${item.termMonths} ${isEn ? 'mo' : 'tháng'}`
        : '—';
    const scopeLabel =
      item.scope === 'FUNDED'
        ? isEn
          ? 'Final'
          : 'HĐ cuối'
        : isEn
          ? 'Offer'
          : 'Đề nghị';
    const dateValue = item.signedAt || item.createdAt;
    const dateLabel = item.signedAt
      ? isEn
        ? 'Signed'
        : 'Ngày ký'
      : isEn
        ? 'Created'
        : 'Ngày tạo';

    return (
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.78}
        onPress={() => handleOpenContract(item)}
        style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      >
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardTitleWrap}>
            <AppText numberOfLines={1} style={[styles.contractNumber, { color: theme.foreground }]}>
              {item.contractNumber}
            </AppText>
            <View
              style={[
                styles.scopeBadge,
                { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#EFF6FF' },
              ]}
            >
              <AppText style={[styles.scopeBadgeText, { color: theme.primary }]}>
                {item.version > 1 ? `${scopeLabel} v${item.version}` : scopeLabel}
              </AppText>
            </View>
          </View>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
            ]}
          >
            <AppText style={[styles.statusBadgeText, { color: statusStyle.text }]}>
              {getStatusLabel(item.status, isEn)}
            </AppText>
          </View>
        </View>

        <AppText numberOfLines={1} style={[styles.purposeText, { color: theme.mutedForeground }]}>
          {item.purpose}{item.signing ? ` · ${t('signing.signingProgress')} ${item.signing.signedCount}/${item.signing.totalCount}` : ''}
        </AppText>

        <View style={styles.cardMetricsRow}>
          <View style={styles.cardMetricCol}>
            <AppText style={[styles.metricLabel, { color: theme.mutedForeground }]}>
              {isEn ? 'Amount' : 'Số tiền'}
            </AppText>
            <AppText
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              numberOfLines={1}
              style={[styles.metricValue, { color: theme.foreground }]}
            >
              {formatVnd(item.amount, locale)}
            </AppText>
          </View>

          <View style={styles.cardMetricCol}>
            <AppText style={[styles.metricLabel, { color: theme.mutedForeground }]}>
              {isEn ? 'Term · Rate' : 'Kỳ hạn · Lãi'}
            </AppText>
            <AppText numberOfLines={1} style={[styles.metricValue, { color: theme.foreground }]}>
              {termRateText}
            </AppText>
          </View>

          <View style={styles.cardMetricCol}>
            <AppText style={[styles.metricLabel, { color: theme.mutedForeground }]}>
              {isEn ? 'Signing' : 'Hình thức ký'}
            </AppText>
            <AppText numberOfLines={1} style={[styles.metricValue, { color: theme.foreground }]}>
              {formatSignatureMethod(item.signatureMethod, isEn)}
            </AppText>
          </View>
        </View>

        <View style={[styles.cardFooterRow, { borderTopColor: theme.divider }]}>
          <AppText numberOfLines={1} style={[styles.footerMetaText, { color: theme.mutedForeground }]}>
            {dateValue ? `${dateLabel}: ${formatLocaleDate(dateValue, locale)}` : `${dateLabel}: --`}
          </AppText>
          <View style={styles.viewDetailWrap}>
            <AppText style={[styles.viewDetailText, { color: theme.primary }]}>
              {progress?.canSign ? t('signing.sign') : progress?.pending ? t('signing.viewProgress') : t('finance.loanApplicationReview.viewContract')}
            </AppText>
            <ChevronRight color={theme.primary} size={15} strokeWidth={2.2} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (errorMessage) {
      return (
        <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AlertCircle color={theme.destructive} size={36} strokeWidth={1.8} />
          <AppText style={[styles.stateTitle, { color: theme.foreground }]}>
            {isEn ? 'Unable to load contracts' : 'Không thể tải danh sách hợp đồng'}
          </AppText>
          <AppText style={[styles.stateDescription, { color: theme.mutedForeground }]}>
            {errorMessage}
          </AppText>
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.78}
            onPress={() => void loadContracts('refresh')}
            style={[
              styles.stateButton,
              {
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF',
                borderColor: theme.primary,
              },
            ]}
          >
            <AppText style={[styles.stateButtonText, { color: theme.primary }]}>
              {isEn ? 'Retry' : 'Thử lại'}
            </AppText>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={[styles.stateCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <FileText color={theme.mutedForeground} size={36} strokeWidth={1.7} />
        <AppText style={[styles.stateTitle, { color: theme.foreground }]}>
          {hasAnyFilter
            ? isEn
              ? 'No matching contracts'
              : 'Không tìm thấy hợp đồng phù hợp'
            : isEn
              ? 'No loan contracts yet'
              : 'Chưa có hợp đồng khoản vay nào'}
        </AppText>
        <AppText style={[styles.stateDescription, { color: theme.mutedForeground }]}>
          {hasAnyFilter
            ? isEn
              ? 'Try clearing your search or filter settings.'
              : 'Thử thay đổi từ khóa tìm kiếm hoặc xóa bộ lọc hiện tại.'
            : isEn
              ? 'Your loan agreements and signed offer PDFs will appear here.'
              : 'Các hợp đồng đề nghị vay và hợp đồng khoản vay chính thức sẽ hiển thị tại đây.'}
        </AppText>
        {hasAnyFilter ? (
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.78}
            onPress={handleClearFilters}
            style={[
              styles.stateButton,
              {
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.16)' : '#EFF6FF',
                borderColor: theme.primary,
              },
            ]}
          >
            <AppText style={[styles.stateButtonText, { color: theme.primary }]}>
              {isEn ? 'Clear filters' : 'Xóa bộ lọc'}
            </AppText>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        title={isEn ? 'Contracts & Agreements' : 'Hợp đồng & Thỏa thuận'}
      />

      <View
        style={[
          styles.controlsBlock,
          {
            alignSelf: 'center',
            backgroundColor: theme.background,
            maxWidth: contentMaxWidth,
            paddingHorizontal: horizontalPadding,
            width: '100%',
          },
        ]}
      >
        <View style={styles.searchRow}>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
            ]}
          >
            <Search color={theme.mutedForeground} size={18} strokeWidth={2} />
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setSearchQuery}
              onFocus={() => setFilterMenuOpen(false)}
              placeholder={
                isEn ? 'Search contract code, purpose...' : 'Tìm mã hợp đồng, mục đích vay...'
              }
              placeholderTextColor={theme.placeholder}
              returnKeyType="search"
              style={[styles.searchInput, { color: theme.foreground }]}
              value={searchQuery}
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity
                accessibilityLabel={isEn ? 'Clear search' : 'Xóa tìm kiếm'}
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => setSearchQuery('')}
              >
                <X color={theme.mutedForeground} size={17} strokeWidth={2} />
              </TouchableOpacity>
            ) : null}
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: filterMenuOpen }}
            activeOpacity={0.78}
            onPress={() => setFilterMenuOpen((prev) => !prev)}
            style={[
              styles.filterButton,
              {
                backgroundColor:
                  activeDropdownCount > 0
                    ? isDark
                      ? 'rgba(59, 130, 246, 0.16)'
                      : '#EFF6FF'
                    : theme.surface,
                borderColor: activeDropdownCount > 0 ? theme.primary : theme.border,
              },
            ]}
          >
            <SlidersHorizontal
              color={activeDropdownCount > 0 ? theme.primary : theme.mutedForeground}
              size={14}
              strokeWidth={2}
            />
            <AppText
              numberOfLines={1}
              style={[
                styles.filterButtonText,
                { color: activeDropdownCount > 0 ? theme.primary : theme.foreground },
              ]}
            >
              {filterButtonLabel}
            </AppText>
            {activeDropdownCount > 1 ? (
              <View style={[styles.filterCountBadge, { backgroundColor: theme.primary }]}>
                <AppText style={styles.filterCountBadgeText}>{activeDropdownCount}</AppText>
              </View>
            ) : null}
            {filterMenuOpen ? (
              <ChevronUp
                color={activeDropdownCount > 0 ? theme.primary : theme.mutedForeground}
                size={14}
              />
            ) : (
              <ChevronDown
                color={activeDropdownCount > 0 ? theme.primary : theme.mutedForeground}
                size={14}
              />
            )}
          </TouchableOpacity>
        </View>

        {filterMenuOpen ? (
          <View
            style={[
              styles.dropdown,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.dropdownSectionHeader}>
              <AppText style={[styles.filterSectionLabel, { color: theme.mutedForeground }]}>
                {isEn ? 'Status' : 'Trạng thái'}
              </AppText>
              {activeDropdownCount > 0 ? (
                <TouchableOpacity accessibilityRole="button" onPress={handleClearFilters}>
                  <AppText style={[styles.filterClearText, { color: theme.primary }]}>
                    {isEn ? 'Clear' : 'Xóa lọc'}
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>

            {statusOptions.map((opt) => {
              const selected = statusFilter === opt.key;
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={opt.key}
                  onPress={() => {
                    setStatusFilter(opt.key);
                    setFilterMenuOpen(false);
                  }}
                  style={[styles.dropdownOption, { borderBottomColor: theme.divider }]}
                >
                  <View style={styles.dropdownTitleRow}>
                    <AppText style={[styles.dropdownTitle, { color: theme.foreground }]}>
                      {opt.label}
                    </AppText>
                    <AppText style={[styles.dropdownCount, { color: theme.mutedForeground }]}>
                      ({opt.count})
                    </AppText>
                  </View>
                  {selected ? <Check color={theme.primary} size={17} strokeWidth={2.3} /> : null}
                </TouchableOpacity>
              );
            })}

            <View style={[styles.dropdownSectionHeader, { borderTopColor: theme.divider, borderTopWidth: StyleSheet.hairlineWidth }]}>
              <AppText style={[styles.filterSectionLabel, { color: theme.mutedForeground }]}>
                {isEn ? 'Contract type' : 'Loại hợp đồng'}
              </AppText>
            </View>

            {scopeOptions.map((opt, index) => {
              const selected = scopeFilter === opt.key;
              const isLast = index === scopeOptions.length - 1;
              return (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  key={opt.key}
                  onPress={() => {
                    setScopeFilter(opt.key);
                    setFilterMenuOpen(false);
                  }}
                  style={[
                    styles.dropdownOption,
                    !isLast && { borderBottomColor: theme.divider },
                    isLast && styles.dropdownOptionLast,
                  ]}
                >
                  <AppText style={[styles.dropdownTitle, { color: theme.foreground }]}>
                    {opt.label}
                  </AppText>
                  {selected ? <Check color={theme.primary} size={17} strokeWidth={2.3} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {!loading && contracts.length > 0 ? (
          <View
            style={[
              styles.summaryStrip,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.summaryCol}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {isEn ? 'Total' : 'Tổng số'}
              </AppText>
              <AppText numberOfLines={1} style={[styles.summaryValue, { color: theme.foreground }]}>
                {summary.totalCount}
              </AppText>
            </View>

            <View style={[styles.summaryCol, styles.summaryColDivider, { borderLeftColor: theme.divider }]}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {isEn ? 'Active' : 'Hiệu lực'}
              </AppText>
              <AppText
                numberOfLines={1}
                style={[styles.summaryValue, { color: isDark ? '#4ADE80' : '#15803D' }]}
              >
                {summary.activeCount}
              </AppText>
            </View>

            <View style={[styles.summaryCol, styles.summaryColDivider, { borderLeftColor: theme.divider }]}>
              <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                {isEn ? 'Total value' : 'Tổng giá trị'}
              </AppText>
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                numberOfLines={1}
                style={[styles.summaryValue, { color: theme.primary }]}
              >
                {formatVnd(summary.totalValue, locale)}
              </AppText>
            </View>
          </View>
        ) : null}
      </View>

      {loading && contracts.length === 0 ? (
        <View
          style={[
            styles.skeletonWrap,
            {
              alignSelf: 'center',
              maxWidth: contentMaxWidth,
              paddingHorizontal: horizontalPadding,
              width: '100%',
            },
          ]}
        >
          {SKELETON_ROWS.map((row) => (
            <View
              key={row}
              style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Skeleton borderRadius={4} height={18} width="55%" />
              <Skeleton borderRadius={6} height={30} width="100%" />
              <Skeleton borderRadius={4} height={15} width="70%" />
            </View>
          ))}
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={[
            styles.listContent,
            {
              alignSelf: 'center',
              maxWidth: contentMaxWidth,
              paddingHorizontal: horizontalPadding,
              width: '100%',
            },
          ]}
          data={filteredContracts}
          keyExtractor={(item) => item.id}
          onScrollBeginDrag={() => setFilterMenuOpen(false)}
          refreshControl={
            <RefreshControl
              colors={[theme.primary]}
              onRefresh={() => void loadContracts('refresh')}
              progressBackgroundColor={theme.surface}
              refreshing={refreshing}
              tintColor={theme.primary}
            />
          }
          renderItem={renderContractCard}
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
  controlsBlock: {
    paddingTop: 4,
    paddingBottom: 0,
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  filterButton: {
    height: 44,
    maxWidth: 152,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  filterButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    flexShrink: 1,
  },
  filterCountBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterCountBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  dropdown: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  dropdownSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 4,
  },
  filterSectionLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  filterClearText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  dropdownOptionLast: {
    borderBottomWidth: 0,
  },
  dropdownTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dropdownTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  dropdownCount: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  summaryStrip: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  summaryColDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  summaryLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  summaryValue: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  skeletonWrap: {
    paddingTop: 8,
    gap: 8,
  },
  listContent: {
    paddingTop: 8,
    paddingBottom: 8,
    gap: 8,
    flexGrow: 1,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  contractNumber: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    flexShrink: 1,
  },
  scopeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  scopeBadgeText: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusBadgeText: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
  },
  purposeText: {
    fontSize: 13,
    lineHeight: 17,
    marginTop: -4,
  },
  cardMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardMetricCol: {
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    fontSize: 11.5,
    lineHeight: 15,
  },
  metricValue: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  footerMetaText: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
  },
  viewDetailWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewDetailText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
  },
  stateCard: {
    marginTop: 4,
    padding: 20,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 8,
  },
  stateTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  stateDescription: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  stateButton: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stateButtonText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
