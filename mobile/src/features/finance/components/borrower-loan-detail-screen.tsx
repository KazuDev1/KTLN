import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Activity,
  AlertCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  FileCheck,
  FileText,
  Landmark,
  Milestone,
  ReceiptText,
  RefreshCw,
  Repeat2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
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
  apiErrorMessage,
  financeApi,
  type ApiLoanDetail,
} from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { getVietnameseStatus } from './my-loans-screen';
import { useTheme } from '@/hooks/use-theme';

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('vi-VN');
}

function formatProbability(value?: number | null) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'Chưa có dữ liệu';
  return `${(Number(value) * 100).toFixed(1)}%`;
}

function formatRate(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  const rate = Number(value);
  return Number.isFinite(rate) ? `${rate}%/năm` : '—';
}

function formatTerm(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('month')) return 'Hàng tháng';
  if (normalized.includes('week')) return 'Hàng tuần';
  if (normalized.includes('day')) return 'Hàng ngày';
  return value;
}

function formatMethod(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('equal')) return 'Trả đều (Gốc & Lãi)';
  if (normalized.includes('flat')) return 'Lãi phẳng cố định';
  if (normalized.includes('declining') || normalized.includes('equal_principal')) return 'Dư nợ giảm dần';
  return value.replace(/_/g, ' ');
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
        icon: CheckCircle2,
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
        icon: CheckCircle2,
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

