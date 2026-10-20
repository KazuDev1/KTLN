import { loanCompletionLabel, repaymentHistoryStatus } from '../utils/loan-completion-display';
import { overdueObligationDisplayRows } from '../utils/overdue-obligation-display';
import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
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
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  FileCheck,
  FileText,
  History,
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
  type ApiRescheduleEligibility,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { getOverdueTypeLabel, getRepaymentStatusLabel } from '@/features/finance/utils/overdue';
import { FinancialExplanationSheet, type FinancialExplanationLine } from '@/features/finance/components/financial-explanation-sheet';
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

function formatInterestMethod(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('flat')) return 'Lãi phẳng cố định';
  if (normalized.includes('declining') || normalized.includes('equal_principal')) return 'Dư nợ giảm dần';
  return 'Dư nợ giảm dần';
}

function formatRepaymentMethod(value?: string | null) {
  if (!value) return '—';
  const normalized = value.toLowerCase();
  if (normalized.includes('equal') || normalized.includes('installment')) return 'Trả góp định kỳ';
  if (normalized.includes('bullet')) return 'Trả một lần khi đến hạn';
  return 'Trả góp định kỳ';
}

function optionalMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function formatFormulaPercent(value: number, locale: 'en' | 'vi') {
  const languageTag = locale === 'vi' ? 'vi-VN' : 'en-US';
  return `${new Intl.NumberFormat(languageTag, { maximumFractionDigits: 2 }).format(value * 100)}%`;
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
  const [rescheduleEligibility, setRescheduleEligibility] = useState<ApiRescheduleEligibility | null>(null);
  const [bottomBarHeight, setBottomBarHeight] = useState(0);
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
      const schedule = ['ACTIVE', 'RESCHEDULED', 'OVERDUE', 'REPAID', 'SETTLED'].includes(data.status)
        ? await financeApi.officialSchedule(loanId).catch(() => null)
        : null;
      const eligibility = ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(data.status)
        ? await financeApi.rescheduleEligibility(loanId).catch(() => null)
        : null;
      if (gen !== generationRef.current) return;
      setLoan(data);
      setOfficialSchedule(schedule);
      setRescheduleEligibility(eligibility);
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
  const currency = loan.currency || 'VND';
  const preview = loan.acceptedRepaymentPreview;
  const repaymentStatus = officialSchedule?.repaymentStatus ?? loan.repaymentStatus;
  const overdueType = officialSchedule?.overdueType ?? loan.overdueType;
  const overdueDays = Math.max(0, Number(officialSchedule?.overdueDays ?? loan.overdueDays) || 0);
  const remainingOverdueCharges = Math.max(0, Number(officialSchedule?.remainingOverdueCharges) || 0);
  const isDefaulted = repaymentStatus === 'DEFAULTED';
  const updatedAt = loan.updatedAt || loan.createdAt;
  const actualOutstandingPrincipal = optionalMoney(
    officialSchedule?.actualOutstandingPrincipal ?? loan.outstandingPrincipal,
  );
  const hasOutstanding = actualOutstandingPrincipal !== null;
  const outstandingAmount = actualOutstandingPrincipal ?? 0;
  const fundingProgress = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
  const isApplicationSigned = loan.applicationSignatureStatus === 'SIGNED';
  const isPendingSignature =
    loan.status === 'PENDING_SIGNATURE' ||
    (loan.status === 'SUBMITTED' && !isApplicationSigned);
  const hasBottomActions =
    isPendingSignature ||
    ['ACTIVE', 'RESCHEDULED', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loan.status);

  const bottomInset = Math.max(insets.bottom, 12);
  const defaultBottomPadding = !hasBottomActions
    ? 24
    : ['REPAID', 'SETTLED'].includes(loan.status)
      ? 40 + 8 + bottomInset + 16
      : isPendingSignature
        ? 44 + 8 + bottomInset + 16
        : 44 + 8 + 42 + 8 + bottomInset + 16;

  const nextInstallmentAmount = optionalMoney(
    officialSchedule?.nextInstallment?.remainingTotal ?? preview?.installments?.[0]?.total,
  );
  const installmentPrincipal = optionalMoney(
    officialSchedule?.nextInstallment?.principalRemaining ?? officialSchedule?.nextInstallment?.principalDue ?? preview?.installments?.[0]?.principal,
  );
  const installmentInterest = optionalMoney(
    officialSchedule?.nextInstallment?.interestRemaining ?? officialSchedule?.nextInstallment?.interestDue ?? preview?.installments?.[0]?.interest,
  );
  const installmentFees = optionalMoney(
    officialSchedule?.nextInstallment?.feesRemaining ?? officialSchedule?.nextInstallment?.feesDue,
  );
  const installmentPenalty = optionalMoney(
    officialSchedule?.nextInstallment?.penaltyRemaining ?? officialSchedule?.nextInstallment?.penaltyDue,
  );
  const installmentComponents = [installmentPrincipal, installmentInterest]
    .filter((value): value is number => value !== null)
    .concat([installmentFees, installmentPenalty].filter((value): value is number => value !== null && value > 0));
  const installmentFormulaLines = nextInstallmentAmount === null
    ? []
    : [
        'Số tiền kỳ này = Gốc kỳ này + Lãi kỳ này + Phí/phạt nếu có',
        installmentComponents.length > 0
          ? `${installmentComponents.map((value) => formatVnd(value, locale)).join(' + ')} = ${formatVnd(nextInstallmentAmount, locale)}`
          : `Số tiền kỳ này = ${formatVnd(nextInstallmentAmount, locale)}`,
      ];
  const totalScheduledInterest = optionalMoney(
    officialSchedule?.totalInterest ?? preview?.totalInterest,
  );
  const totalScheduledRepayment = optionalMoney(
    officialSchedule?.totalRepayment ?? preview?.totalRepayment ?? preview?.expectedTotalRepayment,
  );
  const remainingScheduledAmount = optionalMoney(officialSchedule?.remainingTotal);
  const platformFeeAmount = optionalMoney(
    loan.acceptedPlatformFee ?? preview?.platformFee,
  );
  const netDisbursementAmount = optionalMoney(
    loan.netDisbursementAmount ?? preview?.netDisbursementAmount,
  );
  const totalLoanCost = optionalMoney(preview?.totalCost);
  const otherScheduleFees = optionalMoney(preview?.otherScheduleFees);
  const feeSnapshot = preview?.platformFeeSnapshot ?? null;
  const repaymentPeriodCount = officialSchedule?.numberOfRepayments ??
    preview?.installments?.length ?? loan.expectedNumberOfRepayments ?? null;
  const repaymentFrequency = formatTerm(loan.productRepaymentFrequencyType);
  const overdueBreakdown = officialSchedule?.overdueBreakdown;
  const overduePolicy = officialSchedule?.overduePolicy;
  const overduePenaltyFormulaLines = [
    'Lãi trên gốc quá hạn = Dư nợ gốc áp dụng × Lãi suất trên gốc quá hạn × Số ngày áp dụng / 365', 'Lãi chậm trả trên tiền lãi = Lãi đến hạn chưa trả × Tỷ lệ lãi chậm trả × Số ngày áp dụng / 365',
  ];
  const overduePenaltyLines: FinancialExplanationLine[] = [
    ...(overdueBreakdown?.penaltyBaseAmount != null && overdueBreakdown.penaltyBaseAmount > 0
      ? [{ label: 'Tổng cơ sở gốc và lãi áp dụng', amount: overdueBreakdown.penaltyBaseAmount }]
      : []),
    ...(overdueBreakdown?.annualOverduePrincipalRate != null && overdueBreakdown.annualOverduePrincipalRate > 0
      ? [{ label: 'Lãi suất quá hạn theo năm', detail: formatFormulaPercent(overdueBreakdown.annualOverduePrincipalRate, locale) }]
      : []),
    ...(overdueDays > 0 ? [{ label: 'Số ngày quá hạn sau ân hạn nội bộ', detail: String(overdueDays) } as FinancialExplanationLine] : []),
    ...(overdueBreakdown?.overduePrincipalInterest != null && overdueBreakdown.overduePrincipalInterest > 0
      ? [{ label: 'Lãi trên dư nợ gốc quá hạn (lũy kế)', amount: overdueBreakdown.overduePrincipalInterest }]
      : []),
    ...(overdueBreakdown?.lateInterestOnUnpaidInterest != null && overdueBreakdown.lateInterestOnUnpaidInterest > 0
      ? [{ label: 'Lãi chậm trả trên tiền lãi (lũy kế)', amount: overdueBreakdown.lateInterestOnUnpaidInterest }]
      : []),
    ...(overdueBreakdown?.providerPenaltyOutstanding != null && overdueBreakdown.providerPenaltyOutstanding > 0
      ? [{ label: 'Khoản quá hạn đã ghi nhận', amount: overdueBreakdown.providerPenaltyOutstanding }]
      : []),
  ];
  // The backend owns the frozen default balances. Mobile only renders the
  // canonical snapshot and never reconstructs it from legacy components.
  const defaultSnapshot = loan.defaultSnapshot;
  const hasDisbursed = Boolean(
    loan.actualDisbursementDate ||
      loan.disbursementStatus === 'COMPLETED' ||
      ['ACTIVE', 'RESCHEDULED', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loan.status),
  );
  const platformFeeLabel = 'Phí nền tảng:';
  const netDisbursementLabel = hasDisbursed
    ? 'Số tiền bạn thực nhận:'
    : 'Số tiền dự kiến nhận:';
  const feeFormulaLines: string[] = [];
  if (feeSnapshot && platformFeeAmount !== null) {
    const percentageAmount = optionalMoney(feeSnapshot.percentageAmount);
    const fixedAmount = optionalMoney(feeSnapshot.fixedAmount);
    const calculatedFee = (percentageAmount ?? 0) + (fixedAmount ?? 0);
    feeFormulaLines.push(
      `${formatFormulaPercent(feeSnapshot.percentageRate, locale)} × ${formatVnd(feeSnapshot.grossPrincipal, locale)} = ${formatVnd(percentageAmount ?? 0, locale)}`,
    );
    feeFormulaLines.push(
      Math.round(calculatedFee) === Math.round(platformFeeAmount)
        ? `${formatVnd(percentageAmount ?? 0, locale)} + ${formatVnd(fixedAmount ?? 0, locale)} = ${formatVnd(platformFeeAmount, locale)}`
        : `Phí nền tảng áp dụng = ${formatVnd(platformFeeAmount, locale)}`,
    );
  } else if (platformFeeAmount !== null) {
    feeFormulaLines.push(`Phí nền tảng = ${formatVnd(platformFeeAmount, locale)}`);
  }
  const netDisbursementFormulaLines = netDisbursementAmount === null
    ? []
    : platformFeeAmount === null
      ? [`${netDisbursementLabel.replace(/:$/, '')} = ${formatVnd(netDisbursementAmount, locale)}`]
      : [`${formatVnd(amount, locale)} − ${formatVnd(platformFeeAmount, locale)} = ${formatVnd(netDisbursementAmount, locale)}`];
  const totalCostFormulaLines = totalLoanCost === null
    ? []
    : totalScheduledInterest !== null && platformFeeAmount !== null && otherScheduleFees !== null
      ? [
          'Tổng chi phí vay = Tổng lãi dự kiến + Phí nền tảng + Phí khác',
          `${formatVnd(totalScheduledInterest, locale)} + ${formatVnd(platformFeeAmount, locale)} + ${formatVnd(otherScheduleFees, locale)} = ${formatVnd(totalLoanCost, locale)}`,
        ]
      : [`Tổng chi phí vay = ${formatVnd(totalLoanCost, locale)}`];

  const aiInfo = getAiScoringDetails(loan);
  const journey = loan.journey;
  const repaymentJourneyDate = ['REPAID', 'SETTLED'].includes(loan.status)
    ? journey?.settledAt ?? loan.settledAt
    : journey?.repaymentDate;
  const loanCode = loan.referenceCode || (loan.id ? `#${loan.id.slice(-4).toUpperCase()}` : '#0000');

  const isRejected = loan.status === 'REJECTED';
  const isCancelled = loan.status === 'CANCELLED';
  const isFundingExpired = isCancelled && loan.cancellationReason === 'FUNDING_EXPIRED';
  const isUndisbursedCancelled = isCancelled && !hasDisbursed;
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
    ['ACTIVE', 'RESCHEDULED', 'OVERDUE', 'REPAID', 'SETTLED'].includes(loan.status) ||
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
          ? 'Giải ngân chưa thành công · Hệ thống sẽ tiếp tục xử lý'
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
        ? (loan.completion?.type === 'EARLY_SETTLEMENT' ? 'Đã tất toán trước hạn ✓' : 'Đã hoàn tất khoản vay ✓')
        : isDefaulted
          ? 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống; nghĩa vụ trả nợ vẫn còn'
        : loan.status === 'ACTIVE' || loan.status === 'RESCHEDULED'
          ? `Đang trả nợ · Dư nợ: ${formatVnd(outstandingAmount || amount, locale)}`
          : loan.status === 'OVERDUE'
            ? 'Khoản vay đang có kỳ hạn quá hạn'
            : 'Theo lịch trình sau giải ngân',
      date: formatDate(repaymentJourneyDate, locale),
      status: ['REPAID', 'SETTLED'].includes(loan.status)
        ? 'DONE'
        : ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(loan.status)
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
          {
            paddingBottom: hasBottomActions
              ? (bottomBarHeight > 0 ? bottomBarHeight + 16 : defaultBottomPadding)
              : 24,
          },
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
                  {isDefaulted ? 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống' : getOverdueTypeLabel(overdueType) ?? getRepaymentStatusLabel(repaymentStatus) ?? 'Khoản vay quá hạn'}
                </AppText>
              </View>
              {overdueObligationDisplayRows(officialSchedule?.obligation).map(row => <AppText key={row.label} style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>{row.label}: {formatVnd(row.amount, locale)}</AppText>)}
              {overdueDays > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 7 }}>Quá hạn {overdueDays} ngày.</AppText> : null}
              {overdueBreakdown?.overduePrincipalOutstanding != null ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Gốc thuộc các kỳ quá hạn: {formatVnd(overdueBreakdown.overduePrincipalOutstanding, locale)}</AppText> : null}
              {overdueBreakdown?.overdueInstallmentInterestOutstanding != null ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Lãi đến hạn chưa trả: {formatVnd(overdueBreakdown.overdueInstallmentInterestOutstanding, locale)}</AppText> : null}
              {(overdueBreakdown?.providerPenaltyOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Khoản quá hạn đã ghi nhận: {formatVnd(overdueBreakdown?.providerPenaltyOutstanding ?? 0, locale)}</AppText> : null}
              {(officialSchedule?.unpostedOverdueCharges ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 11, marginTop: 4 }}>Khoản quá hạn đang được xác nhận: {formatVnd(officialSchedule?.unpostedOverdueCharges ?? 0, locale)}</AppText> : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 10.5, lineHeight: 16, marginTop: 6 }}>
                {isDefaulted
                  ? overduePolicy
                    ? `Khoản vay đã chuyển nợ xấu theo chính sách hệ thống; lãi trong hạn ${overduePolicy.stopNormalInterestAtDefault ? 'đã dừng' : 'vẫn phát sinh'} và lãi và nghĩa vụ quá hạn ${overduePolicy.stopPenaltyAtDefault ? 'đã dừng' : 'vẫn phát sinh'}.`
                    : 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống. Nghĩa vụ thanh toán vẫn còn.'
                  : 'Theo dõi các kỳ quá hạn và khoản cần thanh toán.'}
              </AppText>
              {overdueBreakdown ? (
                <FinancialExplanationSheet
                  locale={locale}
                  title="Lãi và nghĩa vụ quá hạn"
                  formulaLines={overduePenaltyFormulaLines}
                  lines={overduePenaltyLines}
                  buttonLabel="Xem cách tính lãi và nghĩa vụ quá hạn"
                />
              ) : null}
            </View>
          ) : null}
          {isDefaulted && defaultSnapshot ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.iconSquare, { backgroundColor: '#FEE2E2' }]}>
                    <ReceiptText color="#DC2626" size={15} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>Nghĩa vụ tại thời điểm chuyển nợ xấu</AppText>
                    <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>Ngày chuyển nợ xấu: {formatDate(defaultSnapshot.defaultedAt ?? loan.defaultedAt, locale)}</AppText>
                  </View>
                </View>
              </View>
              {[
                ['Gốc còn nợ', defaultSnapshot.principalOutstanding],
                ['Lãi đến hạn chưa trả', defaultSnapshot.interestOutstanding],
                ['Khoản quá hạn', defaultSnapshot.penaltyOutstanding],
                ['Phí chưa thanh toán', defaultSnapshot.feeOutstanding],
                ['Tổng nghĩa vụ tại thời điểm chuyển nợ xấu', defaultSnapshot.totalOutstanding],
              ].map(([label, value], index, rows) => (
                <View key={String(label)}>
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{String(label)}:</AppText>
                    <AppText style={[index === rows.length - 1 ? styles.detailValHighlight : styles.detailVal, { color: index === rows.length - 1 ? theme.primary : theme.foreground }]}>
                      {value == null ? 'Chưa có dữ liệu' : formatVnd(Number(value), locale)}
                    </AppText>
                  </View>
                  {index < rows.length - 1 ? <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} /> : null}
                </View>
              ))}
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
                SỐ TIỀN VAY
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {formatVnd(amount, locale)}
              </AppText>
              {isUndisbursedCancelled ? (
                <AppText style={{ color: theme.mutedForeground, fontSize: 13, marginTop: 12 }}>
                  Khoản vay chưa được giải ngân
                </AppText>
              ) : (
                <>
                  <View style={[styles.detailList, { width: '100%', marginTop: 12 }]}>
                    {platformFeeAmount !== null ? (
                      <>
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{platformFeeLabel}</AppText>
                          <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(platformFeeAmount, locale)}</AppText>
                        </View>
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}
                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{netDisbursementLabel}</AppText>
                      <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                        {netDisbursementAmount === null ? 'Chưa có dữ liệu' : formatVnd(netDisbursementAmount, locale)}
                      </AppText>
                    </View>
                    {hasOutstanding ? (
                      <>
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Dư nợ gốc còn lại:</AppText>
                          <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(outstandingAmount, locale)}</AppText>
                        </View>
                      </>
                    ) : null}
                  </View>
                  <View style={{ alignSelf: 'flex-start', gap: 4, marginTop: 7 }}>
                    {platformFeeAmount !== null ? (
                      <FinancialExplanationSheet
                        locale={locale}
                        title="Phí nền tảng"
                        formulaLines={feeFormulaLines}
                        lines={[
                          ...(feeSnapshot?.percentageAmount != null ? [{ label: 'Phí theo tỷ lệ', amount: feeSnapshot.percentageAmount }] : []),
                          ...(feeSnapshot?.fixedAmount != null && feeSnapshot.fixedAmount > 0 ? [{ label: 'Phí cố định', amount: feeSnapshot.fixedAmount }] : []),
                          { label: 'Phí nền tảng', amount: platformFeeAmount },
                        ]}
                      />
                    ) : null}
                    {netDisbursementAmount !== null ? (
                      <FinancialExplanationSheet
                        locale={locale}
                        title={netDisbursementLabel.replace(/:$/, '')}
                        formulaLines={netDisbursementFormulaLines}
                        lines={[
                          { label: 'Số tiền vay', amount },
                          ...(platformFeeAmount !== null ? [{ label: 'Phí nền tảng', amount: platformFeeAmount }] : []),
                          { label: netDisbursementLabel.replace(/:$/, ''), amount: netDisbursementAmount },
                        ]}
                      />
                    ) : null}
                  </View>
                </>
              )}
            </View>

            <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
              <View style={styles.metricCol}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                <AppText style={[styles.metricVal, { color: '#10B981' }]}>
                  {formatRate(loan.annualInterestRate)}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'center' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>
                  {repaymentPeriodCount === null ? '—' : `${repaymentPeriodCount} kỳ`}
                </AppText>
              </View>

              <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

              <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>GÓP MỖI KỲ</AppText>
                <AppText style={[styles.metricVal, { color: theme.primary }]}>
                  {nextInstallmentAmount === null ? '—' : formatVnd(nextInstallmentAmount, locale)}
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

          {!isUndisbursedCancelled ? (
          <>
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

            {nextInstallmentAmount !== null ? (
              <View style={[styles.monthlyBanner, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : `${theme.primary}12`, borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : `${theme.primary}30` }]}>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.monthlyBannerLabel, { color: theme.mutedForeground }]}>
                    Số tiền kỳ này
                  </AppText>
                  <AppText style={[styles.monthlyBannerValue, { color: theme.primary }]}>
                    {formatVnd(nextInstallmentAmount, locale)} / kỳ
                  </AppText>
                  {officialSchedule?.nextInstallment ? <AppText style={{ color: theme.mutedForeground, fontSize: 10, marginTop: 3 }}>Kỳ {officialSchedule.nextInstallment.installmentNumber} · đến hạn {officialSchedule.nextInstallment.dueDate ? formatDate(officialSchedule.nextInstallment.dueDate, locale) : '—'}</AppText> : null}
                  <FinancialExplanationSheet
                    locale={locale}
                    title="Số tiền kỳ này"
                    formulaLines={installmentFormulaLines}
                    lines={[
                      ...(installmentPrincipal !== null && installmentPrincipal > 0 ? [{ label: 'Gốc kỳ này', amount: installmentPrincipal }] : []),
                      ...(installmentInterest !== null && installmentInterest > 0 ? [{ label: 'Lãi kỳ này', amount: installmentInterest }] : []),
                      ...(installmentFees !== null && installmentFees > 0 ? [{ label: 'Phí kỳ này', amount: installmentFees }] : []),
                      ...(installmentPenalty !== null && installmentPenalty > 0 ? [{ label: 'Khoản quá hạn kỳ này', amount: installmentPenalty }] : []),
                      { label: 'Tổng nghĩa vụ kỳ còn lại', amount: nextInstallmentAmount },
                    ]}
                  />
                </View>
                <Coins color={theme.primary} size={20} />
              </View>
            ) : null}

            {officialSchedule ? (
              <View style={[styles.monthlyBanner, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.08)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.24)' : '#A7F3D0' }]}>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.monthlyBannerLabel, { color: theme.mutedForeground }]}>LỊCH TRẢ NỢ · {officialSchedule.repaymentType === 'BULLET' ? 'TRẢ MỘT LẦN' : 'TRẢ GÓP'}</AppText>
                  <AppText style={[styles.monthlyBannerValue, { color: '#10B981' }]}>
                    {officialSchedule.fineractOutstanding?.total !== null && officialSchedule.fineractOutstanding?.total !== undefined
                      ? `Tổng nghĩa vụ còn lại: ${formatVnd(officialSchedule.fineractOutstanding.total, locale)}`
                      : `Tổng lịch còn lại: ${formatVnd(officialSchedule.remainingTotal, locale)}`}
                  </AppText>
                  {officialSchedule.nextInstallment ? <AppText style={{ color: theme.mutedForeground, fontSize: 10, marginTop: 3 }}>Kỳ {officialSchedule.nextInstallment.installmentNumber} · đến hạn {officialSchedule.nextInstallment.dueDate ? formatDate(officialSchedule.nextInstallment.dueDate, locale) : '—'}</AppText> : <AppText style={{ color: remainingOverdueCharges > 0 ? '#EF4444' : '#10B981', fontSize: 10, marginTop: 3 }}>{remainingOverdueCharges > 0 ? 'Còn khoản quá hạn được theo dõi riêng' : 'Đã hoàn tất nghĩa vụ'}</AppText>}
                  <View style={[styles.detailList, { marginTop: 10 }]}>
                    {officialSchedule.fineractOutstanding?.principal != null || officialSchedule.actualOutstandingPrincipal != null || officialSchedule.remainingPrincipal > 0 ? <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Gốc thực tế còn lại:</AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(officialSchedule.fineractOutstanding?.principal ?? officialSchedule.actualOutstandingPrincipal ?? officialSchedule.remainingPrincipal, locale)}</AppText>
                    </View> : null}
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                    {(officialSchedule.fineractOutstanding?.interest ?? officialSchedule.remainingInterest) > 0 ? <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Lãi còn lại:</AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(officialSchedule.fineractOutstanding?.interest ?? officialSchedule.remainingInterest, locale)}</AppText>
                    </View> : null}
                    {(officialSchedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0) > 0 ? (
                      <AppText style={{ color: theme.mutedForeground, fontSize: 10, marginTop: 3 }}>Trong đó, lãi kỳ quá hạn chưa trả: {formatVnd(officialSchedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0, locale)}</AppText>
                    ) : null}
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                    {(officialSchedule.fineractOutstanding?.penalties ?? officialSchedule.remainingPenalties) > 0 ? <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Khoản quá hạn còn nợ:</AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(officialSchedule.fineractOutstanding?.penalties ?? officialSchedule.remainingPenalties, locale)}</AppText>
                    </View> : null}
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                    {(officialSchedule.fineractOutstanding?.fees ?? officialSchedule.remainingFees) > 0 ? <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phí khác còn nợ:</AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(officialSchedule.fineractOutstanding?.fees ?? officialSchedule.remainingFees, locale)}</AppText>
                    </View> : null}
                  </View>
                  <FinancialExplanationSheet
                    locale={locale}
                    title="Cấu thành nghĩa vụ còn lại"
                    formulaLines={[
                      'Tổng nghĩa vụ còn lại = Gốc còn lại + Lãi còn lại + Phí + Khoản quá hạn',
                      `Tổng nghĩa vụ còn lại = ${formatVnd(officialSchedule.fineractOutstanding?.total ?? officialSchedule.remainingTotal, locale)}`,
                    ]}
                    lines={[
                      { label: 'Gốc thực tế còn lại', amount: officialSchedule.fineractOutstanding?.principal ?? officialSchedule.actualOutstandingPrincipal ?? officialSchedule.remainingPrincipal },
                      ...(officialSchedule.fineractOutstanding?.interest ?? officialSchedule.remainingInterest) > 0 ? [{ label: 'Lãi còn lại', amount: officialSchedule.fineractOutstanding?.interest ?? officialSchedule.remainingInterest }] : [],
                      ...(officialSchedule.fineractOutstanding?.penalties ?? officialSchedule.remainingPenalties) > 0 ? [{ label: 'Khoản quá hạn còn nợ', amount: officialSchedule.fineractOutstanding?.penalties ?? officialSchedule.remainingPenalties }] : [],
                      ...(officialSchedule.fineractOutstanding?.fees ?? officialSchedule.remainingFees) > 0 ? [{ label: 'Phí khác còn nợ', amount: officialSchedule.fineractOutstanding?.fees ?? officialSchedule.remainingFees }] : [],
                      { label: 'Tổng nghĩa vụ còn lại', amount: officialSchedule.fineractOutstanding?.total ?? officialSchedule.remainingTotal },
                    ]}
                    buttonLabel="Xem cấu thành số dư còn lại"
                  />
                </View>
                <ShieldCheck color="#10B981" size={20} />
              </View>
            ) : null}

            <View style={styles.costBreakdownRow}>
              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TIỀN GỐC</AppText>
                <AppText style={[styles.costVal, { color: theme.foreground }]}>
                  {formatVnd(officialSchedule?.totalPrincipal ?? preview?.totalPrincipal ?? amount, locale)}
                </AppText>
              </View>

              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>TỔNG LÃI DỰ KIẾN</AppText>
                <AppText style={[styles.costVal, { color: '#F59E0B' }]}>
                  {totalScheduledInterest === null ? 'Chưa có dữ liệu' : formatVnd(totalScheduledInterest, locale)}
                </AppText>
                <FinancialExplanationSheet
                  locale={locale}
                    title="Tổng lãi dự kiến"
                    formulaLines={totalScheduledInterest === null ? [] : [`Tổng lãi dự kiến = ${formatVnd(totalScheduledInterest, locale)}`]}
                    lines={totalScheduledInterest === null ? [] : [{ label: 'Tổng lãi dự kiến', amount: totalScheduledInterest }]}
                />
              </View>

              <View style={[styles.costBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>PHÍ NỀN TẢNG</AppText>
                <AppText style={[styles.costVal, { color: theme.mutedForeground }]}>
                  {platformFeeAmount === null ? 'Chưa có dữ liệu' : formatVnd(platformFeeAmount, locale)}
                </AppText>
                <AppText style={{ color: theme.mutedForeground, fontSize: 9, marginTop: 3 }}>
                  {hasDisbursed ? 'Đã khấu trừ khi giải ngân' : 'Dự kiến khấu trừ khi giải ngân'}
                </AppText>
              </View>
            </View>

            <View style={styles.detailList}>
              {totalLoanCost !== null ? (
                <>
                  <View style={styles.detailRow}>
                    <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng chi phí vay:</AppText>
                    <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(totalLoanCost, locale)}</AppText>
                  </View>
                  <FinancialExplanationSheet
                    locale={locale}
                    title="Tổng chi phí vay"
                    formulaLines={totalCostFormulaLines}
                    lines={[
                      ...(totalScheduledInterest !== null ? [{ label: 'Tổng lãi dự kiến', amount: totalScheduledInterest }] : []),
                      ...(platformFeeAmount !== null ? [{ label: 'Phí nền tảng', amount: platformFeeAmount }] : []),
                      ...(otherScheduleFees !== null ? [{ label: 'Phí khác', amount: otherScheduleFees }] : []),
                      { label: 'Tổng chi phí vay', amount: totalLoanCost },
                    ]}
                  />
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                </>
              ) : null}

              {totalScheduledRepayment !== null ? (
                <View style={styles.detailRow}>
                  <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>
                    {officialSchedule ? 'Tổng nghĩa vụ còn lại:' : 'Tổng tiền dự kiến:'}
                  </AppText>
                  <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                    {formatVnd(remainingScheduledAmount ?? totalScheduledRepayment, locale)}
                  </AppText>
                </View>
              ) : null}
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Chu kỳ trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {repaymentFrequency}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương pháp tính lãi:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatInterestMethod(loan.productInterestType)}
                </AppText>
              </View>
              <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

              <View style={styles.detailRow}>
                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phương thức trả nợ:</AppText>
                <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                  {formatRepaymentMethod(loan.productAmortizationType)}
                </AppText>
              </View>
            </View>
          </View>
          </>
          ) : null}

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
          {/* Section: Thông tin hoàn tất khoản vay (nếu đã tất toán) */}
          {['REPAID', 'SETTLED'].includes(loan.status) ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5' }]}>
                    <CheckCircle2 color="#10B981" size={15} strokeWidth={2.4} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                      {loanCompletionLabel(loan.completion?.type)}
                    </AppText>
                    <AppText style={[styles.sectionSubtitle, { color: theme.mutedForeground }]}>
                      Khoản vay đã hoàn thành mọi nghĩa vụ thanh toán
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={[styles.completionDetailCard, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.06)' : '#F0FDF4', borderColor: isDark ? 'rgba(16, 185, 129, 0.2)' : '#BBF7D0' }]}>
                {loan.completion?.type === 'SCHEDULE_COMPLETED' ? (
                  <View style={{ gap: 4 }}>
                    <AppText style={{ fontSize: 11.5, fontWeight: '700', color: isDark ? '#A7F3D0' : '#065F46' }}>
                      Hình thức: Trả đủ theo lịch
                    </AppText>
                    <AppText style={{ fontSize: 11, color: theme.mutedForeground }}>
                      Đã thanh toán đủ {loan.completion.paidInstallments}/{loan.completion.totalInstallments} kỳ theo thỏa thuận vay vốn.
                    </AppText>
                  </View>
                ) : null}

                {loan.completion?.type === 'MATURITY_FULL_PAYMENT' ? (
                  <View style={{ gap: 4 }}>
                    <AppText style={{ fontSize: 11.5, fontWeight: '700', color: isDark ? '#A7F3D0' : '#065F46' }}>
                      Hình thức: Hoàn tất tại ngày đáo hạn
                    </AppText>
                    <AppText style={{ fontSize: 11, color: theme.mutedForeground }}>
                      Đã tất toán toàn bộ gốc và lãi còn lại tại kỳ cuối cùng.
                    </AppText>
                  </View>
                ) : null}

                {loan.completion?.type === 'EARLY_SETTLEMENT' ? (
                  <View style={{ gap: 5 }}>
                    <AppText style={{ fontSize: 11.5, fontWeight: '700', color: isDark ? '#A7F3D0' : '#065F46' }}>
                      Hình thức: Tất toán trước hạn
                    </AppText>
                    <AppText style={{ fontSize: 10.5, color: theme.mutedForeground }}>
                      Ngày tất toán: {formatDate(loan.completion.completedAt, locale)}
                    </AppText>
                    {loan.completion.installmentsPaidBeforeSettlement != null ? (
                      <AppText style={{ fontSize: 10.5, color: theme.mutedForeground }}>
                        Số kỳ đã đóng trước đó: {loan.completion.installmentsPaidBeforeSettlement} kỳ
                      </AppText>
                    ) : null}
                    {loan.completion.earlySettlementFee != null && loan.completion.earlySettlementFee > 0 ? (
                      <AppText style={{ fontSize: 10.5, color: theme.mutedForeground }}>
                        Phí trả nợ trước hạn: {formatVnd(loan.completion.earlySettlementFee, locale)}
                      </AppText>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Section: Nút mở màn hình Lịch sử thanh toán riêng */}
          {hasDisbursed ? (
            <View style={[styles.sectionBlock, { borderBottomColor: dividerColor, paddingBottom: 16 }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/payment-history?loanId=${loan.id}`)}
                style={[
                  styles.paymentHistoryEntryCard,
                  {
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.08)' : '#EFF6FF',
                    borderColor: isDark ? 'rgba(59, 130, 246, 0.25)' : '#BFDBFE',
                  },
                ]}
              >
                <View style={styles.paymentHistoryEntryLeft}>
                  <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.16)' : '#DBEAFE' }]}>
                    <History color="#3B82F6" size={15} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.paymentHistoryEntryTitle, { color: theme.foreground }]}>
                      Lịch sử thanh toán
                    </AppText>
                    <AppText style={[styles.paymentHistoryEntrySub, { color: theme.mutedForeground }]}>
                      {['REPAID', 'SETTLED'].includes(loan.status)
                        ? `Đã hoàn tất ${loan.completion?.paidInstallments ?? loan.repaymentHistory?.filter(p => p.paid).length ?? 0}/${loan.completion?.totalInstallments ?? loan.repaymentHistory?.length ?? loan.termMonths ?? 0} kỳ · Bấm để xem chi tiết`
                        : 'Xem chi tiết tiến độ và sao kê từng kỳ'}
                    </AppText>
                  </View>
                </View>

                <View style={styles.paymentHistoryEntryBtn}>
                  <AppText style={{ color: '#3B82F6', fontSize: 11, fontWeight: '700' }}>
                    Xem chi tiết
                  </AppText>
                  <ChevronRight color="#3B82F6" size={13} strokeWidth={2.5} />
                </View>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {hasBottomActions ? (
        <View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && Math.abs(h - bottomBarHeight) > 1) {
              setBottomBarHeight(h);
            }
          }}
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
          ) : ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(loan.status) ? (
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
                onPress={() => {
                  if (rescheduleEligibility?.activeRequest) {
                    router.push(`/loans/reschedule-status?loanId=${loan.id}&requestId=${rescheduleEligibility.activeRequest.id}`);
                    return;
                  }
                  if (!rescheduleEligibility?.eligible) {
                      const messages: Record<string, string> = {
                        OPEN_REQUEST_EXISTS: 'Khoản vay đang có một yêu cầu cơ cấu chưa kết thúc.',
                        DISBURSEMENT_DATE_UNAVAILABLE: 'Chưa xác định được ngày giải ngân của khoản vay.',
                        NO_UNPAID_INSTALLMENT: 'Khoản vay không còn kỳ chưa thanh toán.',
                        OVERDUE_LIMIT_EXCEEDED: 'Kỳ bắt đầu đã quá hạn hơn 7 ngày. Vui lòng liên hệ bộ phận hỗ trợ để được hướng dẫn.',
                        MAX_TERM_EXCEEDED: 'Không thể lập phương án trong giới hạn thời hạn khoản vay tối đa 24 tháng.',
                      };
                    Alert.alert(
                      'Không thể gửi yêu cầu cơ cấu',
                      rescheduleEligibility
                        ? messages[rescheduleEligibility.blockedReason ?? ''] ?? 'Khoản vay hiện không đủ điều kiện cơ cấu.'
                        : 'Chưa thể kiểm tra điều kiện cơ cấu. Vui lòng tải lại trang.',
                    );
                    return;
                  }
                  router.push(`/loans/restructuring-request?loanId=${loan.id}`);
                }}
                style={[
                  styles.restructuringActionBtn,
                  {
                    backgroundColor: isDark ? 'rgba(139, 92, 246, 0.12)' : '#F5F3FF',
                    borderColor: isDark ? 'rgba(139, 92, 246, 0.35)' : '#C4B5FD',
                  },
                ]}
              >
                <Repeat2 color="#8B5CF6" size={15} />
                <AppText numberOfLines={1} style={styles.restructuringActionBtnText}>{rescheduleEligibility?.activeRequest ? 'Xem yêu cầu cơ cấu' : 'Xin cơ cấu thời hạn trả nợ'}</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/payoff?loanId=${loan.id}`)}
                style={[styles.payoffActionBtn, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.3)' : '#A7F3D0' }]}
              >
                <CheckCircle2 color="#10B981" size={15} />
                <AppText numberOfLines={1} style={styles.payoffActionBtnText}>Tất toán khoản vay</AppText>
              </TouchableOpacity>
            </View>
          ) : loan.status === 'REPAID' || loan.status === 'SETTLED' ? (
            <View style={{ gap: 8 }}>
              <View style={[styles.closedBadge, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : '#A7F3D0' }]}>
                <CheckCircle2 color="#10B981" size={15} />
                <AppText style={{ color: '#10B981', fontSize: 12, fontWeight: '700' }}>{loanCompletionLabel(loan.completion?.type)}</AppText>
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
    paddingBottom: 20,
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
    paddingHorizontal: 12,
  },
  restructuringActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  restructuringActionBtnText: {
    color: '#8B5CF6',
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    lineHeight: 18,
    textAlign: 'center',
  },
  payoffActionBtnText: {
    color: '#059669',
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    lineHeight: 18,
    textAlign: 'center',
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
  completionDetailCard: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    marginTop: 8,
  },
  paymentHistoryEntryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  paymentHistoryEntryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  paymentHistoryEntryTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  paymentHistoryEntrySub: {
    fontSize: 10,
    marginTop: 2,
  },
  paymentHistoryEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
});
