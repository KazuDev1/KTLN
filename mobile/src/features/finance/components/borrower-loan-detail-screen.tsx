import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { loanCompletionLabel } from '../utils/loan-completion-display';
import { overdueObligationDisplayRows } from '../utils/overdue-obligation-display';
import { useCallback, useRef, useState } from 'react';
import {
Alert,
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
Calendar,
Check,
CheckCircle2,
ChevronDown,
ChevronRight,
ChevronUp,
Clock3,
CreditCard,
FileCheck,
FileText,
History,
Info,
ReceiptText,
RefreshCw,
Repeat2,X
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner, SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/components/navigation/app-header';
import {
apiErrorMessage,
financeApi,
type ApiOfficialRepaymentSchedule,
type ApiLoanDetail,
type ApiRescheduleEligibility,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate as formatDate, formatVnd } from '@/features/finance/utils/formatters';
import { getAiScoringDetails } from '@/features/finance/utils/ai-scoring';
import { getOverdueTypeLabel, getRepaymentStatusLabel } from '@/features/finance/utils/overdue';
import { FinancialExplanationSheet, type FinancialExplanationLine } from '@/features/finance/components/financial-explanation-sheet';
import { LoanSchedulePreviewModal, type SchedulePreviewTab } from '@/features/finance/components/loan-schedule-preview-modal';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { hasSigningAgreement, needsApplicationConfirmation, signingRoute } from '@/features/finance/utils/contract-signing';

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
  if (normalized.includes('principal')) return 'Trả gốc đều, lãi giảm dần';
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
  const { contentMaxWidth, horizontalPadding, isCompact } = useResponsive();
  const { locale, t } = useI18n();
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
  const [showLoanTerms, setShowLoanTerms] = useState(false);
  const [previewModalTab, setPreviewModalTab] = useState<SchedulePreviewTab | null>(null);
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
      const data = await financeApi.borrowerLoanDetail(loanId);
      if (gen !== generationRef.current) return;
      const canCheckEligibility = ['ACTIVE', 'OVERDUE'].includes(data.status);
      const hasSchedule = canCheckEligibility || data.status === 'COMPLETED';
      const [schedule, eligibility] = await Promise.all([
        hasSchedule ? financeApi.officialSchedule(loanId).catch(() => null) : null,
        canCheckEligibility ? financeApi.rescheduleEligibility(loanId).catch(() => null) : null,
      ]);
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
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 14 }}>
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
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 12 }}>
            Không thể tải thông tin khoản vay
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 13 }}>
            {apiErrorMessage(error)}
          </AppText>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => void fetchLoan()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color={modernBankingColors.white} size={13} />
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
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 12 }}>
            Khoản vay không tồn tại
          </AppText>
          <AppText color="mutedForeground" style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 32, fontSize: 13 }}>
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
  const deferredSigning = loan.contractFlowVersion === 2;
  const needsConfirmation = needsApplicationConfirmation(loan);
  const awaitingSignatures = deferredSigning && loan.status === 'FUNDED' && loan.signingStatus === 'PENDING';
  const isPendingSignature =
    !deferredSigning &&
    loan.status === 'APPLICATION' &&
    (loan.applicationStep === 'DRAFT' ||
      loan.applicationStep === 'SIGNATURE' ||
      !isApplicationSigned);
  const isActiveRepaymentStatus = ['ACTIVE', 'OVERDUE'].includes(loan.status);
  const hasBottomActions =
    needsConfirmation ||
    awaitingSignatures ||
    isPendingSignature ||
    isActiveRepaymentStatus ||
    loan.status === 'COMPLETED';

  const bottomInset = Math.max(insets.bottom, 12);
  const defaultBottomPadding = !hasBottomActions
    ? 24
    : loan.status === 'COMPLETED'
      ? 40 + 8 + bottomInset + 16
      : 44 + 8 + bottomInset + 16;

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
    ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status),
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
  const repaymentJourneyDate = loan.status === 'COMPLETED'
    ? journey?.settledAt ?? loan.settledAt
    : journey?.repaymentDate;
  const loanCode = loan.referenceCode || (loan.id ? `#${loan.id.slice(-4).toUpperCase()}` : '#0000');

  const isRejected = loan.status === 'STOPPED' && loan.decisionOutcome === 'REJECTED';
  const isCancelled = loan.status === 'STOPPED' && loan.decisionOutcome !== 'REJECTED';
  const isFundingExpired = isCancelled && loan.cancellationReason === 'FUNDING_EXPIRED';
  const isUndisbursedCancelled = isCancelled && !hasDisbursed;
  const timeRemaining = fundingTimeRemaining(loan.fundingExpiresAt);
  const completed = loan.status === 'COMPLETED';
  const stopped = loan.status === 'STOPPED';
  const stageByStatus: Partial<Record<ApiLoanDetail['status'], number>> = {
    APPLICATION: needsConfirmation || loan.applicationStep === 'DRAFT' || loan.applicationStep === 'SIGNATURE' ? 0 : 1,
    FUNDING: 2,
    FUNDED: 3,
    ACTIVE: 4,
    OVERDUE: 4,
  };
  const currentStage = isRejected ? 1
    : isFundingExpired ? 2
      : isCancelled ? (hasDisbursed ? 4 : journey?.fundingStartedAt || loan.fundingStartedAt ? 2 : journey?.submittedAt || loan.submittedAt ? 1 : 0)
        : isPendingSignature ? 0
          : stageByStatus[loan.status];
  const vi = locale === 'vi';
  const stages = [
    { title: deferredSigning ? t('finance.loanApplicationReview.submit') : vi ? 'Ký và nộp hồ sơ' : 'Sign and submit', date: journey?.submittedAt || loan.submittedAt },
    { title: vi ? 'Thẩm định hồ sơ' : 'Application review', date: aiInfo.assessedAt || journey?.assessedAt },
    { title: vi ? 'Gọi vốn' : 'Funding', date: journey?.fundingStartedAt || loan.fundingStartedAt },
    { title: awaitingSignatures ? t('signing.sign') : vi ? 'Giải ngân' : 'Disbursement', date: journey ? journey.disbursedAt : loan.actualDisbursementDate },
    { title: vi ? 'Trả nợ và tất toán' : 'Repayment and settlement', date: repaymentJourneyDate },
  ];
  const stageHint = isRejected ? (vi ? 'Hồ sơ bị từ chối' : 'Application rejected')
    : needsConfirmation ? t('signing.confirmApplication')
    : awaitingSignatures ? t('signing.unsigned')
    : loan.signingStatus === 'DECLINED' ? t('signing.declined')
    : loan.signingStatus === 'EXPIRED' ? t('signing.expired')
    : isFundingExpired ? (vi ? 'Hết hạn gọi vốn' : 'Funding expired')
      : isCancelled ? (vi ? 'Khoản vay đã hủy' : 'Loan cancelled')
        : isPendingSignature ? (vi ? 'Chờ ký hồ sơ' : 'Awaiting signature')
          : currentStage === 1 && aiInfo.status === 'COMPLETED'
            ? (vi ? 'AI đã chấm điểm · Chờ phê duyệt hồ sơ' : 'AI scoring complete · Awaiting approval')
            : loan.status === 'FUNDING' ? (vi ? `Đã huy động ${fundingProgress}%` : `${fundingProgress}% funded`)
              : loan.status === 'FUNDED' && ['FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.disbursementStatus ?? '')
                ? (vi ? 'Giải ngân cần được xử lý' : 'Disbursement needs attention')
                : isDefaulted ? (vi ? 'Khoản vay đã chuyển nợ xấu' : 'Loan in default')
                  : loan.status === 'OVERDUE' ? (vi ? 'Có kỳ trả nợ quá hạn' : 'Repayment overdue')
                    : undefined;

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)';
  const productName = loan.loanProductName === 'P2P Consumer Loan'
    ? t('finance.loanProducts.P2PC.name')
    : loan.loanProductName;
  const purpose = loan.purpose === 'P2P Consumer Loan' ? productName : loan.purpose;
  const primaryLoanTitle = purpose || productName || t('ui.loan.loanPurposeDefault');
  const secondaryLoanSubtitle =
    productName && productName !== primaryLoanTitle ? productName : null;
  const totalRemainingObligation = officialSchedule
    ? (officialSchedule.fineractOutstanding?.total ?? officialSchedule.remainingTotal)
    : null;
  const remainingPrincipalDisplay = officialSchedule
    ? (officialSchedule.fineractOutstanding?.principal ??
      officialSchedule.actualOutstandingPrincipal ??
      officialSchedule.remainingPrincipal)
    : outstandingAmount;
  const remainingInterestDisplay = officialSchedule
    ? (officialSchedule.fineractOutstanding?.interest ?? officialSchedule.remainingInterest)
    : 0;
  const remainingPenaltiesDisplay = officialSchedule
    ? (officialSchedule.fineractOutstanding?.penalties ?? officialSchedule.remainingPenalties)
    : 0;
  const remainingFeesDisplay = officialSchedule
    ? (officialSchedule.fineractOutstanding?.fees ?? officialSchedule.remainingFees)
    : 0;

  const handleOpenReschedule = () => {
    if (rescheduleEligibility?.activeRequest) {
      router.push(
        `/loans/reschedule-status?loanId=${loan.id}&requestId=${rescheduleEligibility.activeRequest.id}`,
      );
      return;
    }
    if (!rescheduleEligibility?.eligible) {
      const messages: Record<string, string> = {
        OPEN_REQUEST_EXISTS: 'Khoản vay đang có một yêu cầu cơ cấu chưa kết thúc.',
        DISBURSEMENT_DATE_UNAVAILABLE: 'Chưa xác định được ngày giải ngân của khoản vay.',
        NO_UNPAID_INSTALLMENT: 'Khoản vay không còn kỳ chưa thanh toán.',
        OVERDUE_LIMIT_EXCEEDED:
          'Kỳ bắt đầu đã quá hạn hơn 7 ngày. Vui lòng liên hệ bộ phận hỗ trợ để được hướng dẫn.',
        MAX_TERM_EXCEEDED:
          'Không thể lập phương án trong giới hạn thời hạn khoản vay tối đa 24 tháng.',
      };
      Alert.alert(
        'Không thể gửi yêu cầu cơ cấu',
        rescheduleEligibility
          ? messages[rescheduleEligibility.blockedReason ?? ''] ??
          'Khoản vay hiện không đủ điều kiện cơ cấu.'
          : 'Chưa thể kiểm tra điều kiện cơ cấu. Vui lòng tải lại trang.',
      );
      return;
    }
    router.push(`/loans/restructuring-request?loanId=${loan.id}`);
  };

  const hasFinalContract =
    loan.fundedContractStatus === 'ACTIVE' ||
    loan.fundedContractStatus === 'COMPLETED' ||
    ['ACTIVE', 'OVERDUE', 'COMPLETED'].includes(loan.status);
  const canViewSignedContract = deferredSigning ? hasSigningAgreement(loan) :
    !isPendingSignature &&
    !(loan.status === 'APPLICATION' && loan.applicationStep === 'DRAFT') &&
    (isApplicationSigned ||
      hasFinalContract ||
      hasDisbursed ||
      ['FUNDING', 'FUNDED'].includes(loan.status));
  const canViewOfficialSchedule = hasDisbursed;
  const hasSchedulePreview = Boolean(
    preview && Array.isArray(preview.installments) && preview.installments.length > 0,
  );
  const hasOverduePreview = Boolean(hasSchedulePreview && preview?.overduePreview);

  const primaryIconBg = isDark ? 'rgba(59, 130, 246, 0.16)' : modernBankingColors.primaryLight;
  const primaryIconColor = isDark ? theme.primary : modernBankingColors.primary;
  const handleViewContract = () => {
    if (deferredSigning) return router.push(signingRoute(loan.id));
    router.push({
      pathname: '/(app)/loans/contract-viewer',
      params: {
        ...(hasFinalContract ? { final: 'true' } : {}),
        loanId: loan.id,
      },
    });
  };
  const utilityRows = [
    ...(canViewSignedContract
      ? [{
          key: 'contract',
          label: awaitingSignatures ? t('signing.viewProgress') : t('finance.loanApplicationReview.viewContract'),
          icon: FileText,
          iconBg: primaryIconBg,
          iconColor: primaryIconColor,
          onPress: handleViewContract,
        }]
      : []),
    ...(canViewOfficialSchedule
      ? [{
          key: 'official-schedule',
          label: 'Lịch trả nợ chính thức',
          icon: Calendar,
          iconBg: primaryIconBg,
          iconColor: primaryIconColor,
          onPress: () => router.push(`/loans/repayment-schedule?loanId=${loan.id}`),
        }]
      : []),
    ...(hasSchedulePreview
      ? [{
          key: 'preview-schedule',
          label: 'Lịch trả nợ dự kiến',
          icon: Calendar,
          iconBg: primaryIconBg,
          iconColor: primaryIconColor,
          onPress: () => setPreviewModalTab('schedule'),
        }]
      : []),
    ...(hasOverduePreview
      ? [{
          key: 'overdue-preview',
          label: 'Mô phỏng quá hạn',
          icon: Clock3,
          iconBg: isDark ? 'rgba(245, 158, 11, 0.16)' : modernBankingColors.warningBackground,
          iconColor: isDark ? '#FBBF24' : modernBankingColors.warning,
          onPress: () => setPreviewModalTab('overdue'),
        }]
      : []),
    ...(hasDisbursed
      ? [{
          key: 'payment-history',
          label: 'Lịch sử thanh toán',
          icon: History,
          iconBg: primaryIconBg,
          iconColor: primaryIconColor,
          onPress: () => router.push(`/loans/payment-history?loanId=${loan.id}`),
        }]
      : []),
    ...(isActiveRepaymentStatus
      ? [
          {
            key: 'payoff',
            label: 'Tất toán khoản vay',
            icon: CheckCircle2,
            iconBg: isDark ? 'rgba(16, 185, 129, 0.14)' : modernBankingColors.successBackground,
            iconColor: modernBankingColors.success,
            onPress: () => router.push(`/loans/payoff?loanId=${loan.id}`),
          },
          {
            key: 'reschedule',
            label: rescheduleEligibility?.activeRequest
              ? 'Xem yêu cầu cơ cấu'
              : 'Xin cơ cấu thời hạn trả nợ',
            icon: Repeat2,
            iconBg: primaryIconBg,
            iconColor: primaryIconColor,
            onPress: handleOpenReschedule,
          },
        ]
      : []),
  ];

  const isErrorHighlight =
    stopped ||
    isDefaulted ||
    loan.status === 'OVERDUE' ||
    (loan.status === 'FUNDED' && ['FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.disbursementStatus ?? ''));

  const roadmapBadgeText = completed
    ? `${stages.length}/${stages.length} · ${vi ? 'Hoàn tất' : 'Completed'}`
    : stopped
      ? isRejected
        ? (vi ? 'Bị từ chối' : 'Rejected')
        : (vi ? 'Đã dừng' : 'Stopped')
      : currentStage !== undefined
        ? `${vi ? 'Bước' : 'Step'} ${currentStage + 1}/${stages.length}`
        : (vi ? 'Chưa xác định' : 'Unknown');

  const roadmapBadgeBg = completed
    ? (isDark ? 'rgba(16, 185, 129, 0.14)' : modernBankingColors.successBackground)
    : isErrorHighlight
      ? (isDark ? 'rgba(239, 68, 68, 0.14)' : modernBankingColors.errorBackground)
      : currentStage !== undefined
        ? (isDark ? 'rgba(59, 130, 246, 0.16)' : modernBankingColors.primaryLight)
        : (isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary);

  const roadmapBadgeBorder = completed
    ? (isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border)
    : isErrorHighlight
      ? (isDark ? 'rgba(239, 68, 68, 0.35)' : modernBankingColors.border)
      : currentStage !== undefined
        ? (isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE')
        : theme.border;

  const roadmapBadgeColor = completed
    ? modernBankingColors.success
    : isErrorHighlight
      ? modernBankingColors.error
      : currentStage !== undefined
        ? theme.primary
        : theme.mutedForeground;

  const roadmapCard = (
    <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border }]}>
      <View style={styles.roadmapHeader}>
        <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
          {vi ? 'Tiến độ khoản vay' : 'Loan progress'}
        </AppText>
        <View style={[styles.roadmapBadge, { backgroundColor: roadmapBadgeBg, borderColor: roadmapBadgeBorder }]}>
          <AppText style={[styles.roadmapBadgeText, { color: roadmapBadgeColor }]}>
            {roadmapBadgeText}
          </AppText>
        </View>
      </View>

      <View style={styles.roadmapList}>
        {stages.map((stage, index) => {
          const done = completed || (currentStage !== undefined && index < currentStage && (!isCancelled || Boolean(stage.date)));
          const current = !completed && index === currentStage;
          const isStepError =
            current &&
            (stopped ||
              isDefaulted ||
              loan.status === 'OVERDUE' ||
              (loan.status === 'FUNDED' && ['FAILED', 'RECONCILIATION_REQUIRED'].includes(loan.disbursementStatus ?? '')));
          const activeColor = isStepError ? modernBankingColors.error : theme.primary;
          const isLast = index === stages.length - 1;

          return (
            <View key={stage.title} style={styles.roadmapRow}>
              <View style={styles.roadmapRail}>
                {done ? (
                  <View style={[styles.roadmapNodeDone, { backgroundColor: modernBankingColors.success }]}>
                    <Check color={modernBankingColors.white} size={11} strokeWidth={3} />
                  </View>
                ) : current ? (
                  <View style={[styles.roadmapNodeCurrent, { backgroundColor: `${activeColor}18`, borderColor: activeColor }]}>
                    <View style={[styles.roadmapNodeDot, { backgroundColor: activeColor }]} />
                  </View>
                ) : (
                  <View style={[styles.roadmapNodePending, { backgroundColor: theme.background, borderColor: theme.border }]}>
                    <AppText style={[styles.roadmapNodeNum, { color: theme.mutedForeground }]}>
                      {index + 1}
                    </AppText>
                  </View>
                )}
                {!isLast ? (
                  <View
                    style={[
                      styles.roadmapConnector,
                      { backgroundColor: done ? modernBankingColors.success : theme.border },
                    ]}
                  />
                ) : null}
              </View>

              <View style={[styles.roadmapContent, { paddingBottom: isLast ? 2 : 14 }]}>
                <View style={styles.roadmapTitleRow}>
                  <AppText
                    style={[
                      styles.roadmapTitle,
                      {
                        color: isStepError
                          ? modernBankingColors.error
                          : current || done
                            ? theme.foreground
                            : theme.mutedForeground,
                        fontWeight: current ? '700' : done ? '600' : '500',
                      },
                    ]}
                  >
                    {stage.title}
                  </AppText>
                  {(done || current) && stage.date ? (
                    <AppText style={[styles.roadmapDate, { color: theme.mutedForeground }]}>
                      {formatDate(stage.date, locale)}
                    </AppText>
                  ) : null}
                </View>

                {current ? (
                  <AppText style={[styles.roadmapHint, { color: activeColor }]}>
                    {stageHint ?? (vi ? 'Đang thực hiện' : 'In progress')}
                  </AppText>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );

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
            paddingHorizontal: horizontalPadding,
          },
        ]}
        refreshControl={
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={onRefresh}
            progressBackgroundColor={theme.surface}
            refreshing={refreshing}
            tintColor={theme.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >

        <View style={[styles.contentWrap, { maxWidth: contentMaxWidth }]}>
          {(isDefaulted || overdueDays > 0 || remainingOverdueCharges > 0) ? (
            <View style={{ marginBottom: 8, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: modernBankingColors.border, backgroundColor: isDark ? 'rgba(239, 68, 68, 0.10)' : modernBankingColors.errorBackground }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <AlertCircle color={modernBankingColors.error} size={16} />
                <AppText style={{ color: modernBankingColors.error, fontSize: 14, fontWeight: '700' }}>
                  {isDefaulted ? 'Khoản vay đã chuyển nợ xấu theo chính sách hệ thống' : getOverdueTypeLabel(overdueType) ?? getRepaymentStatusLabel(repaymentStatus) ?? 'Khoản vay quá hạn'}
                </AppText>
              </View>
              {overdueObligationDisplayRows(officialSchedule?.obligation).map(row => <AppText key={row.label} style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>{row.label}: {formatVnd(row.amount, locale)}</AppText>)}
              {overdueDays > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 7 }}>Quá hạn {overdueDays} ngày.</AppText> : null}
              {overdueBreakdown?.overduePrincipalOutstanding != null ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Gốc thuộc các kỳ quá hạn: {formatVnd(overdueBreakdown.overduePrincipalOutstanding, locale)}</AppText> : null}
              {overdueBreakdown?.overdueInstallmentInterestOutstanding != null ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Lãi đến hạn chưa trả: {formatVnd(overdueBreakdown.overdueInstallmentInterestOutstanding, locale)}</AppText> : null}
              {(overdueBreakdown?.providerPenaltyOutstanding ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Khoản quá hạn đã ghi nhận: {formatVnd(overdueBreakdown?.providerPenaltyOutstanding ?? 0, locale)}</AppText> : null}
              {(officialSchedule?.unpostedOverdueCharges ?? 0) > 0 ? <AppText style={{ color: theme.foreground, fontSize: 13, marginTop: 4 }}>Khoản quá hạn đang được xác nhận: {formatVnd(officialSchedule?.unpostedOverdueCharges ?? 0, locale)}</AppText> : null}
              <AppText style={{ color: theme.mutedForeground, fontSize: 13, lineHeight: 20, marginTop: 6 }}>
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
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.iconSquare, { backgroundColor: modernBankingColors.errorBackground }]}>
                    <ReceiptText color={modernBankingColors.error} size={15} />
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
          {/* Block 1: Kỳ thanh toán hiện tại (khi đang trong quá trình trả nợ) */}
          {isActiveRepaymentStatus && nextInstallmentAmount !== null ? (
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
              renderTrigger={(onPress) => (
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={onPress}
                  style={[
                    styles.sectionBlock,
                    {
                      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.12)' : `${theme.primary}0D`,
                      borderColor: isDark ? 'rgba(59, 130, 246, 0.3)' : `${theme.primary}30`,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <View style={styles.currentDueTopRow}>
                    <AppText style={[styles.currentDueLabel, { color: theme.mutedForeground }]}>
                      {officialSchedule?.nextInstallment
                        ? `Kỳ ${officialSchedule.nextInstallment.installmentNumber} · Đến hạn ${officialSchedule.nextInstallment.dueDate ? formatDate(officialSchedule.nextInstallment.dueDate, locale) : '—'}`
                        : 'Số tiền kỳ này'}
                    </AppText>
                    <Info color={theme.primary} size={15} />
                  </View>
                  <AppText style={[styles.currentDueAmount, { color: theme.primary }]}>
                    {formatVnd(nextInstallmentAmount, locale)}
                  </AppText>
                </TouchableOpacity>
              )}
            />
          ) : null}

          {/* Block 2: Tổng quan khoản vay & dư nợ */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border }]}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroHeaderLeft}>
                <View style={{ flex: 1 }}>
                  <AppText numberOfLines={1} style={[styles.heroTitle, { color: theme.foreground }]}>
                    {primaryLoanTitle}
                  </AppText>
                  {secondaryLoanSubtitle ? (
                    <AppText style={[styles.heroSubTitle, { color: theme.mutedForeground }]}>
                      {secondaryLoanSubtitle}
                    </AppText>
                  ) : null}
                </View>
              </View>
            </View>

            {isActiveRepaymentStatus && officialSchedule ? (
              <>
                <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                  <View style={styles.metricCol}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: modernBankingColors.success }]}>
                      {formatRate(loan.annualInterestRate)}
                    </AppText>
                  </View>

                  <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                  <View style={[styles.metricCol, { alignItems: 'center' }]}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
                      {repaymentPeriodCount === null ? '—' : `${repaymentPeriodCount} kỳ`}
                    </AppText>
                  </View>

                  <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                  <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>CÒN LẠI</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.primary }]}>
                      {totalRemainingObligation === null ? '—' : formatVnd(totalRemainingObligation, locale)}
                    </AppText>
                  </View>
                </View>

                <View style={[styles.detailList, { marginTop: 10 }]}>
                  <FinancialExplanationSheet
                    locale={locale}
                    title="Dư nợ gốc còn lại"
                    formulaLines={[
                      'Dư nợ gốc còn lại = Số tiền vay − Gốc đã trả',
                      `${formatVnd(amount, locale)} − ${formatVnd(Math.max(0, amount - remainingPrincipalDisplay), locale)} = ${formatVnd(remainingPrincipalDisplay, locale)}`,
                    ]}
                    lines={[
                      { label: 'Số tiền vay', amount },
                      { label: 'Gốc đã trả', amount: Math.max(0, amount - remainingPrincipalDisplay) },
                      { label: 'Dư nợ gốc còn lại', amount: remainingPrincipalDisplay },
                    ]}
                    renderTrigger={(onPress) => (
                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.7}
                        onPress={onPress}
                        style={styles.detailRow}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Gốc còn lại:</AppText>
                          <Info color={theme.primary} size={13} />
                        </View>
                        <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                          {formatVnd(remainingPrincipalDisplay, locale)}
                        </AppText>
                      </TouchableOpacity>
                    )}
                  />
                  {remainingInterestDisplay > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Lãi còn lại:</AppText>
                        <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                          {formatVnd(remainingInterestDisplay, locale)}
                        </AppText>
                      </View>
                      {(officialSchedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0) > 0 ? (
                        <AppText style={{ color: theme.mutedForeground, fontSize: 12.5, marginBottom: 4 }}>
                          Trong đó, lãi kỳ quá hạn chưa trả: {formatVnd(officialSchedule.overdueBreakdown?.overdueInstallmentInterestOutstanding ?? 0, locale)}
                        </AppText>
                      ) : null}
                    </>
                  ) : null}
                  {remainingPenaltiesDisplay > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Khoản quá hạn còn nợ:</AppText>
                        <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                          {formatVnd(remainingPenaltiesDisplay, locale)}
                        </AppText>
                      </View>
                    </>
                  ) : null}
                  {remainingFeesDisplay > 0 ? (
                    <>
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Phí khác còn nợ:</AppText>
                        <AppText style={[styles.detailVal, { color: theme.foreground }]}>
                          {formatVnd(remainingFeesDisplay, locale)}
                        </AppText>
                      </View>
                    </>
                  ) : null}
                  <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                  <FinancialExplanationSheet
                    locale={locale}
                    title="Cấu thành nghĩa vụ còn lại"
                    formulaLines={[
                      'Tổng nghĩa vụ còn lại = Gốc còn lại + Lãi còn lại + Phí + Khoản quá hạn',
                      `Tổng nghĩa vụ còn lại = ${formatVnd(totalRemainingObligation ?? 0, locale)}`,
                    ]}
                    lines={[
                      { label: 'Gốc còn lại', amount: remainingPrincipalDisplay },
                      ...(remainingInterestDisplay > 0 ? [{ label: 'Lãi còn lại', amount: remainingInterestDisplay }] : []),
                      ...(remainingPenaltiesDisplay > 0 ? [{ label: 'Khoản quá hạn còn nợ', amount: remainingPenaltiesDisplay }] : []),
                      ...(remainingFeesDisplay > 0 ? [{ label: 'Phí khác còn nợ', amount: remainingFeesDisplay }] : []),
                      { label: 'Tổng nghĩa vụ còn lại', amount: totalRemainingObligation ?? 0 },
                    ]}
                    renderTrigger={(onPress) => (
                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.7}
                        onPress={onPress}
                        style={styles.detailRow}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng nghĩa vụ còn lại:</AppText>
                          <Info color={theme.primary} size={13} />
                        </View>
                        <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                          {totalRemainingObligation === null ? '—' : formatVnd(totalRemainingObligation, locale)}
                        </AppText>
                      </TouchableOpacity>
                    )}
                  />
                </View>
              </>
            ) : (
              <>
                <View style={styles.amountDisplaySection}>
                  <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                    SỐ TIỀN VAY
                  </AppText>
                  <AppText adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={[styles.bigAmountText, { color: theme.primary }]}>
                    {formatVnd(amount, locale)}
                  </AppText>
                  {isUndisbursedCancelled ? (
                    <AppText style={{ color: theme.mutedForeground, fontSize: 14, marginTop: 12 }}>
                      Khoản vay chưa được giải ngân
                    </AppText>
                  ) : null}
                </View>

                <View style={[styles.metricsStrip, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)', borderColor: dividerColor }]}>
                  <View style={styles.metricCol}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: modernBankingColors.success }]}>
                      {formatRate(loan.annualInterestRate)}
                    </AppText>
                  </View>

                  <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                  <View style={[styles.metricCol, { alignItems: 'center' }]}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.foreground }]}>
                      {repaymentPeriodCount === null ? '—' : `${repaymentPeriodCount} kỳ`}
                    </AppText>
                  </View>

                  <View style={[styles.metricDivider, { backgroundColor: dividerColor }]} />

                  <View style={[styles.metricCol, { alignItems: 'flex-end' }]}>
                    <AppText style={[styles.microLabel, isCompact && { fontSize: 11 }, { color: theme.mutedForeground }]}>GÓP MỖI KỲ</AppText>
                    <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.metricVal, { color: theme.primary }]}>
                      {nextInstallmentAmount === null ? '—' : formatVnd(nextInstallmentAmount, locale)}
                    </AppText>
                  </View>
                </View>

                {['FUNDING', 'FUNDED'].includes(loan.status) || isCancelled ? (
                  <View style={[styles.fundingSection, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}08`, borderColor: isDark ? 'rgba(245, 158, 11, 0.2)' : `${theme.primary}20` }]}>
                    <View style={styles.fundingHeaderRow}>
                      <AppText style={[styles.fundingLabel, { color: theme.foreground }]}>
                        Tiến độ huy động vốn
                      </AppText>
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
                        Đã huy động: <AppText style={{ fontWeight: '700', color: theme.foreground, fontSize: 13 }}>{formatVnd(funded, locale)}</AppText>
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
                      <AppText style={[styles.fundingSubText, { color: modernBankingColors.error, marginTop: 7 }]}>
                        Gọi vốn không thành công · tiền nhà đầu tư đang được hoàn trả.
                      </AppText>
                    ) : null}
                  </View>
                ) : null}
              </>
            )}

            {/* Chi tiết hợp đồng & chi phí (thu gọn / mở rộng) */}
            {!isUndisbursedCancelled ? (
              <View style={[styles.termsAccordionWrap, { borderTopColor: dividerColor }]}>
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.7}
                  onPress={() => setShowLoanTerms((prev) => !prev)}
                  style={styles.termsAccordionHeader}
                >
                  <AppText style={[styles.termsAccordionTitle, { color: theme.primary }]}>
                    Chi tiết hợp đồng &amp; chi phí
                  </AppText>
                  {showLoanTerms ? (
                    <ChevronUp color={theme.primary} size={16} />
                  ) : (
                    <ChevronDown color={theme.primary} size={16} />
                  )}
                </TouchableOpacity>

                {showLoanTerms ? (
                  <View style={[styles.detailList, { marginTop: 4 }]}>
                    {isActiveRepaymentStatus && officialSchedule ? (
                      <>
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Số tiền vay ban đầu:</AppText>
                          <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(amount, locale)}</AppText>
                        </View>
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    {platformFeeAmount !== null ? (
                      <>
                        <FinancialExplanationSheet
                          locale={locale}
                          title="Phí nền tảng"
                          formulaLines={feeFormulaLines}
                          lines={[
                            ...(feeSnapshot?.percentageAmount != null ? [{ label: 'Phí theo tỷ lệ', amount: feeSnapshot.percentageAmount }] : []),
                            ...(feeSnapshot?.fixedAmount != null && feeSnapshot.fixedAmount > 0 ? [{ label: 'Phí cố định', amount: feeSnapshot.fixedAmount }] : []),
                            { label: 'Phí nền tảng', amount: platformFeeAmount },
                          ]}
                          renderTrigger={(onPress) => (
                            <TouchableOpacity
                              accessibilityRole="button"
                              activeOpacity={0.7}
                              onPress={onPress}
                              style={styles.detailRow}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{platformFeeLabel}</AppText>
                                <Info color={theme.primary} size={13} />
                              </View>
                              <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(platformFeeAmount, locale)}</AppText>
                            </TouchableOpacity>
                          )}
                        />
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    {netDisbursementAmount !== null ? (
                      <>
                        <FinancialExplanationSheet
                          locale={locale}
                          title={netDisbursementLabel.replace(/:$/, '')}
                          formulaLines={netDisbursementFormulaLines}
                          lines={[
                            { label: 'Số tiền vay', amount },
                            ...(platformFeeAmount !== null ? [{ label: 'Phí nền tảng', amount: platformFeeAmount }] : []),
                            { label: netDisbursementLabel.replace(/:$/, ''), amount: netDisbursementAmount },
                          ]}
                          renderTrigger={(onPress) => (
                            <TouchableOpacity
                              accessibilityRole="button"
                              activeOpacity={0.7}
                              onPress={onPress}
                              style={styles.detailRow}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{netDisbursementLabel}</AppText>
                                <Info color={theme.primary} size={13} />
                              </View>
                              <AppText style={[styles.detailVal, { color: theme.primary }]}>{formatVnd(netDisbursementAmount, locale)}</AppText>
                            </TouchableOpacity>
                          )}
                        />
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : !(isActiveRepaymentStatus && officialSchedule) ? (
                      <>
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>{netDisbursementLabel}</AppText>
                          <AppText style={[styles.detailVal, { color: theme.primary }]}>Chưa có dữ liệu</AppText>
                        </View>
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    {!(isActiveRepaymentStatus && officialSchedule) && hasOutstanding ? (
                      <>
                        <FinancialExplanationSheet
                          locale={locale}
                          title="Dư nợ gốc còn lại"
                          formulaLines={[
                            'Dư nợ gốc còn lại = Số tiền vay − Gốc đã trả',
                            `${formatVnd(amount, locale)} − ${formatVnd(Math.max(0, amount - outstandingAmount), locale)} = ${formatVnd(outstandingAmount, locale)}`,
                          ]}
                          lines={[
                            { label: 'Số tiền vay', amount },
                            { label: 'Gốc đã trả', amount: Math.max(0, amount - outstandingAmount) },
                            { label: 'Dư nợ gốc còn lại', amount: outstandingAmount },
                          ]}
                          renderTrigger={(onPress) => (
                            <TouchableOpacity
                              accessibilityRole="button"
                              activeOpacity={0.7}
                              onPress={onPress}
                              style={styles.detailRow}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Dư nợ gốc còn lại:</AppText>
                                <Info color={theme.primary} size={13} />
                              </View>
                              <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(outstandingAmount, locale)}</AppText>
                            </TouchableOpacity>
                          )}
                        />
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    {totalScheduledInterest !== null ? (
                      <FinancialExplanationSheet
                        locale={locale}
                        title="Tổng lãi dự kiến"
                        formulaLines={[`Tổng lãi dự kiến = ${formatVnd(totalScheduledInterest, locale)}`]}
                        lines={[{ label: 'Tổng lãi dự kiến', amount: totalScheduledInterest }]}
                        renderTrigger={(onPress) => (
                          <TouchableOpacity
                            accessibilityRole="button"
                            activeOpacity={0.7}
                            onPress={onPress}
                            style={styles.detailRow}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                              <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng lãi dự kiến:</AppText>
                              <Info color={theme.primary} size={13} />
                            </View>
                            <AppText style={[styles.detailVal, { color: modernBankingColors.warning }]}>
                              {formatVnd(totalScheduledInterest, locale)}
                            </AppText>
                          </TouchableOpacity>
                        )}
                      />
                    ) : (
                      <View style={styles.detailRow}>
                        <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng lãi dự kiến:</AppText>
                        <AppText style={[styles.detailVal, { color: modernBankingColors.warning }]}>Chưa có dữ liệu</AppText>
                      </View>
                    )}
                    <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />

                    {totalLoanCost !== null ? (
                      <>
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
                          renderTrigger={(onPress) => (
                            <TouchableOpacity
                              accessibilityRole="button"
                              activeOpacity={0.7}
                              onPress={onPress}
                              style={styles.detailRow}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng chi phí vay:</AppText>
                                <Info color={theme.primary} size={13} />
                              </View>
                              <AppText style={[styles.detailVal, { color: theme.foreground }]}>{formatVnd(totalLoanCost, locale)}</AppText>
                            </TouchableOpacity>
                          )}
                        />
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    {!officialSchedule && totalScheduledRepayment !== null ? (
                      <>
                        <View style={styles.detailRow}>
                          <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Tổng tiền dự kiến:</AppText>
                          <AppText style={[styles.detailValHighlight, { color: theme.primary }]}>
                            {formatVnd(remainingScheduledAmount ?? totalScheduledRepayment, locale)}
                          </AppText>
                        </View>
                        <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                      </>
                    ) : null}

                    <View style={styles.detailRow}>
                      <AppText style={[styles.detailKey, { color: theme.mutedForeground }]}>Chu kỳ trả nợ:</AppText>
                      <AppText style={[styles.detailVal, { color: theme.foreground }]}>{repaymentFrequency}</AppText>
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
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Section 6: Lý do từ chối (nếu có) */}
          {isRejected ? (
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border, paddingBottom: 16 }]}>
              <View style={[styles.rejectCard, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : modernBankingColors.errorBackground, borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : modernBankingColors.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <AlertCircle color={modernBankingColors.error} size={15} />
                  <AppText style={{ color: modernBankingColors.error, fontSize: 14, fontWeight: '700' }}>
                    Lý do từ chối hồ sơ
                  </AppText>
                </View>
                <AppText style={{ color: theme.foreground, fontSize: 13, lineHeight: 20 }}>
                  {loan.rejectionReason || 'Hồ sơ chưa đáp ứng tiêu chuẩn thẩm định tín dụng tự động.'}
                </AppText>
              </View>
            </View>
          ) : null}
          {/* Section: Thông tin hoàn tất khoản vay (nếu đã tất toán) */}
          {loan.status === 'COMPLETED' && loan.completion?.type === 'EARLY_SETTLEMENT' ? (
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border }]}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionHeaderLeft}>
                  <View style={[styles.iconSquare, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : modernBankingColors.successBackground }]}>
                    <CheckCircle2 color={modernBankingColors.success} size={15} strokeWidth={2.4} />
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

              <View style={[styles.completionDetailCard, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.06)' : modernBankingColors.successBackground, borderColor: isDark ? 'rgba(16, 185, 129, 0.2)' : modernBankingColors.border }]}>
                {loan.completion?.type === 'EARLY_SETTLEMENT' ? (
                  <View style={{ gap: 5 }}>
                    <AppText style={{ fontSize: 13, fontWeight: '700', color: isDark ? '#A7F3D0' : modernBankingColors.success }}>
                      Hình thức: Tất toán trước hạn
                    </AppText>
                    <AppText style={{ fontSize: 13, color: theme.mutedForeground }}>
                      Ngày tất toán: {formatDate(loan.completion.completedAt, locale)}
                    </AppText>
                    {loan.completion.installmentsPaidBeforeSettlement != null ? (
                      <AppText style={{ fontSize: 13, color: theme.mutedForeground }}>
                        Số kỳ đã đóng trước đó: {loan.completion.installmentsPaidBeforeSettlement} kỳ
                      </AppText>
                    ) : null}
                    {loan.completion.earlySettlementFee != null && loan.completion.earlySettlementFee > 0 ? (
                      <AppText style={{ fontSize: 13, color: theme.mutedForeground }}>
                        Phí trả nợ trước hạn: {formatVnd(loan.completion.earlySettlementFee, locale)}
                      </AppText>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Block 3: Tiện ích khoản vay (Hợp đồng, Lịch trả nợ, Quá hạn, Thanh toán, Tất toán, Cơ cấu) */}
          {utilityRows.length > 0 ? (
            <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: theme.border }]}>
              <AppText style={[styles.sectionTitle, { color: theme.foreground, marginBottom: 6 }]}>
                Thao tác khác
              </AppText>

              {utilityRows.map((row, index) => {
                const RowIcon = row.icon;
                return (
                  <View key={row.key}>
                    {index > 0 ? (
                      <View style={[styles.dashedDivider, { borderBottomColor: dashedBorderColor }]} />
                    ) : null}
                    <TouchableOpacity
                      accessibilityRole="button"
                      activeOpacity={0.75}
                      onPress={row.onPress}
                      style={styles.utilityRow}
                    >
                      <View style={styles.utilityRowLeft}>
                        <View style={[styles.iconSquare, { backgroundColor: row.iconBg }]}>
                          <RowIcon color={row.iconColor} size={15} />
                        </View>
                        <AppText style={[styles.utilityRowText, { color: theme.foreground }]}>
                          {row.label}
                        </AppText>
                      </View>
                      <ChevronRight color={theme.mutedForeground} size={16} />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          ) : null}

          {roadmapCard}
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
              paddingHorizontal: Math.max(horizontalPadding, insets.left, insets.right),
            },
          ]}
        >
          <View style={{ alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' }}>
          {isPendingSignature || needsConfirmation || awaitingSignatures ? (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={awaitingSignatures ? handleViewContract : () => router.push(`/loans/review?loanId=${loan.id}`)}
              style={[styles.primaryActionBtn, { backgroundColor: theme.primary }]}
            >
              <FileCheck color={modernBankingColors.white} size={15} />
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                numberOfLines={1}
                style={styles.primaryActionBtnText}
              >
                {awaitingSignatures ? t('signing.sign') : needsConfirmation ? t('signing.confirmApplication') : t('finance.loanApplicationReview.signApplication')}
              </AppText>
            </TouchableOpacity>
          ) : isActiveRepaymentStatus ? (
            <View style={[styles.twoButtonsRow, isCompact && { gap: 6 }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/repayment-schedule?loanId=${loan.id}`)}
                style={[styles.secondaryActionBtn, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : `${theme.primary}12`, borderColor: isDark ? 'rgba(245, 158, 11, 0.3)' : `${theme.primary}40` }]}
              >
                <Calendar color={theme.primary} size={14} />
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  numberOfLines={1}
                  style={[styles.secondaryActionBtnText, { color: theme.primary }]}
                >
                  Lịch Trả Nợ
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push(`/loans/make-payment?loanId=${loan.id}`)}
                style={[styles.primaryActionBtn, styles.paymentActionBtn, { backgroundColor: theme.primary }]}
              >
                <CreditCard color={modernBankingColors.white} size={14} />
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  numberOfLines={1}
                  style={[styles.primaryActionBtnText, styles.paymentActionText]}
                >
                  Thanh toán kỳ này
                </AppText>
              </TouchableOpacity>
            </View>
          ) : loan.status === 'COMPLETED' ? (
            <View style={{ gap: 8 }}>
              <View style={[styles.closedBadge, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : modernBankingColors.successBackground, borderColor: isDark ? 'rgba(16, 185, 129, 0.28)' : modernBankingColors.border }]}>
                <CheckCircle2 color={modernBankingColors.success} size={15} />
                <AppText style={{ color: modernBankingColors.success, fontSize: 14, fontWeight: '700' }}>{loanCompletionLabel(loan.completion?.type)}</AppText>
              </View>
            </View>
          ) : null}
          </View>

        </View>
      ) : null}

      {preview ? (
        <LoanSchedulePreviewModal
          activeTab={previewModalTab ?? 'schedule'}
          onClose={() => setPreviewModalTab(null)}
          onTabChange={setPreviewModalTab}
          preview={preview}
          visible={previewModalTab !== null}
        />
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    paddingBottom: 20,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  sectionBlock: {
    width: '100%',
    paddingHorizontal: cardLayout.inset,
    paddingTop: 11,
    paddingBottom: 11,
    marginBottom: 8,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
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
    color: modernBankingColors.white,
    fontSize: 13,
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
    fontSize: 14,
    fontWeight: '700',
  },
  heroSubTitle: {
    fontSize: 13,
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
    fontSize: 13,
    fontWeight: '600',
  },

  amountDisplaySection: {
    paddingVertical: 2,
    marginTop: 2,
  },
  microLabel: {
    fontSize: 13,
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
    fontSize: 13,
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
    minWidth: 0,
  },
  metricDivider: {
    width: 1,
    height: 18,
    marginHorizontal: 4,
    opacity: 0.6,
  },
  metricVal: {
    fontSize: 13,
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
    fontSize: 13,
    fontWeight: '600',
  },
  fundingPercentText: {
    fontSize: 13,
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
    fontSize: 13,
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
    fontSize: 15,
    fontWeight: '600',
  },
  sectionSubtitle: {
    fontSize: 13,
    marginTop: 0.5,
  },

  gradeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  gradeText: {
    fontSize: 13,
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
    fontSize: 13,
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
    fontSize: 13,
    flex: 1,
    lineHeight: 20,
  },

  currentDueTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  currentDueLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  currentDueAmount: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  termsAccordionWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    paddingTop: 8,
  },
  termsAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  termsAccordionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  utilityRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  utilityRowText: {
    fontSize: 14,
    fontWeight: '600',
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
    fontSize: 13,
  },
  detailVal: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },
  detailValHighlight: {
    fontSize: 13,
    fontWeight: '700',
  },

  roadmapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  roadmapBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  roadmapBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  roadmapList: {
    paddingTop: 2,
  },
  roadmapRow: {
    flexDirection: 'row',
    gap: 10,
  },
  roadmapRail: {
    alignItems: 'center',
    width: 22,
  },
  roadmapNodeDone: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roadmapNodeCurrent: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roadmapNodeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  roadmapNodePending: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roadmapNodeNum: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '600',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  roadmapConnector: {
    width: 2,
    flex: 1,
    marginVertical: 2,
    borderRadius: 1,
  },
  roadmapContent: {
    flex: 1,
  },
  roadmapTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    minHeight: 20,
  },
  roadmapTitle: {
    fontSize: 14,
    flexShrink: 1,
  },
  roadmapDate: {
    fontSize: 12,
    flexShrink: 0,
  },
  roadmapHint: {
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 2,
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
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
  },
  paymentActionBtn: {
    flex: 1.35,
    height: 'auto',
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  paymentActionText: {
    flexShrink: 1,
    textAlign: 'center',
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
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  secondaryActionBtnText: {
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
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
});