export function BorrowerLoanDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const loanId = Array.isArray(id) ? id[0] : id;

  const [loan, setLoan] = useState<ApiLoanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const generationRef = useRef(0);

  const fetchLoan = useCallback(async (isRefresh = false) => {
    if (!loanId) {
      setError(new Error('LOAN_ID_REQUIRED'));
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const gen = ++generationRef.current;
    if (!isRefresh) setLoading(true);
    setError(null);

    try {
      const [data] = await Promise.all([
        financeApi.borrowerLoanDetail(loanId),
        isRefresh ? new Promise((resolve) => setTimeout(resolve, 400)) : Promise.resolve(),
      ]);
      if (gen !== generationRef.current) return;
      setLoan(data);
    } catch (err) {
      if (gen === generationRef.current && !isRefresh) {
        setError(err);
      }
    } finally {
      if (gen === generationRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [loanId]);

  useEffect(() => {
    void fetchLoan();
  }, [fetchLoan]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchLoan(true);
  }, [fetchLoan]);

  if (loading && !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.push('/(app)/(tabs)/loans')}
          subtitle="Đang tải dữ liệu hồ sơ..."
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 12.5 }}>
            Đang tải thông tin khoản vay...
          </AppText>
        </View>
      </View>
    );
  }

  if (error && !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.push('/(app)/(tabs)/loans')}
          subtitle="Gặp sự cố kết nối"
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={40} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 12 }}>
            Không thể tải thông tin khoản vay
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void fetchLoan()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color="#FFFFFF" size={13} />
            <AppText style={styles.retryBtnText}>Thử lại</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.push('/(app)/(tabs)/loans')}
          subtitle="Không tìm thấy hồ sơ"
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <FileText color={theme.mutedForeground} size={40} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 12 }}>
            Khoản vay không tồn tại
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
            Hồ sơ vay này không tồn tại hoặc đã được chuyển giao lưu trữ.
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/(app)/(tabs)/loans')}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <AppText style={styles.retryBtnText}>Quay lại danh sách</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const amount = Number(loan.amount) || 0;
  const funded = Number(loan.fundedAmount || 0);
  const annualRate = Number(loan.annualInterestRate) || 15;
  const termMonths = loan.termMonths || 12;
  const currency = loan.currency || 'VND';
  const preview = loan.acceptedRepaymentPreview;
  const updatedAt = loan.updatedAt || loan.createdAt;
  const hasOutstanding = loan.outstandingPrincipal !== undefined && loan.outstandingPrincipal !== null;
  const outstandingAmount = Number(loan.outstandingPrincipal || 0);
  const fundingProgress = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
  const fundedContractIsSigned = loan.fundedContractStatus === 'ACTIVE';
  const hasBottomActions =
    loan.status === 'SUBMITTED' ||
    ['ACTIVE', 'OVERDUE', 'REPAID', 'CLOSED'].includes(loan.status) ||
    loan.status === 'FUNDED';

  // Tính ước tính thanh toán góp hàng tháng
  const monthlyEstimate = preview?.installments?.[0]?.total
    ? Number(preview.installments[0].total)
    : Math.round((amount / termMonths) + (amount * (annualRate / 100 / 12)));

  const totalInterestEstimate = preview?.totalInterest !== undefined
    ? Number(preview.totalInterest)
    : Math.round(amount * (annualRate / 100 / 12) * termMonths);

  const totalRepaymentEstimate = preview?.totalRepayment !== undefined
    ? Number(preview.totalRepayment)
    : amount + totalInterestEstimate;

  const statusBadge = getStatusBadge(loan.status);
  const StatusIcon = statusBadge.icon;
  const aiInfo = getAiScoringDetails(loan);
  const loanCode = loan.referenceCode || (loan.id ? `#${loan.id.slice(-4).toUpperCase()}` : '#0000');

  // Cấu hình 5 chặng hành trình hồ sơ
  const isRejected = loan.status === 'REJECTED';
  const stages = [
    {
      key: 'SUBMIT',
      title: 'Đăng ký & Nộp hồ sơ',
      desc: 'Hồ sơ đã được gửi thành công',
      date: formatDate(loan.createdAt || loan.submittedAt),
      status: 'DONE',
    },
    {
      key: 'ASSESS',
      title: 'Thẩm định tín dụng & AI',
      desc: isRejected
        ? 'Hồ sơ không qua thẩm định'
        : ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'Đang chấm điểm rủi ro và xác thực'
          : `Đã thẩm định · ${aiInfo.label}`,
      date: formatDate(loan.submittedAt || loan.createdAt),
      status: isRejected
        ? 'REJECTED'
        : ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'CURRENT'
          : 'DONE',
    },
    {
      key: 'FUND',
      title: 'Phê duyệt & Gọi vốn',
      desc: isRejected
        ? 'Không mở huy động vốn'
        : ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'Chờ phê duyệt hồ sơ'
          : loan.status === 'FUNDING'
            ? `Đang huy động (${fundingProgress}%)`
            : 'Đã hoàn tất huy động vốn 100%',
      date: formatDate(loan.approvedAt),
      status: isRejected
        ? 'CANCELLED'
        : ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'PENDING'
          : loan.status === 'FUNDING'
            ? 'CURRENT'
            : 'DONE',
    },
    {
      key: 'DISBURSE',
      title: 'Ký hợp đồng & Giải ngân',
      desc: ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT', 'FUNDING'].includes(loan.status)
        ? 'Chờ đủ vốn và kích hoạt hợp đồng'
        : loan.status === 'FUNDED'
          ? 'Đã đủ vốn · Chờ người vay ký'
          : 'Tiền đã giải ngân vào tài khoản',
      date: formatDate(loan.actualDisbursementDate || loan.expectedDisbursementDate),
      status: ['DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT', 'FUNDING'].includes(loan.status)
        ? 'PENDING'
        : loan.status === 'FUNDED'
          ? 'CURRENT'
          : 'DONE',
    },
    {
      key: 'REPAY',
      title: 'Trả nợ & Tất toán',
      desc: ['REPAID', 'CLOSED'].includes(loan.status)
        ? 'Đã tất toán toàn bộ khoản vay ✓'
        : loan.status === 'ACTIVE'
          ? `Đang trả nợ · Dư nợ: ${formatVnd(outstandingAmount || amount)}`
          : loan.status === 'OVERDUE'
            ? 'Khoản vay đang có kỳ hạn quá hạn'
            : 'Theo lịch trình sau giải ngân',
      date: formatDate(loan.settledAt),
      status: ['REPAID', 'CLOSED'].includes(loan.status)
        ? 'DONE'
        : ['ACTIVE', 'OVERDUE'].includes(loan.status)
          ? 'CURRENT'
          : 'PENDING',
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient cố định ở trên cùng (giống trong ảnh mẫu) */}
      <GradientHeader
        onBack={() => router.push('/(app)/(tabs)/loans')}
        subtitle={`Mã hồ sơ: ${loanCode} · Cập nhật ${formatDate(updatedAt)}`}
        title="Chi tiết khoản vay"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: hasBottomActions ? 110 : 36 },
        ]}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={onRefresh}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={refreshing}
            tintColor="transparent"
          />
        }
      >
        {/* Khoảng trắng + spinner mở rộng/thu gọn êm dịu 0 -> 52px, loại bỏ hoàn toàn giật khựng layout */}
        <SmoothRefreshHeader refreshing={refreshing} />

        <View style={styles.cardContainer}>
          {/* ==================================================== */}
          {/* CARD 1: HERO OVERVIEW CARD                           */}
          {/* ==================================================== */}
          <View style={[styles.heroCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {/* Top Row: Icon + Tên gói + Status Badge */}
            <View style={styles.heroTopRow}>
              <View style={[styles.heroIconBox, { backgroundColor: `${theme.primary}15` }]}>
                <Landmark color={theme.primary} size={16} />
              </View>
              <View style={{ flex: 1, marginRight: 8 }}>
                <AppText numberOfLines={1} style={[styles.heroTitle, { color: theme.foreground }]}>
                  {loan.purpose || loan.loanProductName || 'Khoản vay tiêu dùng'}
                </AppText>
                <AppText style={[styles.heroSubTitle, { color: theme.mutedForeground }]}>
                  {loan.loanProductName || `Gói vay P2P #${loan.loanProductId}`}
                </AppText>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: statusBadge.bg, borderColor: statusBadge.border },
                ]}
              >
                <StatusIcon color={statusBadge.color} size={11} />
                <AppText style={[styles.statusBadgeText, { color: statusBadge.color }]}>
                  {getVietnameseStatus(loan.status)}
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}60` }]} />

            {/* Khối số tiền chính */}
            <View style={styles.amountDisplaySection}>
              <AppText style={[styles.amountLabel, { color: theme.mutedForeground }]}>
                {hasOutstanding && outstandingAmount > 0 ? 'DƯ NỢ GỐC HIỆN TẠI' : 'SỐ TIỀN VAY GỐC'}
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(hasOutstanding && outstandingAmount > 0 ? outstandingAmount : amount)}
              </AppText>
              {hasOutstanding && outstandingAmount > 0 ? (
                <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
                  Số tiền giải ngân ban đầu: {formatVnd(amount)}
                </AppText>
              ) : null}
            </View>

            {/* Thanh 4 chỉ số tài chính */}
            <View style={[styles.metricsStrip, { backgroundColor: theme.input, borderColor: theme.border }]}>
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                <AppText style={[styles.metricVal, { color: '#F59E0B' }]}>
                  {annualRate}%/năm
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {termMonths} tháng
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: theme.border }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>GÓP MỖI KỲ</AppText>
                <AppText style={[styles.metricVal, { color: theme.primary }]}>
                  ~{formatVnd(monthlyEstimate)}
                </AppText>
              </View>
            </View>

            {/* Tiến độ huy động vốn (nếu đang ở giai đoạn gọi vốn hoặc đã cấp phép) */}
            {['FUNDING', 'APPROVED', 'FUNDED'].includes(loan.status) ? (
              <View style={[styles.fundingSection, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}20` }]}>
                <View style={styles.fundingHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Zap color={theme.primary} size={12} fill={theme.primary} />
                    <AppText style={[styles.fundingLabel, { color: theme.foreground }]}>
                      Tiến độ huy động vốn P2P
                    </AppText>
                  </View>
                  <AppText style={[styles.fundingPercentText, { color: theme.primary }]}>
                    {fundingProgress}%
                  </AppText>
                </View>

                <View style={[styles.progressBarTrack, { backgroundColor: `${theme.border}80` }]}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${Math.max(4, fundingProgress)}%`, backgroundColor: theme.primary },
                    ]}
                  />
                </View>

                <View style={styles.fundingSubRow}>
                  <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                    Đã huy động: <AppText style={{ fontWeight: '700', color: theme.foreground }}>{formatVnd(funded)}</AppText>
                  </AppText>
                  <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                    Mục tiêu: {formatVnd(amount)}
                  </AppText>
                </View>
              </View>
            ) : null}
          </View>

          {/* ==================================================== */}
          {/* CARD 2: AI CREDIT SCORING & ĐÁNH GIÁ TÍN DỤNG        */}
          {/* ==================================================== */}
          <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: `${aiInfo.tone}15` }]}>
                <Sparkles color={aiInfo.tone} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                  Đánh giá tín dụng AI
                </AppText>
                <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                  Mô hình xếp hạng rủi ro tự động
                </AppText>
              </View>

              <View style={[styles.gradeBadge, { backgroundColor: `${aiInfo.tone}18`, borderColor: `${aiInfo.tone}40` }]}>
                <AppText style={[styles.gradeText, { color: aiInfo.tone }]}>
                  {aiInfo.riskLevel ?? '—'}
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}60` }]} />

            <View style={styles.aiStatsGrid}>
              {aiInfo.score !== null ? (
                <View style={[styles.aiStatItem, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>ĐIỂM AI</AppText>
                  <AppText style={[styles.aiStatValue, { color: aiInfo.tone }]}>
                    {aiInfo.score}
                  </AppText>
                </View>
              ) : null}

              <View style={[styles.aiStatItem, { backgroundColor: theme.input, borderColor: theme.border }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>XÁC SUẤT VỠ NỢ</AppText>
                <AppText style={[styles.aiStatValue, { color: theme.foreground }]}>
                  {formatProbability(aiInfo.defaultProbability)}
                </AppText>
              </View>

              <View style={[styles.aiStatItem, { backgroundColor: theme.input, borderColor: theme.border }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỨC RỦI RO</AppText>
                <AppText style={[styles.aiStatValue, { color: aiInfo.tone }]}>
                  {aiInfo.label}
                </AppText>
              </View>
            </View>

            {aiInfo.borrowerDescription ? (
              <View style={[styles.aiNoteBox, { backgroundColor: `${theme.primary}08` }]}>
                <ShieldCheck color={theme.primary} size={13} />
                <AppText style={[styles.aiNoteText, { color: theme.foreground }]}>
                  {aiInfo.borrowerDescription}
                </AppText>
              </View>
            ) : null}

            {aiInfo.status && aiInfo.status !== 'COMPLETED' ? (
              <AppText style={[styles.aiNoteText, { color: theme.mutedForeground, marginTop: 8 }]}>
                Trạng thái: {aiInfo.label}
              </AppText>
            ) : null}

            {aiInfo.assessedAt ? (
              <AppText style={[styles.aiNoteText, { color: theme.mutedForeground, marginTop: 8 }]}>
                Đánh giá ngày: {formatDate(aiInfo.assessedAt)}
              </AppText>
            ) : null}
          </View>

          {/* ==================================================== */}
          {/* CARD 3: KẾ HOẠCH TRẢ GÓP & DỰ TOÁN TÀI CHÍNH        */}
          {/* ==================================================== */}
          <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: `${theme.primary}15` }]}>
                <ReceiptText color={theme.primary} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                  Dự toán thanh toán trả góp
                </AppText>
                <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                  Chi tiết các khoản thanh toán định kỳ
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}60` }]} />

            {/* Highlight Banner: Góp định kỳ */}
            <View style={[styles.monthlyBanner, { backgroundColor: `${theme.primary}12`, borderColor: `${theme.primary}30` }]}>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.monthlyBannerLabel, { color: theme.mutedForeground }]}>
                  Số tiền thanh toán mỗi kỳ
                </AppText>
                <AppText style={[styles.monthlyBannerValue, { color: theme.primary }]}>
                  ~{formatVnd(monthlyEstimate)} / tháng
                </AppText>
              </View>
              <Coins color={theme.primary} size={22} />
            </View>

            {/* 3 Khối thống kê: Gốc - Lãi - Phí */}
            <View style={styles.costBreakdownRow}>
              <View style={[styles.costBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TIỀN GỐC</AppText>
                <AppText style={[styles.costVal, { color: theme.foreground }]}>
                  {formatVnd(preview?.totalPrincipal || amount)}
                </AppText>
              </View>

              <View style={[styles.costBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TỔNG TIỀN LÃI</AppText>
                <AppText style={[styles.costVal, { color: '#F59E0B' }]}>
                  +{formatVnd(totalInterestEstimate)}
                </AppText>
              </View>

              <View style={[styles.costBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>PHÍ NỀN TẢNG</AppText>
                <AppText style={[styles.costVal, { color: theme.mutedForeground }]}>
                  {formatVnd(Number(loan.acceptedPlatformFee || preview?.totalFees || preview?.platformFee || 0))}
                </AppText>
              </View>
            </View>

            {/* Bảng chi tiết điều khoản */}
            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng số tiền phải trả:</AppText>
                <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                  {formatVnd(totalRepaymentEstimate)}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Chu kỳ trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatTerm(loan.productRepaymentFrequencyType)}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương pháp tính lãi:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatMethod(loan.productInterestType)}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương thức trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatMethod(loan.productAmortizationType)}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Số kỳ thanh toán:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {preview?.installments?.length || loan.expectedNumberOfRepayments || termMonths} kỳ
                </AppText>
              </View>
            </View>
          </View>

          {/* ==================================================== */}
          {/* CARD 4: HÀNH TRÌNH VÒNG ĐỜI HỒ SƠ (TIMELINE STEPPER) */}
          {/* ==================================================== */}
          <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: `${theme.primary}15` }]}>
                <Milestone color={theme.primary} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                  Hành trình khoản vay
                </AppText>
                <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                  Tiến độ xử lý hồ sơ thực tế
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}60` }]} />

            <View style={styles.timelineContainer}>
              {stages.map((stage, idx) => {
                const isLast = idx === stages.length - 1;
                const isDone = stage.status === 'DONE';
                const isCurrent = stage.status === 'CURRENT';
                const isRejectedStage = stage.status === 'REJECTED';

                return (
                  <View key={stage.key} style={styles.timelineItem}>
                    {/* Cột mốc (Indicator + Line) */}
                    <View style={styles.timelineColLeft}>
                      <View
                        style={[
                          styles.timelineNode,
                          isDone && { backgroundColor: '#10B981', borderColor: '#10B981' },
                          isCurrent && { backgroundColor: theme.primary, borderColor: `${theme.primary}50` },
                          isRejectedStage && { backgroundColor: '#EF4444', borderColor: '#EF4444' },
                          stage.status === 'PENDING' && { backgroundColor: theme.input, borderColor: theme.border },
                          stage.status === 'CANCELLED' && { backgroundColor: theme.border, borderColor: theme.border },
                        ]}
                      >
                        {isDone ? (
                          <CheckCircle2 color="#FFFFFF" size={12} />
                        ) : isRejectedStage ? (
                          <X color="#FFFFFF" size={12} />
                        ) : isCurrent ? (
                          <View style={styles.pulsingCenterDot} />
                        ) : (
                          <View style={[styles.pendingCenterDot, { backgroundColor: theme.mutedForeground }]} />
                        )}
                      </View>

                      {!isLast ? (
                        <View
                          style={[
                            styles.timelineLine,
                            { backgroundColor: isDone ? '#10B981' : `${theme.border}80` },
                          ]}
                        />
                      ) : null}
                    </View>

                    {/* Cột thông tin mốc */}
                    <View style={styles.timelineColRight}>
                      <View style={styles.timelineTitleRow}>
                        <AppText
                          style={[
                            styles.timelineTitle,
                            { color: isCurrent ? theme.primary : theme.foreground },
                            (isDone || isCurrent) && { fontWeight: '700' },
                          ]}
                        >
                          {stage.title}
                        </AppText>
                        {stage.date && stage.date !== '—' ? (
                          <AppText style={[styles.timelineDate, { color: theme.mutedForeground }]}>
                            {stage.date}
                          </AppText>
                        ) : null}
                      </View>
                      <AppText style={[styles.timelineDesc, { color: theme.mutedForeground }]}>
                        {stage.desc}
                      </AppText>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* ==================================================== */}
          {/* CARD 5: THÔNG TIN HỒ SƠ & PHÁP LÝ                   */}
          {/* ==================================================== */}
          <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeader}>
              <View style={[styles.sectionIconBox, { backgroundColor: '#8B5CF618' }]}>
                <FileText color="#8B5CF6" size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                  Thông tin hồ sơ & Pháp lý
                </AppText>
                <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                  Hồ sơ và tiêu chuẩn thẩm định
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}60` }]} />

            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Mã định danh hồ sơ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground, fontWeight: '700' }]}>
                  {loanCode}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Sản phẩm vay:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {loan.loanProductName || `Sản phẩm #${loan.loanProductId}`}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Mục đích vay:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {loan.purpose || 'Vay tiêu dùng'}
                </AppText>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Xác thực định danh:</AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck color="#10B981" size={12} />
                  <AppText style={{ color: '#10B981', fontSize: 11, fontWeight: '600' }}>
                    eKYC Đã thẩm định
                  </AppText>
                </View>
              </View>

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày nộp hồ sơ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatDate(loan.createdAt || loan.submittedAt)}
                </AppText>
              </View>

              {loan.approvedAt ? (
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày phê duyệt:</AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    {formatDate(loan.approvedAt)}
                  </AppText>
                </View>
              ) : null}

              {loan.actualDisbursementDate || loan.expectedDisbursementDate ? (
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày giải ngân:</AppText>
                  <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    {formatDate(loan.actualDisbursementDate || loan.expectedDisbursementDate)}
                  </AppText>
                </View>
              ) : null}

              {loan.settledAt ? (
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày tất toán:</AppText>
                  <AppText style={[styles.detailVal, { color: '#10B981', fontWeight: '700' }]}>
                    {formatDate(loan.settledAt)}
                  </AppText>
                </View>
              ) : null}
            </View>
          </View>

          {/* ==================================================== */}
          {/* REJECTION CARD (NẾU HỒ SƠ BỊ TỪ CHỐI)              */}
          {/* ==================================================== */}
          {loan.status === 'REJECTED' ? (
            <View style={[styles.rejectCard, { backgroundColor: '#EF444410', borderColor: '#EF444440' }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <AlertCircle color="#EF4444" size={16} />
                <AppText style={{ color: '#EF4444', fontSize: 13, fontWeight: '700' }}>
                  Lý do từ chối hồ sơ
                </AppText>
              </View>
              <AppText style={{ color: theme.foreground, fontSize: 11.5, lineHeight: 17 }}>
                {loan.rejectionReason || 'Hồ sơ chưa đáp ứng tiêu chuẩn thẩm định tín dụng tự động.'}
              </AppText>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* ==================================================== */}
      {/* FLOATING BOTTOM ACTION BAR                           */}
      {/* ==================================================== */}
      {hasBottomActions ? (
        <View
          style={[
            styles.bottomActionBar,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          {loan.status === 'SUBMITTED' ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push(`/loans/review?loanId=${loan.id}`)}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <FileCheck color="#FFFFFF" size={16} />
              <AppText style={styles.primaryActionBtnText}>Tiếp tục xác nhận hồ sơ</AppText>
            </TouchableOpacity>
          ) : loan.status === 'FUNDED' && !fundedContractIsSigned ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <FileCheck color="#FFFFFF" size={16} />
              <AppText style={styles.primaryActionBtnText}>Xem và Ký Hợp Đồng Ngay</AppText>
            </TouchableOpacity>
          ) : loan.status === 'ACTIVE' || loan.status === 'OVERDUE' ? (
            <View style={{ gap: 8 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)}
                style={[styles.secondaryActionBtn, { backgroundColor: theme.surface, borderColor: theme.primary }]}
              >
                <FileCheck color={theme.primary} size={15} />
                <AppText style={[styles.secondaryActionBtnText, { color: theme.primary }]}>Xem Hợp Đồng</AppText>
              </TouchableOpacity>
              <View style={styles.twoButtonsRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)}
                  style={[styles.secondaryActionBtn, { backgroundColor: theme.surface, borderColor: theme.primary }]}
                >
                  <Calendar color={theme.primary} size={15} />
                  <AppText style={[styles.secondaryActionBtnText, { color: theme.primary }]}>Lịch Trả Nợ</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)}
                  style={[styles.primaryActionBtn, { flex: 1.2, backgroundColor: theme.primary }]}
                >
                  <CreditCard color="#FFFFFF" size={15} />
                  <AppText style={styles.primaryActionBtnText}>Thanh Toán</AppText>
                </TouchableOpacity>
              </View>
            </View>
          ) : loan.status === 'FUNDED' && fundedContractIsSigned ? (
            <View style={{ gap: 8 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)}
                style={[styles.secondaryActionBtn, { backgroundColor: theme.surface, borderColor: theme.primary }]}
              >
                <FileCheck color={theme.primary} size={15} />
                <AppText style={[styles.secondaryActionBtnText, { color: theme.primary }]}>Xem Hợp Đồng</AppText>
              </TouchableOpacity>
              <View style={[styles.closedBadge, { backgroundColor: '#0284C715', borderColor: '#0284C740' }]}>
                <Clock color="#0284C7" size={16} />
                <AppText style={{ color: '#0284C7', fontSize: 13, fontWeight: '700' }}>Đã ký · Đang hoàn tất giải ngân</AppText>
              </View>
            </View>
          ) : loan.status === 'REPAID' || loan.status === 'CLOSED' ? (
            <View style={{ gap: 8 }}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/contract?loanId=${loan.id}`)}
                style={[styles.secondaryActionBtn, { backgroundColor: theme.surface, borderColor: theme.primary }]}
              >
                <FileCheck color={theme.primary} size={15} />
                <AppText style={[styles.secondaryActionBtnText, { color: theme.primary }]}>Xem Hợp Đồng</AppText>
              </TouchableOpacity>
              <View style={[styles.closedBadge, { backgroundColor: '#10B98115', borderColor: '#10B98140' }]}>
                <CheckCircle2 color="#10B981" size={16} />
                <AppText style={{ color: '#10B981', fontSize: 13, fontWeight: '700' }}>Khoản vay đã tất toán thành công</AppText>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
    alignItems: 'center',
  },
  cardContainer: {
    width: '100%',
    maxWidth: 440,
    gap: 8,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    marginTop: 14,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },

  /* Hero Overview Card */
  heroCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  heroTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroSubTitle: {
    fontSize: 10,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 8,
  },
  amountDisplaySection: {
    paddingVertical: 2,
  },
  amountLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  bigAmountText: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginVertical: 2,
  },
  originalAmountText: {
    fontSize: 10,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 6,
  },
  metricCol: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    height: 20,
    marginHorizontal: 6,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* Funding Section */
  fundingSection: {
    padding: 8,
    borderRadius: 10,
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
    fontSize: 10.5,
    fontWeight: '700',
  },
  fundingPercentText: {
    fontSize: 11,
    fontWeight: '800',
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  fundingSubText: {
    fontSize: 9.5,
  },

  /* Section Card Generic */
  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 9.5,
    marginTop: 1,
  },

  /* AI Stats */
  gradeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  gradeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  aiStatsGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  aiStatItem: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  aiStatValue: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  aiNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 6,
  },
  aiNoteText: {
    fontSize: 10,
    flex: 1,
    lineHeight: 14,
  },

  /* Monthly Banner & Breakdown */
  monthlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 6,
  },
  monthlyBannerLabel: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  monthlyBannerValue: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 1,
  },
  costBreakdownRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },
  costBox: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  costVal: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  detailList: {
    gap: 5,
    paddingTop: 2,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  detailKey: {
    fontSize: 10.5,
  },
  detailVal: {
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'right',
  },
  detailValHighlight: {
    fontSize: 12,
    fontWeight: '800',
  },

  /* Timeline Stepper */
  timelineContainer: {
    paddingVertical: 2,
    paddingLeft: 4,
  },
  timelineItem: {
    flexDirection: 'row',
    minHeight: 44,
  },
  timelineColLeft: {
    alignItems: 'center',
    width: 22,
    marginRight: 10,
  },
  timelineNode: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  pulsingCenterDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  pendingCenterDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  timelineLine: {
    width: 1.5,
    flex: 1,
    marginVertical: 2,
  },
  timelineColRight: {
    flex: 1,
    paddingBottom: 10,
  },
  timelineTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timelineTitle: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  timelineDate: {
    fontSize: 9.5,
  },
  timelineDesc: {
    fontSize: 9.5,
    marginTop: 1.5,
    lineHeight: 13,
  },

  /* Reject Notice */
  rejectCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },

  /* Bottom Action Bar */
  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  twoButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  secondaryActionBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  closedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
});
