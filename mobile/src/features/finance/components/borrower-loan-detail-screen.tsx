import React, { useCallback, useRef, useState } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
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
  type ApiOfficialRepaymentSchedule,
  type ApiLoanDetail,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { getOverdueTypeLabel, getRepaymentStatusLabel } from '@/features/finance/utils/overdue';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

function formatDate(value: string | null | undefined, locale: 'en' | 'vi') {
  if (!value) return '—';
  return formatLocaleDate(value, locale);
}

function fundingTimeRemaining(value: string | null | undefined) {
  if (!value) return null;
  const remaining = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(remaining) || remaining <= 0) return 'Đã hết hạn';
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  return days > 0 ? `Còn ${days} ngày ${hours} giờ` : `Còn ${Math.max(1, hours)} giờ`;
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

export function BorrowerLoanDetailScreen() {
  const router = useRouter();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const loanId = Array.isArray(id) ? id[0] : id;

  const [loan, setLoan] = useState<ApiLoanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [officialSchedule, setOfficialSchedule] = useState<ApiOfficialRepaymentSchedule | null>(null);
  const generationRef = useRef(0);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push('/(app)/(tabs)/loans');
    }
  }, [router]);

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
      const schedule = ['ACTIVE', 'OVERDUE', 'REPAID', 'SETTLED'].includes(data.status)
        ? await financeApi.officialSchedule(loanId).catch(() => null)
        : null;
      if (gen !== generationRef.current) return;
      setLoan(data);
      setOfficialSchedule(schedule);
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

  useFocusEffect(useCallback(() => {
    // Refresh after a repayment or payoff returns to this screen.
    void fetchLoan();
  }, [fetchLoan]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchLoan(true);
  }, [fetchLoan]);

  if (loading && !loan) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <StatusBar style="light" />
        <GradientHeader
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Đang tải dữ liệu hồ sơ..."
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={36} />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 12 }}>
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
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Gặp sự cố kết nối"
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <AlertCircle color={theme.destructive} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Không thể tải thông tin khoản vay
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11 }}>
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
          rightIcon={X}
          onRightPress={handleBack}
          subtitle="Không tìm thấy hồ sơ"
          title="Chi tiết khoản vay"
        />
        <View style={styles.centerContainer}>
          <FileText color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 13.5, fontWeight: '700', marginTop: 12 }}>
            Khoản vay không tồn tại
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 11 }}>
            Hồ sơ vay này không tồn tại hoặc đã được chuyển giao lưu trữ.
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleBack}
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
  const annualRate = Number(loan.annualInterestRate);
  const termMonths = loan.termMonths ?? 0;
  const currency = loan.currency || 'VND';
  const preview = loan.acceptedRepaymentPreview;
  const repaymentStatus = officialSchedule?.repaymentStatus ?? loan.repaymentStatus;
  const overdueType = officialSchedule?.overdueType ?? loan.overdueType;
  const overdueDays = Math.max(0, Number(officialSchedule?.overdueDays ?? loan.overdueDays) || 0);
  const remainingOverdueCharges = Math.max(0, Number(officialSchedule?.remainingOverdueCharges) || 0);
  const isDefaulted = repaymentStatus === 'DEFAULTED';
  const updatedAt = loan.updatedAt || loan.createdAt;
  const hasOutstanding = loan.outstandingPrincipal !== undefined && loan.outstandingPrincipal !== null;
  const outstandingAmount = Number(loan.outstandingPrincipal || 0);
  const fundingProgress = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
  const isApplicationSigned = loan.applicationSignatureStatus === 'SIGNED';
  const isPendingSignature =
    loan.status === 'PENDING_SIGNATURE' ||
    (loan.status === 'SUBMITTED' && !isApplicationSigned);
  const hasBottomActions =
    isPendingSignature ||
    ['ACTIVE', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loan.status);

  // Tính ước tính thanh toán góp hàng tháng
  const monthlyEstimate = officialSchedule?.nextInstallment?.remainingTotal ?? (preview?.installments?.[0]?.total
    ? Number(preview.installments[0].total)
    : termMonths > 0
      ? Math.round((amount / termMonths) + (amount * (annualRate / 100 / 12)))
      : 0);

  const totalInterestEstimate = officialSchedule?.totalInterest ?? (preview?.totalInterest !== undefined
    ? Number(preview.totalInterest)
    : Math.round(amount * (annualRate / 100 / 12) * termMonths));

  const totalRepaymentEstimate = officialSchedule?.remainingTotal ?? (preview?.totalRepayment !== undefined
    ? Number(preview.totalRepayment)
    : amount + totalInterestEstimate);
  const platformFeeAmount = Number(
    loan.acceptedPlatformFee || preview?.platformFee || 0,
  );
  const netDisbursementEstimate = Number(
    loan.netDisbursementAmount ||
      preview?.netDisbursementAmount ||
      amount - platformFeeAmount,
  );
  const totalLoanCostEstimate = Number(
    preview?.totalCost ?? totalInterestEstimate + platformFeeAmount,
  );

  const aiInfo = getAiScoringDetails(loan);
  const journey = loan.journey;
  const repaymentJourneyDate = ['REPAID', 'SETTLED'].includes(loan.status)
    ? journey?.settledAt ?? loan.settledAt
    : journey?.repaymentDate;
  const loanCode = loan.referenceCode || (loan.id ? `#${loan.id.slice(-4).toUpperCase()}` : '#0000');

  const isRejected = loan.status === 'REJECTED';
  const isCancelled = loan.status === 'CANCELLED';
  const isFundingExpired = isCancelled && loan.cancellationReason === 'FUNDING_EXPIRED';
  const timeRemaining = fundingTimeRemaining(loan.fundingExpiresAt);
  const disbursementFailed = ['FAILED', 'RECONCILIATION_REQUIRED'].includes(
    loan.disbursementStatus ?? '',
  );
  const disbursementProcessing = ['PENDING', 'PROCESSING'].includes(
    loan.disbursementStatus ?? '',
  );
  const waitingManualApproval =
    loan.status === 'FUNDED' &&
    loan.disbursementDecisionMode === 'MANUAL' &&
    loan.disbursementApprovalStatus === 'PENDING';
  const disbursementCompleted =
    ['ACTIVE', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loan.status) ||
    loan.disbursementStatus === 'COMPLETED';
  const stages = [
    {
      key: 'SUBMIT',
      title: 'Đăng ký & Nộp hồ sơ',
      desc: isPendingSignature ? 'Chờ người vay ký hồ sơ' : 'Hồ sơ đã được gửi thành công',
      date: formatDate(journey?.submittedAt || loan.submittedAt, locale),
      status: isPendingSignature ? 'CURRENT' : 'DONE',
    },
    {
      key: 'ASSESS',
      title: 'Thẩm định tín dụng & AI',
      desc: isRejected
        ? 'Hồ sơ không qua thẩm định'
        : isPendingSignature
          ? 'Chờ ký hồ sơ trước khi thẩm định'
          : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'Đang chấm điểm rủi ro và xác thực'
          : `Đã thẩm định · ${aiInfo.label}`,
      date: formatDate(journey?.assessedAt || aiInfo.assessedAt, locale),
      status: isRejected
        ? 'REJECTED'
        : isPendingSignature
          ? 'PENDING'
          : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'CURRENT'
          : 'DONE',
    },
    {
      key: 'FUND',
      title: 'Gọi vốn',
      desc: isRejected
        ? 'Không mở huy động vốn'
        : isFundingExpired
          ? `Gọi vốn không thành công · không đạt đủ vốn trong ${loan.fundingDurationDays || 30} ngày`
          : isCancelled
            ? 'Khoản vay đã bị hủy'
        : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'Chờ phê duyệt hồ sơ'
          : loan.status === 'FUNDING'
            ? `Đang huy động (${fundingProgress}%)`
            : 'Đã hoàn tất huy động vốn 100%',
      date: formatDate(journey?.fundingStartedAt || loan.fundingStartedAt, locale),
      status: isRejected || isCancelled
        ? 'CANCELLED'
        : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT'].includes(loan.status)
          ? 'PENDING'
          : loan.status === 'FUNDING'
            ? 'CURRENT'
            : 'DONE',
    },
    {
      key: 'DISBURSE',
      title: 'Giải ngân',
      desc: isCancelled
        ? 'Khoản vay đã bị hủy · không tạo hợp đồng cuối và không giải ngân'
        : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT', 'FUNDING'].includes(loan.status)
        ? 'Chờ đủ vốn và kích hoạt hợp đồng'
        : disbursementFailed
          ? 'Giải ngân chưa thành công · Hệ thống sẽ đối soát/thử lại'
          : waitingManualApproval
            ? 'Đang chờ admin phê duyệt giải ngân'
            : disbursementProcessing && loan.status === 'FUNDED'
              ? 'Đang xử lý giải ngân'
              : loan.status === 'FUNDED'
                ? 'Đã đủ vốn · Hợp đồng đang được xác lập tự động'
                : 'Tiền đã giải ngân vào tài khoản',
      date: formatDate(journey?.disbursedAt || loan.actualDisbursementDate || loan.expectedDisbursementDate, locale),
      status: isCancelled
        ? 'CANCELLED'
        : ['DRAFT', 'PENDING_SIGNATURE', 'SUBMITTED', 'CREDIT_ASSESSMENT', 'FUNDING'].includes(loan.status)
        ? 'PENDING'
        : disbursementCompleted
          ? 'DONE'
          : loan.status === 'FUNDED'
            ? 'CURRENT'
            : 'DONE',
    },
    {
      key: 'REPAY',
      title: 'Trả nợ & Tất toán',
      desc: ['REPAID', 'SETTLED'].includes(loan.status)
        ? 'Đã tất toán toàn bộ khoản vay ✓'
        : isDefaulted
          ? 'Khoản vay đã chuyển nợ xấu; nghĩa vụ trả nợ vẫn còn'
        : loan.status === 'ACTIVE'
          ? `Đang trả nợ · Dư nợ: ${formatVnd(outstandingAmount || amount, locale)}`
          : loan.status === 'OVERDUE'
            ? 'Khoản vay đang có kỳ hạn quá hạn'
            : 'Theo lịch trình sau giải ngân',
      date: formatDate(repaymentJourneyDate, locale),
      status: ['REPAID', 'SETTLED'].includes(loan.status)
        ? 'DONE'
        : ['ACTIVE', 'OVERDUE'].includes(loan.status)
          ? 'CURRENT'
          : 'PENDING',
    },
  ];

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <GradientHeader
        rightIcon={X}
        onRightPress={handleBack}
        title="Chi tiết khoản vay"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: hasBottomActions ? 170 : 36 },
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
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={refreshing} />

        <View style={styles.contentWrap}>
          {(isDefaulted || overdueDays > 0 || remainingOverdueCharges > 0) ? (
            <View style={{ marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#FECACA', backgroundColor: isDark ? 'rgba(239, 68, 68, 0.10)' : '#FEF2F2' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <AlertCircle color="#DC2626" size={16} />
                <AppText style={{ color: '#DC2626', fontSize: 13, fontWeight: '700' }}>
                  {isDefaulted ? 'Khoản vay đã chuyển nợ xấu' : getOverdueTypeLabel(overdueType) ?? getRepaymentStatusLabel(repaymentStatus) ?? 'Khoản vay quá hạn'}
                </AppText>
              </View>
              {overdueDays > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 7 }}>Quá hạn {overdueDays} ngày.</AppText> : null}
              {remainingOverdueCharges > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Lãi quá hạn và lãi chậm trả chưa thu: {formatVnd(remainingOverdueCharges, locale)}</AppText> : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 10.5, lineHeight: 16, marginTop: 6 }}>
                {isDefaulted
                  ? 'Nợ xấu không xóa dư nợ. Bạn vẫn có thể thanh toán, tất toán và xem lịch sử khoản vay.'
                  : 'Xem lịch trả nợ để theo dõi từng kỳ và khoản lãi quá hạn phát sinh.'}
              </AppText>
            </View>
          ) : null}
          {/* Section 1: Tổng quan số tiền & Kỳ hạn */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` }]}>
                  <Landmark color={theme.primary} size={15} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText numberOfLines={1} style={[styles.heroTitle, { color: theme.foreground }]}>
                    {loan.purpose || loan.loanProductName || 'Khoản vay tiêu dùng'}
                  </AppText>
                  <AppText style={[styles.heroSubTitle, { color: theme.mutedForeground }]}>
                    {loan.loanProductName || `Gói vay P2P #${loan.loanProductId}`}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={styles.amountDisplaySection}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                {hasOutstanding && outstandingAmount > 0 ? 'DƯ NỢ GỐC HIỆN TẠI' : 'SỐ TIỀN VAY GỐC'}
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(hasOutstanding && outstandingAmount > 0 ? outstandingAmount : amount, locale)}
              </AppText>
              {hasOutstanding && outstandingAmount > 0 ? (
                <AppText style={[styles.originalAmountText, { color: theme.mutedForeground }]}>
                  Số tiền giải ngân ban đầu: {formatVnd(amount, locale)}
                </AppText>
              ) : null}
            </View>

            <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                <AppText style={[styles.metricVal, { color: '#10B981' }]}>
                  {annualRate}%/năm
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {termMonths} tháng
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>GÓP MỖI KỲ</AppText>
                <AppText style={[styles.metricVal, { color: theme.primary }]}>
                  ~{formatVnd(monthlyEstimate, locale)}
                </AppText>
              </View>
            </View>

            {['FUNDING', 'APPROVED', 'FUNDED'].includes(loan.status) || isCancelled ? (
              <View style={[styles.fundingSection, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}08`, borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : `${theme.primary}20` }]}>
                <View style={styles.fundingHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Zap color={theme.primary} fill={theme.primary} size={11} />
                    <AppText style={[styles.fundingLabel, { color: theme.foreground }]}>
                      Tiến độ huy động vốn P2P
                    </AppText>
                  </View>
                  <AppText style={[styles.fundingPercentText, { color: theme.primary }]}>
                    {fundingProgress}%
                  </AppText>
                </View>

                <View style={[styles.progressBarTrack, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border }]}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${Math.max(4, fundingProgress)}%`, backgroundColor: theme.primary },
                    ]}
                  />
                </View>

                <View style={styles.fundingSubRow}>
                  <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                    Đã huy động: <AppText style={{ fontWeight: '700', color: theme.foreground, fontSize: 9.5 }}>{formatVnd(funded, locale)}</AppText>
                  </AppText>
                  <AppText style={[styles.fundingSubText, { color: theme.mutedForeground }]}>
                    Mục tiêu: {formatVnd(amount, locale)}
                  </AppText>
                </View>
                {loan.status === 'FUNDING' && loan.fundingExpiresAt ? (
                  <AppText style={[styles.fundingSubText, { color: theme.mutedForeground, marginTop: 7 }]}>
                    Hạn gọi vốn: {formatDate(loan.fundingExpiresAt, locale)} · {timeRemaining}
                  </AppText>
                ) : isCancelled ? (
                  <AppText style={[styles.fundingSubText, { color: '#EF4444', marginTop: 7 }]}>
                    Gọi vốn không thành công · tiền nhà đầu tư đang được hoàn trả.
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Section 2: Đánh giá tín dụng AI */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: `${aiInfo.tone}15` }]}>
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
              </View>

              <View style={[styles.gradeBadge, { backgroundColor: `${aiInfo.tone}15`, borderColor: `${aiInfo.tone}35` }]}>
                <AppText style={[styles.gradeText, { color: aiInfo.tone }]}>
                  {aiInfo.riskLevel ?? '—'}
                </AppText>
              </View>
            </View>

            <View style={styles.aiStatsGrid}>
              {aiInfo.score !== null ? (
                <View style={[styles.aiStatItem, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                  <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>ĐIỂM AI</AppText>
                  <AppText style={[styles.aiStatValue, { color: aiInfo.tone }]}>
                    {aiInfo.score}
                  </AppText>
                </View>
              ) : null}

              <View style={[styles.aiStatItem, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>XÁC SUẤT VỠ NỢ</AppText>
                <AppText style={[styles.aiStatValue, { color: theme.foreground }]}>
                  {formatProbability(aiInfo.defaultProbability)}
                </AppText>
              </View>

              <View style={[styles.aiStatItem, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỨC RỦI RO</AppText>
                <AppText style={[styles.aiStatValue, { color: aiInfo.tone }]}>
                  {aiInfo.label}
                </AppText>
              </View>
            </View>

            {aiInfo.borrowerDescription ? (
              <View style={[styles.aiNoteBox, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : '#FFFBEB', borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : '#FDE68A' }]}>
                <ShieldCheck color={theme.primary} size={13} />
                <AppText style={[styles.aiNoteText, { color: theme.foreground }]}>
                  {aiInfo.borrowerDescription}
                </AppText>
              </View>
            ) : null}

            {aiInfo.status && aiInfo.status !== 'COMPLETED' ? (
              <AppText style={[styles.aiNoteText, { color: theme.mutedForeground, marginTop: 6 }]}>
                Trạng thái: {aiInfo.label}
              </AppText>
            ) : null}

            {aiInfo.assessedAt ? (
              <AppText style={[styles.aiNoteText, { color: theme.mutedForeground, marginTop: 4 }]}>
                Đánh giá ngày: {formatDate(aiInfo.assessedAt, locale)}
              </AppText>
            ) : null}
          </View>

          {/* Section 3: Dự toán thanh toán trả góp */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` }]}>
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
            </View>

            <View style={[styles.monthlyBanner, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : `${theme.primary}12`, borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : `${theme.primary}30` }]}>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.monthlyBannerLabel, { color: theme.mutedForeground }]}>
                  Số tiền thanh toán mỗi kỳ
                </AppText>
                <AppText style={[styles.monthlyBannerValue, { color: theme.primary }]}>
                  ~{formatVnd(monthlyEstimate, locale)} / tháng
                </AppText>
              </View>
              <Coins color={theme.primary} size={20} />
            </View>

            {officialSchedule ? (
              <View style={[styles.monthlyBanner, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.08)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.24)' : '#A7F3D0' }]}>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.monthlyBannerLabel, { color: theme.mutedForeground }]}>LỊCH Fineract CHÍNH THỨC · {officialSchedule.repaymentType}</AppText>
                  <AppText style={[styles.monthlyBannerValue, { color: '#10B981' }]}>Còn phải trả: {formatVnd(officialSchedule.remainingTotal, locale)}</AppText>
                  {officialSchedule.nextInstallment ? <AppText style={{ color: theme.mutedForeground, fontSize: 10, marginTop: 3 }}>Kỳ {officialSchedule.nextInstallment.installmentNumber} · đến hạn {officialSchedule.nextInstallment.dueDate ? formatDate(officialSchedule.nextInstallment.dueDate, locale) : '—'}</AppText> : <AppText style={{ color: remainingOverdueCharges > 0 ? '#EF4444' : '#10B981', fontSize: 10, marginTop: 3 }}>{remainingOverdueCharges > 0 ? 'Còn lãi quá hạn được theo dõi riêng' : 'Đã hoàn tất nghĩa vụ'}</AppText>}
                </View>
                <ShieldCheck color="#10B981" size={20} />
              </View>
            ) : null}

            <View style={styles.costBreakdownRow}>
              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TIỀN GỐC</AppText>
                <AppText style={[styles.costVal, { color: theme.foreground }]}>
                  {formatVnd(preview?.totalPrincipal || amount, locale)}
                </AppText>
              </View>

              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TỔNG TIỀN LÃI</AppText>
                <AppText style={[styles.costVal, { color: '#F59E0B' }]}>
                  {formatVnd(totalInterestEstimate, locale)}
                </AppText>
              </View>

              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>PHÍ NỀN TẢNG ĐÃ THU TRƯỚC</AppText>
                <AppText style={[styles.costVal, { color: theme.mutedForeground }]}>
                  {formatVnd(Number(loan.acceptedPlatformFee || preview?.totalFees || preview?.platformFee || 0), locale)}
                </AppText>
              </View>
            </View>

            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Bạn thực nhận sau phí:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatVnd(netDisbursementEstimate, locale)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng chi phí vay (lãi + phí):</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatVnd(totalLoanCostEstimate, locale)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Còn phải trả (phí nền tảng đã loại trừ):</AppText>
                <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                  {formatVnd(totalRepaymentEstimate, locale)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Chu kỳ trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatTerm(loan.productRepaymentFrequencyType)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương pháp tính lãi:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatMethod(loan.productInterestType)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương thức trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatMethod(loan.productAmortizationType)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Số kỳ thanh toán:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {preview?.installments?.length || loan.expectedNumberOfRepayments || termMonths} kỳ
                </AppText>
              </View>
            </View>
          </View>

          {/* Section 4: Hành trình khoản vay */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` }]}>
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
            </View>

            <View style={styles.timelineContainer}>
              {stages.map((stage, idx) => {
                const isLast = idx === stages.length - 1;
                const isDone = stage.status === 'DONE';
                const isCurrent = stage.status === 'CURRENT';
                const isRejectedStage = stage.status === 'REJECTED';

                return (
                  <View key={stage.key} style={styles.timelineItem}>
                    <View style={styles.timelineColLeft}>
                      <View
                        style={[
                          styles.timelineNode,
                          isDone && { backgroundColor: '#10B981', borderColor: '#10B981' },
                          isCurrent && { backgroundColor: theme.primary, borderColor: `${theme.primary}50` },
                          isRejectedStage && { backgroundColor: '#EF4444', borderColor: '#EF4444' },
                          stage.status === 'PENDING' && { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : theme.input, borderColor: dividerColor },
                          stage.status === 'CANCELLED' && { backgroundColor: theme.border, borderColor: theme.border },
                        ]}
                      >
                        {isDone ? (
                          <CheckCircle2 color="#FFFFFF" size={10} />
                        ) : isRejectedStage ? (
                          <X color="#FFFFFF" size={10} />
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
                            { backgroundColor: isDone ? '#10B981' : dividerColor },
                          ]}
                        />
                      ) : null}
                    </View>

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

          {/* Section 5: Thông tin hồ sơ & Pháp lý */}
          <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 16 }]}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLeft}>
                <View style={[styles.iconSquare, { backgroundColor: '#8B5CF618' }]}>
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
            </View>

            <View style={styles.detailList}>
              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Mã định danh hồ sơ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground, fontWeight: '700' }]}>
                  {loanCode}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Sản phẩm vay:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {loan.loanProductName || `Sản phẩm #${loan.loanProductId}`}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Mục đích vay:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {loan.purpose || '—'}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Xác thực định danh:</AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck color="#10B981" size={11} />
                  <AppText style={{ color: '#10B981', fontSize: 10.5, fontWeight: '600' }}>
                    eKYC Đã thẩm định
                  </AppText>
                </View>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày nộp hồ sơ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatDate(journey?.submittedAt || loan.submittedAt, locale)}
                </AppText>
              </View>

              {loan.approvedAt ? (
                <>
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày phê duyệt:</AppText>
                    <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    {formatDate(loan.approvedAt, locale)}
                    </AppText>
                  </View>
                </>
              ) : null}

              {loan.actualDisbursementDate || loan.expectedDisbursementDate ? (
                <>
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày giải ngân:</AppText>
                    <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                    {formatDate(loan.actualDisbursementDate || loan.expectedDisbursementDate, locale)}
                    </AppText>
                  </View>
                </>
              ) : null}

              {loan.settledAt ? (
                <>
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Ngày tất toán:</AppText>
                    <AppText style={[styles.detailVal, { color: '#10B981', fontWeight: '700' }]}>
                    {formatDate(loan.settledAt, locale)}
                    </AppText>
                  </View>
                </>
              ) : null}
            </View>
          </View>

          {/* Section 6: Lý do từ chối (nếu có) */}
          {loan.status === 'REJECTED' ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 16 }]}>
              <View style={[styles.rejectCard, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2', borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA' }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <AlertCircle color="#EF4444" size={15} />
                  <AppText style={{ color: '#EF4444', fontSize: 12.5, fontWeight: '700' }}>
                    Lý do từ chối hồ sơ
                  </AppText>
                </View>
                <AppText style={{ color: theme.foreground, fontSize: 11, lineHeight: 16 }}>
                  {loan.rejectionReason || 'Hồ sơ chưa đáp ứng tiêu chuẩn thẩm định tín dụng tự động.'}
                </AppText>
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {hasBottomActions ? (
        <View
          style={[
            styles.bottomActionBar,
            {
              backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)',
              borderTopColor: dividerColor,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          {isPendingSignature ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push(`/loans/review?loanId=${loan.id}`)}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <FileCheck color="#FFFFFF" size={15} />
              <AppText style={styles.primaryActionBtnText}>Kiểm tra & ký hồ sơ</AppText>
            </TouchableOpacity>
          ) : loan.status === 'ACTIVE' || loan.status === 'OVERDUE' ? (
            <View style={{ gap: 8 }}>
              <View style={styles.twoButtonsRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)}
                  style={[styles.secondaryActionBtn, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : `${theme.primary}12`, borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : `${theme.primary}40` }]}
                >
                  <Calendar color={theme.primary} size={14} />
                  <AppText style={[styles.secondaryActionBtnText, { color: theme.primary }]}>Lịch Trả Nợ</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)}
                  style={[styles.primaryActionBtn, { flex: 1.2, backgroundColor: theme.primary }]}
                >
                  <CreditCard color="#FFFFFF" size={14} />
                  <AppText style={styles.primaryActionBtnText}>Thanh toán kỳ này</AppText>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/payoff?loanId=${loan.id}`)}
                style={[styles.payoffActionBtn, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0' }]}
              >
                <CheckCircle2 color="#10B981" size={15} />
                <AppText style={styles.payoffActionBtnText}>Tất toán khoản vay</AppText>
              </TouchableOpacity>
            </View>
          ) : loan.status === 'REPAID' || loan.status === 'SETTLED' ? (
            <View style={{ gap: 8 }}>
              <View style={[styles.closedBadge, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0' }]}>
                <CheckCircle2 color="#10B981" size={15} />
                <AppText style={{ color: '#10B981', fontSize: 12, fontWeight: '700' }}>Khoản vay đã tất toán thành công</AppText>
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
    paddingBottom: 36,
  },
  contentWrap: {
    width: '100%',
  },
  sectionBlock: {
    width: '100%',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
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
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 14,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },

  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  iconSquare: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  heroSubTitle: {
    fontSize: 10,
    marginTop: 0.5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '600',
  },

  amountDisplaySection: {
    paddingVertical: 2,
    marginTop: 2,
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.25,
    marginBottom: 1,
  },
  bigAmountText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginVertical: 1,
  },
  originalAmountText: {
    fontSize: 9.5,
    marginTop: 1,
  },

  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 8,
  },
  metricCol: {
    flex: 1,
  },
  metricDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
    opacity: 0.6,
  },
  metricVal: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1,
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
    marginBottom: 4,
  },
  fundingLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  fundingPercentText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 3.5,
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
    marginTop: 3,
  },
  fundingSubText: {
    fontSize: 9.5,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 10,
    marginTop: 0.5,
  },

  gradeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  gradeText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  aiStatsGrid: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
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
    fontSize: 9.5,
    flex: 1,
    lineHeight: 13.5,
  },

  monthlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 6,
  },
  monthlyBannerLabel: {
    fontSize: 9,
    fontWeight: '500',
  },
  monthlyBannerValue: {
    fontSize: 14,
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
    paddingTop: 1,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 28,
    paddingVertical: 4.5,
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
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
    fontSize: 11.5,
    fontWeight: '700',
  },

  timelineContainer: {
    paddingVertical: 2,
    paddingLeft: 2,
    marginTop: 2,
  },
  timelineItem: {
    flexDirection: 'row',
    minHeight: 40,
  },
  timelineColLeft: {
    alignItems: 'center',
    width: 20,
    marginRight: 9,
  },
  timelineNode: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  pulsingCenterDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
  },
  pendingCenterDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 1.75,
  },
  timelineLine: {
    width: 1.5,
    flex: 1,
    marginVertical: 1,
  },
  timelineColRight: {
    flex: 1,
    paddingBottom: 8,
  },
  timelineTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timelineTitle: {
    fontSize: 11,
    fontWeight: '600',
  },
  timelineDate: {
    fontSize: 9,
  },
  timelineDesc: {
    fontSize: 9,
    marginTop: 1,
    lineHeight: 12.5,
  },

  rejectCard: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 9,
  },

  bottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 6,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  twoButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  payoffActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
  },
  payoffActionBtnText: {
    color: '#059669',
    fontSize: 12.5,
    fontWeight: '700',
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  secondaryActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
  },
});
