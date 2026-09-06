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
  CheckCircle,
  ChevronDown,
  Clock,
  Eye,
  Plus,
  ShieldCheck,
  Tag,
  TrendingUp,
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
  apiErrorMessage,
  financeApi,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

const PAGE_SIZE = 5;

// Định dạng tiền tệ đầy đủ (50.000.000 đ)
function formatFullAmount(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

// Ước tính thanh toán góp hàng tháng (4.791.667 đ)
function calcMonthlyEstimate(amount: number, termMonths: number, annualRate: number): string {
  const months = termMonths > 0 ? termMonths : 1;
  const principalMonthly = amount / months;
  const interestMonthly = amount * ((annualRate || 15) / 100 / 12);
  const total = Math.round(principalMonthly + interestMonthly);
  return `~${total.toLocaleString('vi-VN')} đ`;
}

export function getVietnameseStatus(status: string) {
  switch (status) {
    case 'DRAFT': return 'Bản nháp';
    case 'SUBMITTED': return 'Đã nộp hồ sơ';
    case 'CREDIT_ASSESSMENT': return 'Đang đánh giá';
    case 'APPROVED': return 'Đã phê duyệt';
    case 'REJECTED': return 'Bị từ chối';
    case 'FUNDING': return 'Đang gọi vốn';
    case 'FUNDED': return 'Đã đủ vốn';
    case 'ACTIVE': return 'Đang trả nợ';
    case 'OVERDUE': return 'Quá hạn';
    case 'REPAID':
    case 'CLOSED': return 'Đã tất toán';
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
    case 'OVERDUE':
    case 'REJECTED':
      return {
        bg: '#EF444418',
        border: '#EF444435',
        color: '#EF4444',
        icon: AlertCircle,
      };
    case 'DRAFT':
    case 'SUBMITTED':
    case 'CREDIT_ASSESSMENT':
      return {
        bg: '#F59E0B18',
        border: '#F59E0B35',
        color: '#F59E0B',
        icon: Clock,
      };
    case 'REPAID':
    case 'CLOSED':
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

// Lấy thông tin AI Credit Scoring (xác suất vỡ nợ, hạng tín nhiệm)
function getAiScoringDetails(loan: ApiLoan) {
  let defaultProb = 12;
  if (loan.aiProbabilityOfDefault !== null && loan.aiProbabilityOfDefault !== undefined) {
    const val = Number(loan.aiProbabilityOfDefault);
    defaultProb = val <= 1 ? Math.round(val * 100) : Math.round(val);
  } else if (loan.aiRiskScore) {
    defaultProb = Math.max(5, Math.min(45, Math.round((850 - loan.aiRiskScore) / 12)));
  }

  let grade = 'D';
  let label = 'Ổn định';
  let tone = '#0284C7';

  const riskLevel = String(loan.aiRiskLevel || '').toUpperCase();
  const score = loan.aiRiskScore ?? 0;

  if (riskLevel === 'A' || score >= 720 || defaultProb < 15) {
    grade = 'A';
    label = 'Rủi ro thấp';
    tone = '#10B981';
  } else if (riskLevel === 'B' || score >= 620 || defaultProb < 25) {
    grade = 'B';
    label = 'Rủi ro vừa';
    tone = '#F59E0B';
  } else if (riskLevel === 'C' || defaultProb >= 25) {
    grade = 'C';
    label = 'Lợi nhuận cao';
    tone = '#EF4444';
  } else {
    grade = 'D';
    label = 'Ổn định';
    tone = '#8B5CF6';
  }

  return { defaultProb, grade, label, tone, score };
}

type SortOption = 'NEWEST' | 'AMOUNT_DESC' | 'AMOUNT_ASC' | 'RATE_DESC';

type InvestmentFilter = 'ALL' | 'INVESTED' | 'NOT_INVESTED';

// Đã được đầu tư: có fundedAmount > 0 hoặc trạng thái đã gọi vốn / đang trả nợ / tất toán
function isLoanInvested(loan: ApiLoan): boolean {
  const funded = Number(loan.fundedAmount || 0);
  if (funded > 0) return true;
  if (['FUNDED', 'ACTIVE', 'REPAID', 'CLOSED'].includes(loan.status)) return true;
  return false;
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

  // Lọc và sắp xếp danh sách
  const displayLoans = useMemo(() => {
    let list = [...items];

    // Lọc theo trạng thái đầu tư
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
        return 'Khoản vay lớn nhất';
      case 'AMOUNT_ASC':
        return 'Khoản vay nhỏ nhất';
      case 'RATE_DESC':
        return 'Lãi suất cao nhất';
      case 'NEWEST':
      default:
        return 'Mới nhất';
    }
  };

  const renderLoanCard = ({ item: loan }: { item: ApiLoan }) => {
    const amount = Number(loan.amount) || 0;
    const funded = Number(loan.fundedAmount) || 0;
    const termMonths = loan.termMonths || 12;
    const annualRate = Number(loan.annualInterestRate) || 15;
    const monthlyRate = (annualRate / 12).toFixed(2);
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;

    const { defaultProb, grade, label: riskLabel, tone, score } = getAiScoringDetails(loan);
    const statusBadge = getStatusBadge(loan.status);
    const StatusIcon = statusBadge.icon;

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => router.push(`/loans/${loan.id}`)}
        style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      >
        {/* Hàng 1: Mục đích vay & Trạng thái hồ sơ */}
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
              {loan.loanProductName ? loan.loanProductName.toUpperCase() : 'MỤC ĐÍCH VAY'}
            </AppText>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.purpose || 'Khoản vay tiêu dùng'}
            </AppText>
            <View style={styles.borrowerRow}>
              <Tag color={theme.mutedForeground} size={10} />
              <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                Mã: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{loanCode}</AppText>
              </AppText>
            </View>
          </View>

          {/* Badge trạng thái */}
          <View style={[styles.statusBadge, { backgroundColor: statusBadge.bg, borderColor: statusBadge.border }]}>
            <StatusIcon color={statusBadge.color} size={10} />
            <AppText style={[styles.statusText, { color: statusBadge.color }]}>
              {getVietnameseStatus(loan.status)}
            </AppText>
          </View>
        </View>

        {/* Hàng 2: 4 cột thông số đồng đều (Khoản vay, Lãi suất, Kỳ hạn, Hàng tháng) */}
        <View style={styles.statsRow}>
          <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN VAY</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {formatFullAmount(amount)}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
            <AppText style={[styles.statValue, { color: theme.primary }]}>
              {monthlyRate}%<AppText style={[styles.rateSub, { color: theme.mutedForeground }]}>/tháng</AppText>
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} tháng
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>HÀNG THÁNG</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {calcMonthlyEstimate(amount, termMonths, annualRate)}
            </AppText>
          </View>
        </View>

        {/* Hàng 3: Khung AI Credit Scoring */}
        <View style={[styles.aiScoreBox, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}18` }]}>
          <View style={{ flex: 1 }}>
            <AppText style={[styles.aiPdText, { color: theme.foreground }]}>
              {score > 0
                ? `Điểm tín dụng: ${score} điểm`
                : `Xác suất rủi ro: ${defaultProb}%`}
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              Hạng {grade} ({riskLabel})
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={10} />
          </View>
        </View>

        {/* Hàng 4: Tiến độ gọi vốn hoặc Tiến độ khoản vay */}
        {loan.status === 'FUNDING' ? (
          <View style={styles.progressSection}>
            <View style={styles.progressTextRow}>
              <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>Tiến độ huy động vốn</AppText>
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
            <AppText style={{ fontSize: 9, color: theme.mutedForeground, marginTop: 3, textAlign: 'right' }}>
              Đã huy động {formatVnd(funded)} / {formatVnd(amount)}
            </AppText>
          </View>
        ) : loan.status === 'ACTIVE' ? (
          <View style={styles.progressSection}>
            <View style={styles.progressTextRow}>
              <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>Tình trạng trả nợ</AppText>
              <AppText style={[styles.progressPercent, { color: theme.success }]}>Đang thanh toán đúng hạn</AppText>
            </View>
            {loan.outstandingPrincipal ? (
              <AppText style={{ fontSize: 9.5, color: theme.mutedForeground, marginTop: 2 }}>
                Dư nợ gốc còn lại: <AppText style={{ fontWeight: '600', color: theme.foreground }}>{formatVnd(Number(loan.outstandingPrincipal))}</AppText>
              </AppText>
            ) : null}
          </View>
        ) : null}

        {/* Hàng 5: Footer & Nút Chi tiết */}
        <View style={[styles.cardFooter, { borderTopColor: `${theme.border}60` }]}>
          <AppText numberOfLines={1} style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            {loan.createdAt ? `Tạo ngày ${new Date(loan.createdAt).toLocaleDateString('vi-VN')}` : `Mã ${loanCode}`}
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push(`/loans/${loan.id}`)}
            style={[styles.actionButton, { backgroundColor: theme.primary }]}
          >
            <Eye color="#FFFFFF" size={11.5} />
            <AppText numberOfLines={1} style={styles.actionButtonText}>
              CHI TIẾT
            </AppText>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient đồng bộ hệ thống */}
      <GradientHeader
        subtitle="Quản lý và theo dõi các khoản vay của bạn"
        title="Khoản vay của tôi"
        onBack={showBack ? () => router.push('/home') : undefined}
      />

      {/* Toolbar bộ lọc & thống kê */}
      <View style={[styles.filterBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View style={styles.countBadge}>
          <View style={[styles.countDot, { backgroundColor: theme.primary }]} />
          <AppText style={[styles.loanCountText, { color: theme.foreground }]}>
            {displayLoans.length} khoản vay {totalPages > 1 ? `(Trang ${currentPage}/${totalPages})` : ''}
          </AppText>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/loans/apply')}
            style={[styles.applyPill, { backgroundColor: `${theme.primary}15`, borderColor: `${theme.primary}30` }]}
          >
            <Plus color={theme.primary} size={11} />
            <AppText style={[styles.applyText, { color: theme.primary }]}>Đăng ký vay</AppText>
          </TouchableOpacity>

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
      </View>

      {/* Thanh Filter Chips Trạng thái đầu tư */}
      <View style={[styles.filterChipsRow, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <ScrollView
          contentContainerStyle={styles.filterChipsContent}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {[
            { key: 'ALL' as InvestmentFilter, label: 'Tất cả', count: counts.all },
            { key: 'INVESTED' as InvestmentFilter, label: 'Đã được đầu tư', count: counts.invested, icon: CheckCircle },
            { key: 'NOT_INVESTED' as InvestmentFilter, label: 'Chưa đầu tư', count: counts.notInvested, icon: Clock },
          ].map((tab) => {
            const isSelected = investmentFilter === tab.key;
            const IconComponent = tab.icon;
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
                {IconComponent ? (
                  <IconComponent
                    color={isSelected ? '#FFFFFF' : theme.mutedForeground}
                    size={11}
                  />
                ) : null}
                <AppText
                  style={[
                    styles.filterChipText,
                    { color: isSelected ? '#FFFFFF' : theme.foreground },
                    isSelected && { fontWeight: '700' },
                  ]}
                >
                  {tab.label}
                </AppText>
                <View
                  style={[
                    styles.filterChipCountBadge,
                    {
                      backgroundColor: isSelected ? 'rgba(255,255,255,0.25)' : `${theme.border}70`,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.filterChipCountText,
                      { color: isSelected ? '#FFFFFF' : theme.mutedForeground },
                      isSelected && { fontWeight: '700' },
                    ]}
                  >
                    {tab.count}
                  </AppText>
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Danh sách khoản vay */}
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

      {/* Modal chọn sắp xếp */}
      <Modal
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
        transparent
        visible={sortModalVisible}
      >
        <Pressable onPress={() => setSortModalVisible(false)} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <AppText style={{ fontSize: 14, fontWeight: '700', marginBottom: 8 }}>Sắp xếp khoản vay</AppText>

            {[
              { key: 'NEWEST' as SortOption, label: 'Mới nhất' },
              { key: 'AMOUNT_DESC' as SortOption, label: 'Khoản vay lớn nhất' },
              { key: 'AMOUNT_ASC' as SortOption, label: 'Khoản vay nhỏ nhất' },
              { key: 'RATE_DESC' as SortOption, label: 'Lãi suất cao nhất' },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  setSortOption(opt.key);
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
  filterChipsRow: {
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterChipsContent: {
    paddingHorizontal: 12,
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '500',
  },
  filterChipCountBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
    minWidth: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipCountText: {
    fontSize: 9.5,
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
  applyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  applyText: {
    fontSize: 10,
    fontWeight: '700',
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
    paddingBottom: 72,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },

  /* Card Styles */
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
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  rateSub: {
    fontSize: 9,
    fontWeight: '500',
  },

  /* Stats Row */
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

  /* AI Score Box */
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

  /* Progress Section */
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

  /* Card Footer */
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
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 12,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  sortOptionRow: {
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginVertical: 1,
  },
});
