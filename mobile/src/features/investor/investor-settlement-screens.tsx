import { modernBankingColors } from '@/theme/tokens';
import React,{ useCallback, useEffect, useRef, useState } from 'react';
import {
ActivityIndicator,
Alert,
KeyboardAvoidingView,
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
AlertCircle,
ArrowRight,
Calendar,
CheckCircle2,
ChevronRight,
Clock,
FileText,
Info,
Layers,
LockKeyhole,
ReceiptText,
Send,
ShieldAlert,
ShieldCheck,
Users,
XCircle,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
apiErrorMessage,
financeApi,
type ApiInvestorSettlementPreview,
type ApiInvestorSettlementRequest,
} from '@/features/finance/api/finance.api';
import {
formatLocaleDateTime,
formatVnd,
} from '@/features/finance/utils/formatters';
import {
canBorrowerDecide,
canBorrowerResume,
canInvestorVote,
canOpenBorrowerSettlementAuth,
canOpenSettlementProposalAuth,
formatShortLoanCode,
formatShortUserId,
settlementVoteProgress,
} from './investor-settlement-actions';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { createSettlementVoteAuth, type VoteAuthState } from './settlement-vote-auth';
import { validateDeviceSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { TransactionAuthModal, TransactionPinModal, TransactionSmartOtpModal } from '@/features/auth/components/transaction-auth-modal';

const statusLabel: Record<string, string> = {
  INVESTOR_VOTING: 'Đang biểu quyết NĐT',
  WAITING_BORROWER: 'Chờ người vay quyết định',
  BORROWER_ACCEPTED: 'Người vay đã đồng ý',
  BORROWER_REJECTED: 'Người vay đã từ chối',
  REJECTED_BY_INVESTORS: 'Bị NĐT từ chối',
  SETTLING: 'Đang tất toán',
  COMPLETED: 'Đã tất toán thành công',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Đã hết hạn',
  FAILED: 'Thất bại',
  STALE_REQUIRES_REVIEW: 'Cần rà soát thay đổi',
  RECONCILIATION_REQUIRED: 'Đang đối soát',
};

function getStatusBadgeConfig(status: string, isDark: boolean) {
  switch (status) {
    case 'COMPLETED':
    case 'BORROWER_ACCEPTED':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.success,
        bg: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
        border: isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border,
        icon: CheckCircle2,
      };
    case 'INVESTOR_VOTING':
    case 'WAITING_BORROWER':
    case 'SETTLING':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.warning,
        bg: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground,
        border: isDark ? 'rgba(245, 158, 11, 0.35)' : modernBankingColors.border,
        icon: Clock,
      };
    case 'BORROWER_REJECTED':
    case 'REJECTED_BY_INVESTORS':
    case 'FAILED':
    case 'CANCELLED':
    case 'EXPIRED':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.error,
        bg: isDark ? 'rgba(239, 68, 68, 0.15)' : modernBankingColors.errorBackground,
        border: isDark ? 'rgba(239, 68, 68, 0.35)' : modernBankingColors.border,
        icon: XCircle,
      };
    default:
      return {
        label: statusLabel[status] ?? status,
        color: '#6366F1',
        bg: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
        border: isDark ? 'rgba(99, 102, 241, 0.35)' : '#C7D2FE',
        icon: Info,
      };
  }
}
// ============================================================================
// 1. INVESTOR SETTLEMENT PROPOSAL SCREEN (Screen Redesigned)
// ============================================================================
export function InvestorSettlementProposalScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const currentUserId = useAuthStore((state) => state.currentUser?.id);

  const { investmentId } = useLocalSearchParams<{ investmentId: string }>();
  const [preview, setPreview] = useState<ApiInvestorSettlementPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    async (isRefresh = false, isInitial = false) => {
      if (!investmentId) return;
      if (!isRefresh && !isInitial) setLoading(true);
      if (!isInitial) setError(null);
      try {
        const data = await financeApi.investorSettlementPreview(investmentId);
        setPreview(data);
      } catch (e) {
        setError(apiErrorMessage(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [investmentId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void reload();
    }, 0);
    return () => clearTimeout(timer);
  }, [reload]);

  const handleAuthSubmit = async ({ pin: pinValue, otp: otpValue }: { pin: string; otp: string }) => {
    if (!investmentId || !preview?.canCreateRequest) return;
    setWorking(true);
    setSubmitError(null);
    try {
      const request = await financeApi.createInvestorSettlementRequest(investmentId, {
        transactionPin: pinValue,
        smartOtp: otpValue,
      });
      setAuthModalVisible(false);
      router.replace({
        pathname: '/(app)/investor-settlements/requests/[id]' as any,
        params: { id: request.id },
      });
    } catch (e) {
      const msg = apiErrorMessage(e);
      setSubmitError(msg);
      throw new Error(msg);
    } finally {
      setWorking(false);
    }
  };

  const elapsedPercent = Math.min(100, Math.max(0, preview?.elapsedTermPercent ?? 0));
  const isCutoffExceeded = elapsedPercent > 50;
  const dividerColor = isDark ? '#374151' : modernBankingColors.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.12)' : modernBankingColors.border;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title="Đề nghị tất toán sớm"
        subtitle={preview ? `Khoản vay ${formatShortLoanCode(preview.loanId)} · Nhà đầu tư đề xuất` : 'Khởi tạo đề xuất tất toán'}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 14 }}>
            Đang tính toán dữ liệu tất toán...
          </AppText>
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={[
              styles.seamlessScrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) + 40 },
            ]}
            refreshControl={
              <RefreshControl
                onRefresh={() => {
                  setRefreshing(true);
                  void reload(true);
                }}
                refreshing={refreshing}
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
          >
            {error ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
                    borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FCA5A5',
                    marginHorizontal: 20,
                    marginTop: 16,
                  },
                ]}
              >
                <AlertCircle color={modernBankingColors.error} size={18} />
                <AppText style={{ color: modernBankingColors.error, flex: 1, fontSize: 14, fontWeight: '600' }}>
                  {error}
                </AppText>
              </View>
            ) : null}

            {preview ? (
              <>
                {/* 1. SEAMLESS STATUS & ELIGIBILITY BANNER */}
                <View
                  style={[
                    styles.seamlessEligibilityBanner,
                    {
                      backgroundColor: preview.canCreateRequest
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.1)'
                          : modernBankingColors.successBackground
                        : isDark
                          ? 'rgba(239, 68, 68, 0.1)'
                          : modernBankingColors.errorBackground,
                      borderColor: preview.canCreateRequest
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.25)'
                          : '#BBF7D0'
                        : isDark
                          ? 'rgba(239, 68, 68, 0.25)'
                          : '#FECACA',
                    },
                  ]}
                >
                  <View style={styles.eligibilityRow}>
                    <View
                      style={[
                        styles.iconCircle,
                        {
                          backgroundColor: preview.canCreateRequest
                            ? isDark
                              ? 'rgba(16, 185, 129, 0.2)'
                              : modernBankingColors.successBackground
                            : isDark
                              ? 'rgba(239, 68, 68, 0.2)'
                              : modernBankingColors.errorBackground,
                        },
                      ]}
                    >
                      {preview.canCreateRequest ? (
                        <CheckCircle2 color={modernBankingColors.success} size={18} strokeWidth={2.4} />
                      ) : (
                        <ShieldAlert color={modernBankingColors.error} size={18} strokeWidth={2.4} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.badgePillRow}>
                        <View
                          style={[
                            styles.badgePill,
                            {
                              backgroundColor: preview.canCreateRequest
                                ? isDark
                                  ? 'rgba(16, 185, 129, 0.25)'
                                  : modernBankingColors.successBackground
                                : isDark
                                  ? 'rgba(239, 68, 68, 0.25)'
                                  : modernBankingColors.errorBackground,
                            },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.badgePillText,
                              { color: preview.canCreateRequest ? modernBankingColors.success : modernBankingColors.error },
                            ]}
                          >
                            {preview.canCreateRequest
                              ? 'HỢP LỆ ĐỂ TẠO ĐỀ NGHỊ'
                              : 'KHÔNG ĐỦ ĐIỀU KIỆN'}
                          </AppText>
                        </View>
                      </View>
                      <AppText
                        style={[
                          styles.eligibilityTitle,
                          {
                            color: preview.canCreateRequest
                              ? isDark
                                ? '#6EE7B7'
                                : modernBankingColors.success
                              : isDark
                                ? '#FCA5A5'
                                : '#991B1B',
                          },
                        ]}
                      >
                        {preview.canCreateRequest
                          ? 'Khoản vay đủ điều kiện tất toán sớm'
                          : preview.ineligibleReason || 'Không thể tạo đề xuất tất toán tại thời điểm này.'}
                      </AppText>
                      {preview.canCreateRequest ? (
                        <AppText
                          style={[
                            styles.eligibilitySubtitle,
                            { color: isDark ? '#A7F3D0' : modernBankingColors.success },
                          ]}
                        >
                          Thời gian khoản vay chưa vượt mốc 50% kỳ hạn gốc theo quy định.
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                </View>

                {/* 2. HERO TOTAL AMOUNT SECTION */}
                <View style={[styles.seamlessHero, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <AppText style={[styles.heroAmountLabel, { color: theme.mutedForeground }]}>
                    TỔNG DỰ KIẾN NGƯỜI VAY TRẢ
                  </AppText>
                  <AppText style={[styles.heroBigAmount, { color: theme.primary }]}>
                    {formatVnd(preview.estimatedSettlementAmount, locale)}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.heroAmountSub}>
                    Bao gồm gốc còn lại, lãi phát sinh đến ngày tất toán và các nghĩa vụ hợp lệ
                  </AppText>
                </View>

                {/* 3. METRICS STRIP (DƯ NỢ GỐC, LÃI TRONG HẠN, PHÍ CỦA BẠN) */}
                <View
                  style={[
                    styles.metricsStrip,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.metricCol}>
                    <AppText color="mutedForeground" style={styles.metricColLabel}>
                      DƯ NỢ GỐC
                    </AppText>
                    <AppText style={[styles.metricColVal, { color: theme.foreground }]}>
                      {formatVnd(preview.outstandingPrincipal, locale)}
                    </AppText>
                  </View>

                  <View style={[styles.metricColDivider, { backgroundColor: dividerColor }]} />

                  <View style={styles.metricCol}>
                    <AppText color="mutedForeground" style={styles.metricColLabel}>
                      LÃI TRONG HẠN
                    </AppText>
                    <AppText style={[styles.metricColVal, { color: modernBankingColors.success }]}>
                      +{formatVnd(preview.normalInterest, locale)}
                    </AppText>
                  </View>

                  <View style={[styles.metricColDivider, { backgroundColor: dividerColor }]} />

                  <View style={styles.metricCol}>
                    <AppText color="mutedForeground" style={styles.metricColLabel}>
                      PHÍ CỦA BẠN
                    </AppText>
                    <AppText style={[styles.metricColVal, { color: theme.primary }]}>
                      {formatVnd(preview.myPlatformFee, locale)}
                    </AppText>
                  </View>
                </View>

                {/* 4. TERM PROGRESS & TIMELINE SECTION (CARD) */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(245, 158, 11, 0.12)'
                            : `${theme.primary}15`,
                        },
                      ]}
                    >
                      <Calendar color={theme.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Tiến độ kỳ hạn khoản vay
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        Quy định cho phép đề xuất trước mốc 50% thời hạn gốc
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 12 }} />

                  {/* Progress Bar Container */}
                  <View style={{ marginTop: 6, marginBottom: 14 }}>
                    <View style={styles.progressHeaderRow}>
                      <AppText color="mutedForeground" style={{ fontSize: 14 }}>
                        Thời gian đã trôi qua:
                      </AppText>
                      <AppText
                        style={{
                          fontSize: 14,
                          fontWeight: '800',
                          color: isCutoffExceeded ? modernBankingColors.error : theme.primary,
                        }}
                      >
                        {preview.elapsedTermPercent?.toFixed(3) ?? '0.000'}%
                      </AppText>
                    </View>

                    {/* Progress Track */}
                    <View
                      style={[
                        styles.trackContainer,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    >
                      {/* 50% Marker Line */}
                      <View
                        style={[
                          styles.cutoffIndicator,
                          { backgroundColor: isDark ? modernBankingColors.warning : modernBankingColors.warning },
                        ]}
                      />
                      {/* Elapsed Bar */}
                      <View
                        style={[
                          styles.trackFill,
                          {
                            width: `${elapsedPercent}%`,
                            backgroundColor: isCutoffExceeded ? modernBankingColors.error : theme.primary,
                          },
                        ]}
                      />
                    </View>

                    {/* Scale Labels */}
                    <View style={styles.scaleRow}>
                      <AppText color="mutedForeground" style={styles.scaleLabel}>
                        0% (Giải ngân)
                      </AppText>
                      <View style={styles.cutoffLabelWrap}>
                        <AppText
                          style={[
                            styles.scaleLabel,
                            { color: isDark ? '#FBBF24' : modernBankingColors.warning, fontWeight: '700' },
                          ]}
                        >
                          Hạn chót 50%
                        </AppText>
                      </View>
                      <AppText color="mutedForeground" style={styles.scaleLabel}>
                        100% (Đáo hạn)
                      </AppText>
                    </View>
                  </View>

                  {/* Timeline Rows */}
                  <View style={styles.timelineList}>
                    <TimelineRow
                      icon={Calendar}
                      label="Ngày giải ngân:"
                      value={formatLocaleDateTime(preview.actualDisbursementAt, locale)}
                    />
                    <View
                      style={[
                        styles.dashedDivider,
                        { borderColor: dashedBorderColor },
                      ]}
                    />
                    <TimelineRow
                      highlight
                      icon={Clock}
                      label="Hạn cuối gửi đề nghị:"
                      value={formatLocaleDateTime(preview.requestCutoffAt, locale)}
                    />
                    {preview.originalMaturityAt ? (
                      <>
                        <View
                          style={[
                            styles.dashedDivider,
                            { borderColor: dashedBorderColor },
                          ]}
                        />
                        <TimelineRow
                          icon={Calendar}
                          label="Ngày đáo hạn gốc:"
                          value={formatLocaleDateTime(preview.originalMaturityAt, locale)}
                        />
                      </>
                    ) : null}
                  </View>
                </View>

                {/* 5. FINANCIAL BREAKDOWN SPECIFICATIONS (CARD) */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(245, 158, 11, 0.12)'
                            : `${theme.primary}15`,
                        },
                      ]}
                    >
                      <ReceiptText color={theme.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Chi tiết nghĩa vụ tài chính
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        Bảng kê chi tiết các khoản tạm tính nếu tất toán sớm
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 12 }} />

                  <View style={styles.specList}>
                    <SpecRow
                      label="Dư nợ gốc còn lại"
                      value={formatVnd(preview.outstandingPrincipal, locale)}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      label="Lãi trong hạn phát sinh"
                      value={formatVnd(preview.normalInterest, locale)}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      label="Nghĩa vụ quá hạn hợp lệ"
                      value={formatVnd(
                        preview.overdueObligations + preview.otherLegitimateCharges,
                        locale,
                      )}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      freeBadge
                      label="Phí tất toán sớm (người vay)"
                      value="0 ₫"
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      label="Tổng phí nền tảng NĐT toàn khoản vay"
                      value={formatVnd(preview.investorPlatformFeeTotal, locale)}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      strong
                      label={`Phần phí của bạn (${preview.currentInvestorCount} NĐT chia đều)`}
                      value={formatVnd(preview.myPlatformFee, locale)}
                    />
                  </View>
                </View>

                {/* 6. VOTING RULES & POLICY NOTICE (CARD) */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(59, 130, 246, 0.16)'
                            : '#DBEAFE',
                        },
                      ]}
                    >
                      <Users color={isDark ? '#60A5FA' : modernBankingColors.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Quy định biểu quyết & Quyền lợi NĐT
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        Nguyên tắc tất toán sớm do Nhà đầu tư khởi xướng
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 12 }} />

                  {/* 3 Metrics Badges */}
                  <View style={styles.ruleBadgesRow}>
                    <View
                      style={[
                        styles.ruleBadgeCol,
                        {
                          backgroundColor: isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : modernBankingColors.surfaceSecondary,
                          borderColor: isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : modernBankingColors.border,
                        },
                      ]}
                    >
                      <AppText color="mutedForeground" style={styles.ruleBadgeLabel}>
                        SỐ NHÀ ĐẦU TƯ
                      </AppText>
                      <AppText style={[styles.ruleBadgeVal, { color: theme.foreground }]}>
                        {preview.currentInvestorCount} NĐT
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.ruleBadgeCol,
                        {
                          backgroundColor: isDark
                            ? 'rgba(16, 185, 129, 0.08)'
                            : modernBankingColors.successBackground,
                          borderColor: isDark
                            ? 'rgba(16, 185, 129, 0.25)'
                            : modernBankingColors.border,
                        },
                      ]}
                    >
                      <AppText color="mutedForeground" style={styles.ruleBadgeLabel}>
                        ĐỒNG THUẬN YÊU CẦU
                      </AppText>
                      <AppText style={[styles.ruleBadgeVal, { color: modernBankingColors.success }]}>
                        100% Vốn
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.ruleBadgeCol,
                        {
                          backgroundColor: isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : modernBankingColors.surfaceSecondary,
                          borderColor: isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : modernBankingColors.border,
                        },
                      ]}
                    >
                      <AppText color="mutedForeground" style={styles.ruleBadgeLabel}>
                        THỜI HẠN BIỂU QUYẾT
                      </AppText>
                      <AppText style={[styles.ruleBadgeVal, { color: theme.foreground }]}>
                        {preview.expiryHours} giờ
                      </AppText>
                    </View>
                  </View>

                  {/* Policy Points */}
                  <View style={[styles.policyBulletList, { marginTop: 12 }]}>
                    <View style={styles.policyBulletItem}>
                      <View style={styles.bulletDot} />
                      <AppText
                        style={[
                          styles.policyBulletText,
                          { color: isDark ? '#E2E8F0' : modernBankingColors.textPrimary },
                        ]}
                      >
                        Quyền biểu quyết phân bổ theo tỷ lệ vốn còn sở hữu của từng nhà đầu tư.
                      </AppText>
                    </View>

                    <View style={styles.policyBulletItem}>
                      <View style={styles.bulletDot} />
                      <AppText
                        style={[
                          styles.policyBulletText,
                          { color: isDark ? '#E2E8F0' : modernBankingColors.textPrimary },
                        ]}
                      >
                        Đề xuất chỉ chuyển đến người vay khi 100% vốn nhà đầu tư đồng thuận.
                      </AppText>
                    </View>

                    <View style={styles.policyBulletItem}>
                      <View
                        style={[
                          styles.bulletDot,
                          { backgroundColor: modernBankingColors.warning },
                        ]}
                      />
                      <AppText
                        style={[
                          styles.policyBulletText,
                          { color: isDark ? '#FDE68A' : modernBankingColors.warning, fontWeight: '600' },
                        ]}
                      >
                        {preview.futureInterestWarning ||
                          'Bạn sẽ không nhận phần lãi chưa phát sinh nếu người vay đồng ý tất toán sớm.'}
                      </AppText>
                    </View>

                    <View style={styles.policyBulletItem}>
                      <View style={styles.bulletDot} />
                      <AppText
                        style={[
                          styles.policyBulletText,
                          { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                        ]}
                      >
                        Người vay có toàn quyền chấp nhận hoặc từ chối đề nghị tất toán này.
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* 7. AUTHENTICATION NOTICE & PRIMARY ACTION (NO INLINE PIN/OTP) */}
                {preview.canCreateRequest ? (
                  <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View
                      style={[
                        styles.authNoticeBox,
                        {
                          backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : modernBankingColors.warningBackground,
                          borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : modernBankingColors.border,
                        },
                      ]}
                    >
                      <ShieldCheck color={theme.primary} size={18} style={{ marginTop: 1 }} />
                      <View style={{ flex: 1 }}>
                        <AppText style={[styles.authNoticeTitle, { color: theme.foreground }]}>
                          Xác thực bảo mật giao dịch
                        </AppText>
                        <AppText color="mutedForeground" style={styles.authNoticeText}>
                          Bạn sẽ xác thực bằng PIN và Smart OTP sau khi tiếp tục.
                        </AppText>
                      </View>
                    </View>

                    {/* Action Submit Button */}
                    <TouchableOpacity
                      disabled={!canOpenSettlementProposalAuth({ canCreateRequest: Boolean(preview.canCreateRequest), working })}
                      onPress={() => {
                        setSubmitError(null);
                        setAuthModalVisible(true);
                      }}
                      style={[
                        styles.primaryBtn,
                        {
                          backgroundColor: theme.primary,
                          marginTop: 18,
                          opacity:
                            !canOpenSettlementProposalAuth({ canCreateRequest: Boolean(preview.canCreateRequest), working })
                              ? 0.5
                              : 1,
                        },
                      ]}
                    >
                      {working ? (
                        <ActivityIndicator color={modernBankingColors.white} size="small" />
                      ) : (
                        <>
                          <Send color={modernBankingColors.white} size={18} />
                          <AppText style={styles.primaryBtnText}>
                            Gửi đề nghị biểu quyết
                          </AppText>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* 8. LINK TO PROPOSALS */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <TouchableOpacity
                    onPress={() => router.push('/(app)/investor-settlements' as any)}
                    style={[
                      styles.secondaryLinkBtn,
                      {
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : modernBankingColors.border,
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
                      },
                    ]}
                  >
                    <FileText color={theme.primary} size={16} />
                    <AppText style={[styles.secondaryLinkText, { color: theme.primary }]}>
                      Xem danh sách đề nghị tất toán của tôi
                    </AppText>
                    <ArrowRight color={theme.primary} size={15} />
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* 2-Step Modal for PIN and Smart OTP */}
      <TransactionAuthModal
        currentUserId={currentUserId}
        description="Nhập mã PIN giao dịch để khởi tạo đề xuất tất toán sớm"
        errorMessage={submitError}
        onClose={() => setAuthModalVisible(false)}
        onSubmit={handleAuthSubmit}
        submitButtonText="Xác nhận"
        title="Gửi đề nghị biểu quyết"
        visible={authModalVisible}
        working={working}
      />
    </View>
  );
}

// ============================================================================
// 2. INVESTOR SETTLEMENT LIST SCREEN
// ============================================================================
export function InvestorSettlementListScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.borderSubtle;

  const [items, setItems] = useState<ApiInvestorSettlementRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false, isInitial = false) => {
    if (!isRefresh && !isInitial) setLoading(true);
    try {
      setItems(await financeApi.investorSettlementRequests());
    } catch (e) {
      Alert.alert('Không tải được danh sách', apiErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title="Đề nghị tất toán"
        subtitle="Danh sách các đề xuất tất toán sớm của bạn"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 24) + 24,
          }}
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                setRefreshing(true);
                void load(true);
              }}
              refreshing={refreshing}
              tintColor={theme.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* Header Summary Strip */}
          <View
            style={[
              styles.flatListHeaderStrip,
              {
                borderBottomColor: dividerColor,
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : modernBankingColors.surfaceSecondary,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Layers color={theme.primary} size={17} />
              <AppText style={[styles.flatListHeaderTitle, { color: theme.foreground }]}>
                Đề xuất tất toán ({items.length})
              </AppText>
            </View>
            <AppText style={[styles.flatListHeaderHint, { color: theme.mutedForeground }]}>
              Theo dõi trạng thái và tiến độ biểu quyết
            </AppText>
          </View>

          {!items.length ? (
            <View style={styles.flatEmptyBox}>
              <View
                style={[
                  styles.flatEmptyIconBox,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary },
                ]}
              >
                <FileText color={theme.mutedForeground} size={32} />
              </View>
              <AppText style={[styles.flatEmptyTitle, { color: theme.foreground }]}>
                Chưa có đề nghị tất toán sớm
              </AppText>
              <AppText style={[styles.flatEmptySub, { color: theme.mutedForeground }]}>
                Bạn có thể tạo đề nghị tại chi tiết khoản đầu tư đang hoạt động.
              </AppText>
            </View>
          ) : (
            items.map((item, index) => {
              const badgeCfg = getStatusBadgeConfig(item.status, isDark);
              const progress = settlementVoteProgress(item.voters);
              const isApproved = progress.approvedPercent >= 100;
              const shortenedLoanId = formatShortLoanCode(item.loanId);

              return (
                <TouchableOpacity
                  activeOpacity={0.82}
                  key={item.id}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/investor-settlements/requests/[id]' as any,
                      params: { id: item.id },
                    })
                  }
                  style={[
                    styles.flatListItem,
                    {
                      borderBottomColor: dividerColor,
                      borderBottomWidth: index === items.length - 1 ? 0 : 1,
                      backgroundColor: 'transparent',
                    },
                  ]}
                >
                  {/* Top Row: Status badge pill on left, Expiration on right */}
                  <View style={styles.settlementCardTopRow}>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: badgeCfg.bg,
                          borderColor: badgeCfg.border,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <badgeCfg.icon color={badgeCfg.color} size={11} />
                      <AppText style={[styles.badgePillText, { color: badgeCfg.color }]}>
                        {badgeCfg.label}
                      </AppText>
                    </View>

                  </View>

                  <View style={styles.settlementExpiryRow}>
                    <View style={styles.clockTag}>
                      <Clock color={theme.mutedForeground} size={11} />
                      <AppText style={[styles.flatClockText, { color: theme.mutedForeground }]}>
                        Hạn xử lý · {formatLocaleDateTime(item.expiresAt, locale)}
                      </AppText>
                    </View>
                  </View>

                  {/* Main Info Row: Icon + Loan info + Chevron */}
                  <View style={styles.flatItemMainRow}>
                    <View
                      style={[
                        styles.flatIconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(217, 119, 6, 0.12)'
                            : modernBankingColors.warningBackground,
                        },
                      ]}
                    >
                      <ReceiptText color={theme.primary} size={18} />
                    </View>

                    <View style={styles.flatItemCenterCol}>
                      <AppText style={[styles.flatLoanLabel, { color: theme.mutedForeground }]}>
                        MÃ KHOẢN VAY
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.flatLoanCode, { color: theme.foreground }]}>
                        {shortenedLoanId}
                      </AppText>
                    </View>

                    <ChevronRight color={theme.mutedForeground} size={18} />
                  </View>

                  {/* Progress Section */}
                  <View style={styles.flatProgressSection}>
                    <View style={styles.settlementProgressHeader}>
                      <AppText
                        style={[
                          styles.flatProgressValue,
                          { color: isApproved ? modernBankingColors.success : theme.primary },
                        ]}
                      >
                        {progress.approvedPercent.toFixed(1)}% vốn đồng ý
                      </AppText>
                    </View>

                    <View style={styles.settlementActionRow}>
                      <AppText style={[styles.flatProgressLabel, { color: theme.mutedForeground }]}>
                        {formatVnd(progress.approvedOwnership)} / {formatVnd(progress.totalOwnership)}
                      </AppText>
                      <View style={styles.settlementViewButton}>
                        <AppText style={[styles.settlementViewButtonText, { color: theme.primary }]}>Xem & biểu quyết</AppText>
                        <ChevronRight color={theme.primary} size={15} />
                      </View>
                    </View>

                    <View
                      style={[
                        styles.miniTrack,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : modernBankingColors.disabled },
                      ]}
                    >
                      <View
                        style={[
                          styles.miniTrackFill,
                          {
                            width: `${Math.min(100, Math.max(0, progress.approvedPercent))}%`,
                            backgroundColor: isApproved ? modernBankingColors.success : theme.primary,
                          },
                        ]}
                      />
                    </View>

                    {item.voters && item.voters.length > 0 ? (
                      <View style={styles.flatVoterCountRow}>
                        <Users color={theme.mutedForeground} size={11} />
                        <AppText style={[styles.flatVoterCountText, { color: theme.mutedForeground }]}>
                          {item.voters.length} nhà đầu tư tham gia biểu quyết
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

// ============================================================================
// 3. INVESTOR SETTLEMENT REQUEST DETAIL & VOTE SCREEN
// ============================================================================
export function InvestorSettlementRequestScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const currentUserId = useAuthStore((state) => state.currentUser?.id);

  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<ApiInvestorSettlementRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [authState, setAuthState] = useState<VoteAuthState>('IDLE');
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const voteContext = useRef({ id, currentUserId, item });
  useEffect(() => { voteContext.current = { id, currentUserId, item }; }, [voteContext, id, currentUserId, item]);
  const voteAuth = useRef<ReturnType<typeof createSettlementVoteAuth> | null>(null);
  useEffect(() => {
    const auth = createSettlementVoteAuth({
      changed: (state, message) => { setAuthState(state); setAuthError(message); },
      verifyPin: accountSecurityApi.verifyTransactionPin,
      verifyOtp: async (otp) => {
        const userId = voteContext.current.currentUserId;
        if (!userId) throw new Error('Chưa xác định tài khoản người dùng.');
        return validateDeviceSmartOtp(userId, otp);
      },
      submit: async (decision, pin, otp) => {
        const { id: requestId, item: request } = voteContext.current;
        if (!requestId || !request || !canInvestorVote(request.status, request.myVote)) {
          throw new Error('Bạn không thể biểu quyết đề xuất này.');
        }
        const updated = await financeApi.voteInvestorSettlement(requestId, {
          decision, transactionPin: pin, smartOtp: otp,
        });
        setItem(updated);
        Alert.alert('Thành công', 'Đã ghi nhận biểu quyết của bạn.');
      },
      message: apiErrorMessage,
    });
    voteAuth.current = auth;
    return () => auth.cancel();
  }, []);
  const busy = authState !== 'IDLE';

  const load = useCallback(async (isInitial = false) => {
    if (!id) return;
    if (!isInitial) setLoading(true);
    try {
      setItem(await financeApi.investorSettlementRequest(id));
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const voteProgress = settlementVoteProgress(item?.voters ?? []);
  const badgeCfg = item ? getStatusBadgeConfig(item.status, isDark) : null;
  const userCanVote = item ? canInvestorVote(item.status, item.myVote) : false;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title="Biểu quyết tất toán"
        subtitle={item ? `Khoản vay ${formatShortLoanCode(item.loanId)}` : 'Chi tiết đề xuất'}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={[
              styles.seamlessScrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) + 32 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            {error ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
                    borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FCA5A5',
                  },
                ]}
              >
                <AlertCircle color={modernBankingColors.error} size={18} />
                <AppText style={{ color: modernBankingColors.error, flex: 1, fontSize: 14, fontWeight: '600' }}>
                  {error}
                </AppText>
              </View>
            ) : null}

            {item && badgeCfg ? (
              <>
                {/* 1. Proposal summary card */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.detailStatusRow}>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: badgeCfg.bg,
                          borderColor: badgeCfg.border,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <badgeCfg.icon color={badgeCfg.color} size={12} />
                      <AppText style={[styles.badgePillText, { color: badgeCfg.color }]}>
                        {badgeCfg.label}
                      </AppText>
                    </View>
                  </View>
                  <AppText color="mutedForeground" style={styles.detailExpiryText}>
                    Hạn xử lý · {formatLocaleDateTime(item.expiresAt, locale)}
                  </AppText>

                  <AppText style={[styles.cardTitle, { color: theme.foreground, marginTop: 4 }]}>
                    Đề xuất tất toán khoản vay {formatShortLoanCode(item.loanId)}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 14 }}>
                    Khởi tạo bởi nhà đầu tư · Cần 100% vốn đồng thuận
                  </AppText>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 10 }} />

                  {/* Financial Snapshot */}
                  <View style={styles.breakdownList}>
                    <SpecRow
                      label="Dư nợ gốc snapshot"
                      value={formatVnd(
                        Number((item.previewSnapshot as any)?.outstandingPrincipal ?? 0),
                        locale,
                      )}
                    />
                    <View
                      style={[
                        styles.dashedDivider,
                        { borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border },
                      ]}
                    />
                    <SpecRow
                      label="Dự kiến người vay trả"
                      value={formatVnd(
                        Number(
                          (item.previewSnapshot as any)?.estimatedSettlementAmount ??
                          (item.previewSnapshot as any)?.totalBorrowerPayable ??
                          0,
                        ),
                        locale,
                      )}
                    />
                    <View
                      style={[
                        styles.dashedDivider,
                        { borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border },
                      ]}
                    />
                    <SpecRow
                      label="Phí nền tảng phần của bạn"
                      value={formatVnd(Number(item.myPlatformFee ?? 0), locale)}
                    />
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 10 }} />

                  {/* Progress Block */}
                  <View style={styles.detailProgressBlock}>
                    <View style={styles.voteProgressHeader}>
                      <AppText style={{ fontSize: 14, fontWeight: '700', color: theme.foreground }}>
                        Tiến độ biểu quyết
                      </AppText>
                      <AppText
                        style={{
                          fontSize: 14,
                          fontWeight: '800',
                          color: voteProgress.approvedPercent >= 100 ? modernBankingColors.success : theme.primary,
                        }}
                      >
                        {voteProgress.approvedPercent.toFixed(1)}%
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.miniTrack,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : modernBankingColors.disabled, marginVertical: 6 },
                      ]}
                    >
                      <View
                        style={[
                          styles.miniTrackFill,
                          {
                            width: `${Math.min(100, voteProgress.approvedPercent)}%`,
                            backgroundColor:
                              voteProgress.approvedPercent >= 100 ? modernBankingColors.success : theme.primary,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.voteProgressSubRow}>
                      <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                        Vốn đồng thuận
                      </AppText>
                      <AppText style={{ fontSize: 13, fontWeight: '700', color: theme.foreground }}>
                        {formatVnd(voteProgress.approvedOwnership, locale)} / {formatVnd(voteProgress.totalOwnership, locale)}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* 2. Voters List Card */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(59, 130, 246, 0.12)'
                            : '#DBEAFE',
                        },
                      ]}
                    >
                      <Users color={isDark ? '#60A5FA' : modernBankingColors.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Danh sách nhà đầu tư biểu quyết
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        {item.voters.filter((v) => v.decision === 'APPROVED').length}/{item.voters.length} nhà đầu tư đã biểu quyết đồng ý
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 10 }} />

                  {item.voters.map((v, idx) => {
                    const isApproved = v.decision === 'APPROVED';
                    const isRejected = v.decision === 'REJECTED';
                    const isLast = idx === item.voters.length - 1;
                    return (
                      <View
                        key={v.investorId}
                        style={[
                          styles.detailVoterRow,
                          !isLast && { borderBottomColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border },
                          isLast && { borderBottomWidth: 0, paddingBottom: 2 },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <AppText style={{ fontSize: 14, fontWeight: '700', color: theme.foreground }}>
                            {formatShortUserId(v.investorId, v.investorId === currentUserId)}
                          </AppText>
                          <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                            Vốn: {formatVnd(Number(v.outstandingOwnershipCents) / 100, locale)} ({v.votingPowerPercent}%)
                          </AppText>
                        </View>
                        <View
                          style={[
                            styles.badgePill,
                            {
                              backgroundColor: isApproved
                                ? isDark
                                  ? 'rgba(16, 185, 129, 0.18)'
                                  : modernBankingColors.successBackground
                                : isRejected
                                  ? isDark
                                    ? 'rgba(239, 68, 68, 0.18)'
                                    : modernBankingColors.errorBackground
                                  : isDark
                                    ? 'rgba(255, 255, 255, 0.08)'
                                    : modernBankingColors.surfaceSecondary,
                            },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.badgePillText,
                              {
                                color: isApproved ? modernBankingColors.success : isRejected ? modernBankingColors.error : theme.mutedForeground,
                              },
                            ]}
                          >
                            {isApproved ? 'Đồng ý' : isRejected ? 'Từ chối' : 'Chờ bỏ phiếu'}
                          </AppText>
                        </View>
                      </View>
                    );
                  })}
                </View>

                {/* 3. CAST VOTE SECTION CARD */}
                {userCanVote ? (
                  <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View style={styles.cardHeaderRow}>
                      <View
                        style={[
                          styles.iconSquare,
                          {
                            backgroundColor: isDark
                              ? 'rgba(245, 158, 11, 0.12)'
                              : `${theme.primary}15`,
                          },
                        ]}
                      >
                        <LockKeyhole color={theme.primary} size={16} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                          Bỏ phiếu biểu quyết
                        </AppText>
                        <AppText color="mutedForeground" style={styles.cardSubtitle}>
                          Bạn sẽ không nhận phần lãi chưa phát sinh nếu borrower đồng ý
                        </AppText>
                      </View>
                    </View>

                    <View style={styles.voteBtnRow}>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => voteAuth.current?.open('APPROVE')}
                        style={[styles.voteActionBtn, { backgroundColor: modernBankingColors.success, opacity: busy ? 0.5 : 1 }]}
                      >
                        <CheckCircle2 color={modernBankingColors.white} size={18} />
                        <AppText style={styles.primaryBtnText}>Đồng ý</AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={busy}
                        onPress={() => voteAuth.current?.open('REJECT')}
                        style={[styles.voteActionBtn, { backgroundColor: modernBankingColors.error, opacity: busy ? 0.5 : 1 }]}
                      >
                        <XCircle color={modernBankingColors.white} size={18} />
                        <AppText style={styles.primaryBtnText}>Từ chối</AppText>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      {(authState === 'PIN_REQUIRED' || authState === 'PIN_VERIFYING') && <TransactionPinModal
        visible={authState === 'PIN_REQUIRED' || authState === 'PIN_VERIFYING'}
        working={authState === 'PIN_VERIFYING'}
        errorMessage={authError}
        onClose={() => voteAuth.current?.cancel()}
        onContinue={(pin) => void voteAuth.current?.verifyPin(pin)}
      />}
      {(authState === 'OTP_REQUIRED' || authState === 'OTP_VERIFYING' || authState === 'SUBMITTING_VOTE') && <TransactionSmartOtpModal
        visible={authState === 'OTP_REQUIRED' || authState === 'OTP_VERIFYING' || authState === 'SUBMITTING_VOTE'}
        working={authState === 'OTP_VERIFYING' || authState === 'SUBMITTING_VOTE'}
        userId={currentUserId}
        errorMessage={authError}
        onClose={() => voteAuth.current?.cancel()}
        onSubmit={(otp) => voteAuth.current?.verifyOtp(otp)}
        subtitle="Bỏ phiếu biểu quyết"
      />}
    </View>
  );
}

// ============================================================================
// 4. BORROWER SETTLEMENT LIST SCREEN
// ============================================================================
export function BorrowerSettlementListScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.borderSubtle;

  const [items, setItems] = useState<ApiInvestorSettlementRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false, isInitial = false) => {
    if (!isRefresh && !isInitial) setLoading(true);
    try {
      setItems(await financeApi.borrowerInvestorSettlementRequests());
    } catch (e) {
      Alert.alert('Không tải được đề nghị', apiErrorMessage(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title="Đề nghị tất toán sớm"
        subtitle="Danh sách các đề nghị từ nhà đầu tư gửi cho bạn"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom, 24) + 24,
          }}
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                setRefreshing(true);
                void load(true);
              }}
              refreshing={refreshing}
              tintColor={theme.primary}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* Header Summary Strip */}
          <View
            style={[
              styles.flatListHeaderStrip,
              {
                borderBottomColor: dividerColor,
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : modernBankingColors.surfaceSecondary,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Layers color={theme.primary} size={14} />
              <AppText style={[styles.flatListHeaderTitle, { color: theme.foreground }]}>
                Đề nghị từ nhà đầu tư ({items.length})
              </AppText>
            </View>
            <AppText style={[styles.flatListHeaderHint, { color: theme.mutedForeground }]}>
              Chạm để xem chi tiết & quyết định
            </AppText>
          </View>

          {!items.length ? (
            <View style={styles.flatEmptyBox}>
              <View
                style={[
                  styles.flatEmptyIconBox,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surfaceSecondary },
                ]}
              >
                <FileText color={theme.mutedForeground} size={32} />
              </View>
              <AppText style={[styles.flatEmptyTitle, { color: theme.foreground }]}>
                Không có đề nghị nào
              </AppText>
              <AppText style={[styles.flatEmptySub, { color: theme.mutedForeground }]}>
                Bạn chưa nhận được đề nghị tất toán sớm nào từ nhà đầu tư.
              </AppText>
            </View>
          ) : (
            items.map((item, index) => {
              const badgeCfg = getStatusBadgeConfig(item.status, isDark);
              const isLast = index === items.length - 1;

              return (
                <TouchableOpacity
                  activeOpacity={0.7}
                  key={item.id}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/investor-settlements/borrower/[id]' as any,
                      params: { id: item.id },
                    })
                  }
                  style={[
                    styles.flatListItem,
                    {
                      borderBottomColor: dividerColor,
                      borderBottomWidth: isLast ? 0 : 1,
                      backgroundColor: isDark ? 'transparent' : modernBankingColors.surface,
                    },
                  ]}
                >
                  <View style={styles.flatItemTopRow}>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: badgeCfg.bg,
                          borderColor: badgeCfg.border,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <badgeCfg.icon color={badgeCfg.color} size={11} />
                      <AppText style={[styles.badgePillText, { color: badgeCfg.color }]}>
                        {badgeCfg.label}
                      </AppText>
                    </View>
                    <View style={styles.clockTag}>
                      <Clock color={theme.mutedForeground} size={11} />
                      <AppText style={[styles.flatClockText, { color: theme.mutedForeground }]}>
                        Hết hạn {formatLocaleDateTime(item.expiresAt, locale)}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.flatItemMainRow}>
                    <View
                      style={[
                        styles.flatIconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(217, 119, 6, 0.12)'
                            : modernBankingColors.warningBackground,
                        },
                      ]}
                    >
                      <ReceiptText color={theme.primary} size={18} />
                    </View>

                    <View style={styles.flatItemCenterCol}>
                      <AppText style={[styles.flatLoanLabel, { color: theme.mutedForeground }]}>
                        MÃ KHOẢN VAY
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.flatLoanCode, { color: theme.foreground }]}>
                        {formatShortLoanCode(item.loanId)}
                      </AppText>
                    </View>

                    <ChevronRight color={theme.mutedForeground} size={18} />
                  </View>

                  <AppText style={{ fontSize: 14, color: theme.mutedForeground }}>
                    Nhà đầu tư đề nghị tất toán sớm hợp đồng vay này
                  </AppText>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

// ============================================================================
// 5. BORROWER SETTLEMENT DETAIL & DECISION SCREEN
// ============================================================================
export function BorrowerSettlementDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const currentUserId = useAuthStore((state) => state.currentUser?.id);

  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<ApiInvestorSettlementRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [pendingDecision, setPendingDecision] = useState<'ACCEPT' | 'REJECT' | null>(null);
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.borderSubtle;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border;

  const load = useCallback(async (silent = false, isInitial = false) => {
    if (!id) return;
    if (!silent && !isInitial) setLoading(true);
    try {
      setItem(await financeApi.borrowerInvestorSettlementRequest(id));
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load(true);
  }, [load]);

  const badgeCfg = item ? getStatusBadgeConfig(item.status, isDark) : null;
  const canDecide = item ? canBorrowerDecide(item.status) : false;
  const canResume = item ? canBorrowerResume(item.status) : false;
  const canAct = canOpenBorrowerSettlementAuth({ canDecide, canResume, working });

  const handleAuthSubmit = async ({ pin, otp }: { pin: string; otp: string }) => {
    if (!id || !pendingDecision) return;
    setWorking(true);
    setAuthError(null);
    try {
      if (pendingDecision === 'REJECT') {
        await financeApi.rejectInvestorSettlement(id, {
          transactionPin: pin,
          smartOtp: otp,
        });
        setAuthModalVisible(false);
        setPendingDecision(null);
        Alert.alert('Đã từ chối', 'Bạn đã từ chối đề nghị tất toán sớm từ nhà đầu tư.');
      } else {
        if (!item?.quoteSnapshot?.quoteId || !item.quoteToken) {
          throw new Error('Dữ liệu báo giá tất toán không hợp lệ hoặc đã hết hạn.');
        }
        await financeApi.acceptInvestorSettlement(id, {
          quoteId: item.quoteSnapshot.quoteId,
          quoteToken: item.quoteToken,
          transactionPin: pin,
          smartOtp: otp,
        });
        setAuthModalVisible(false);
        setPendingDecision(null);
        Alert.alert('Thành công', 'Đã xác nhận tất toán sớm khoản vay.');
      }
      await load(true);
    } catch (e) {
      const msg = apiErrorMessage(e);
      setAuthError(msg);
      setError(msg);
      await load(true);
    } finally {
      setWorking(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        title="Đề nghị của nhà đầu tư"
        subtitle={item ? `Khoản vay ${formatShortLoanCode(item.loanId)}` : 'Chi tiết đề xuất'}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
          <AppText color="mutedForeground" style={{ marginTop: 12, fontSize: 14 }}>
            Đang tải dữ liệu tất toán...
          </AppText>
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={[
              styles.seamlessScrollContent,
              { paddingBottom: Math.max(insets.bottom, 24) + 40 },
            ]}
            refreshControl={
              <RefreshControl
                onRefresh={onRefresh}
                refreshing={refreshing}
                tintColor={theme.primary}
              />
            }
            showsVerticalScrollIndicator={false}
          >
            {error ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
                    borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FCA5A5',
                  },
                ]}
              >
                <AlertCircle color={modernBankingColors.error} size={18} />
                <AppText style={{ color: modernBankingColors.error, flex: 1, fontSize: 14, fontWeight: '600' }}>
                  {error}
                </AppText>
              </View>
            ) : null}

            {item && badgeCfg ? (
              <>
                {/* 1. BORROWER RIGHTS NOTICE CARD */}
                <View
                  style={[
                    styles.seamlessEligibilityBanner,
                    {
                      backgroundColor: item.status === 'COMPLETED'
                        ? (isDark ? 'rgba(16, 185, 129, 0.10)' : modernBankingColors.successBackground)
                        : (isDark ? 'rgba(59, 130, 246, 0.1)' : modernBankingColors.primaryLight),
                      borderColor: item.status === 'COMPLETED'
                        ? (isDark ? 'rgba(16, 185, 129, 0.25)' : '#BBF7D0')
                        : (isDark ? 'rgba(59, 130, 246, 0.25)' : '#BFDBFE'),
                    },
                  ]}
                >
                  <View style={styles.eligibilityRow}>
                    <View
                      style={[
                        styles.iconCircle,
                        { backgroundColor: item.status === 'COMPLETED' ? (isDark ? 'rgba(16, 185, 129, 0.2)' : modernBankingColors.successBackground) : isDark ? 'rgba(59, 130, 246, 0.2)' : '#DBEAFE' },
                      ]}
                    >
                      <Info color={item.status === 'COMPLETED' ? modernBankingColors.success : isDark ? '#60A5FA' : modernBankingColors.primary} size={18} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText
                        style={[
                          styles.eligibilityTitle,
                          { color: item.status === 'COMPLETED' ? modernBankingColors.success : isDark ? '#93C5FD' : modernBankingColors.primary },
                        ]}
                      >
                        {item.status === 'COMPLETED' ? 'Đã hoàn tất tất toán' : 'Quyền quyết định của Người vay'}
                      </AppText>
                      <AppText
                        style={[
                          styles.eligibilitySubtitle,
                          { color: item.status === 'COMPLETED' ? (isDark ? '#A7F3D0' : modernBankingColors.success) : isDark ? modernBankingColors.textMuted : modernBankingColors.textPrimary },
                        ]}
                      >
                        {item.status === 'COMPLETED' ? 'Khoản vay đã được tất toán thành công.' : 'Bạn có toàn quyền đồng ý hoặc từ chối đề xuất này. Bạn hoàn toàn không bắt buộc phải tất toán sớm.'}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* 2. HERO TOTAL AMOUNT CARD */}
                <View style={[styles.seamlessHero, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.heroBadgeRow}>
                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: badgeCfg.bg,
                          borderColor: badgeCfg.border,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <badgeCfg.icon color={badgeCfg.color} size={12} />
                      <AppText style={[styles.badgePillText, { color: badgeCfg.color }]}>
                        {badgeCfg.label}
                      </AppText>
                    </View>

                    {item.status === 'WAITING_BORROWER' ? (
                      <View style={styles.clockTag}>
                        <Clock color={theme.mutedForeground} size={11} />
                        <AppText
                          color="mutedForeground"
                          numberOfLines={1}
                          style={{ fontSize: 13, fontWeight: '600' }}
                        >
                          Hạn: {formatLocaleDateTime(item.expiresAt, locale)}
                        </AppText>
                      </View>
                    ) : null}
                  </View>

                  <AppText style={[styles.heroAmountLabel, { color: theme.mutedForeground }]}>
                    {item.status === 'COMPLETED' ? 'TỔNG BORROWER ĐÃ THANH TOÁN' : 'TỔNG TIỀN BẠN CẦN THANH TOÁN'}
                  </AppText>
                  <AppText style={[styles.heroBigAmount, { color: theme.primary }]}>
                    {formatVnd(
                      Number(
                        item.quoteSnapshot?.totalBorrowerPayable ??
                        item.previewSnapshot?.estimatedSettlementAmount ??
                        0,
                      ),
                      locale,
                    )}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.heroAmountSub}>
                    {item.status === 'COMPLETED' ? 'Khoản thanh toán đã được ghi nhận hoàn tất.' : 'Nghĩa vụ tài chính thực tế cần thanh toán để hoàn tất tất toán sớm'}
                  </AppText>
                </View>

                {/* 3. FINANCIAL BREAKDOWN SPECIFICATIONS (CARD) */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(245, 158, 11, 0.12)'
                            : `${theme.primary}15`,
                        },
                      ]}
                    >
                      <ReceiptText color={theme.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Chi tiết nghĩa vụ tài chính
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        {item.status === 'COMPLETED' ? 'Các khoản thực tế tại ngày tất toán' : 'Bảng kê các khoản thanh toán dự kiến khi tất toán sớm'}
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 12 }} />

                  <View style={styles.specList}>
                    <SpecRow
                      label={item.status === 'COMPLETED' ? 'Dư nợ gốc đã tất toán' : 'Dư nợ gốc'}
                      value={formatVnd(
                        Number(
                          item.quoteSnapshot?.principal ??
                          item.previewSnapshot?.outstandingPrincipal ??
                          0,
                        ),
                        locale,
                      )}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      label={item.status === 'COMPLETED' ? 'Lãi thực tế đến ngày tất toán' : 'Lãi trong hạn phát sinh'}
                      value={formatVnd(
                        Number(
                          item.quoteSnapshot?.normalInterest ??
                          item.previewSnapshot?.normalInterest ??
                          0,
                        ),
                        locale,
                      )}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      label="Nghĩa vụ quá hạn hợp lệ"
                      value={formatVnd(Number(item.quoteSnapshot?.overdueObligations ?? 0), locale)}
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      freeBadge
                      label="Phí tất toán sớm"
                      value="0 ₫"
                    />
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <SpecRow
                      freeBadge
                      label="Phí nền tảng người vay chịu"
                      value="0 ₫"
                    />
                  </View>
                </View>

                {/* 4. PROPOSAL TIMELINE & METADATA (CARD) */}
                <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.sectionHeaderRow}>
                    <View
                      style={[
                        styles.iconSquare,
                        {
                          backgroundColor: isDark
                            ? 'rgba(59, 130, 246, 0.12)'
                            : '#DBEAFE',
                        },
                      ]}
                    >
                      <FileText color={isDark ? '#60A5FA' : modernBankingColors.primary} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                        Thông tin đề xuất tất toán
                      </AppText>
                      <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                        Dữ liệu đề nghị khởi tạo bởi nhóm Nhà đầu tư
                      </AppText>
                    </View>
                  </View>

                  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: 12 }} />

                  <View style={styles.timelineList}>
                    <TimelineRow
                      icon={Calendar}
                      label="Mã khoản vay:"
                      value={formatShortLoanCode(item.loanId)}
                    />
                    {item.createdAt ? (
                      <>
                        <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                        <TimelineRow
                          icon={Clock}
                          label="Thời gian gửi đề xuất:"
                          value={formatLocaleDateTime(item.createdAt, locale)}
                        />
                      </>
                    ) : null}
                    <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                    <TimelineRow
                      highlight={item.status === 'WAITING_BORROWER'}
                      icon={Clock}
                      label="Hạn phản hồi:"
                      value={formatLocaleDateTime(item.expiresAt, locale)}
                    />
                    {item.completedAt ? (
                      <>
                        <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                        <TimelineRow
                          icon={CheckCircle2}
                          label="Thời gian hoàn tất:"
                          value={formatLocaleDateTime(item.completedAt, locale)}
                        />
                      </>
                    ) : null}
                  </View>
                </View>

                {/* 5. DECISION & ACTIONS (CARD, NO INLINE PIN/OTP) */}
                {canDecide || canResume ? (
                  <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <View
                      style={[
                        styles.authNoticeBox,
                        {
                          backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : modernBankingColors.warningBackground,
                          borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : modernBankingColors.border,
                        },
                      ]}
                    >
                      <ShieldCheck color={theme.primary} size={18} style={{ marginTop: 1 }} />
                      <View style={{ flex: 1 }}>
                        <AppText style={[styles.authNoticeTitle, { color: theme.foreground }]}>
                          Xác thực bảo mật 2 bước
                        </AppText>
                        <AppText color="mutedForeground" style={styles.authNoticeText}>
                          Thao tác yêu cầu xác thực bằng mã PIN và Smart OTP để đảm bảo an toàn giao dịch.
                        </AppText>
                      </View>
                    </View>

                    <View style={{ marginTop: 16 }}>
                      {canResume ? (
                        <TouchableOpacity
                          disabled={!canAct}
                          onPress={() => {
                            setPendingDecision('ACCEPT');
                            setAuthError(null);
                            setAuthModalVisible(true);
                          }}
                          style={[
                            styles.primaryBtn,
                            {
                              backgroundColor: modernBankingColors.success,
                              opacity: !canAct ? 0.6 : 1,
                            },
                          ]}
                        >
                          {working ? (
                            <ActivityIndicator color={modernBankingColors.white} size="small" />
                          ) : (
                            <AppText style={styles.primaryBtnText}>Tiếp tục tất toán</AppText>
                          )}
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.voteBtnRow}>
                          <TouchableOpacity
                            disabled={!canAct}
                            onPress={() => {
                              setPendingDecision('ACCEPT');
                              setAuthError(null);
                              setAuthModalVisible(true);
                            }}
                            style={[
                              styles.voteActionBtn,
                              {
                                backgroundColor: modernBankingColors.success,
                                opacity: !canAct ? 0.6 : 1,
                              },
                            ]}
                          >
                            <AppText style={styles.primaryBtnText}>Đồng ý tất toán</AppText>
                          </TouchableOpacity>

                          {canDecide ? (
                            <TouchableOpacity
                              disabled={!canAct}
                              onPress={() => {
                                setPendingDecision('REJECT');
                                setAuthError(null);
                                setAuthModalVisible(true);
                              }}
                              style={[
                                styles.voteActionBtn,
                                {
                                  backgroundColor: modernBankingColors.error,
                                  opacity: !canAct ? 0.6 : 1,
                                },
                              ]}
                            >
                              <AppText style={styles.primaryBtnText}>Từ chối</AppText>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      )}
                    </View>
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* 2-Step Modal for PIN and Smart OTP */}
      <TransactionAuthModal
        currentUserId={currentUserId}
        description={
          pendingDecision === 'ACCEPT'
            ? canResume
              ? 'Nhập mã PIN giao dịch để tiếp tục tiến trình tất toán'
              : 'Nhập mã PIN giao dịch để đồng ý tất toán sớm khoản vay'
            : 'Nhập mã PIN giao dịch để từ chối đề nghị tất toán này'
        }
        errorMessage={authError}
        onClose={() => {
          setAuthModalVisible(false);
          setPendingDecision(null);
          setAuthError(null);
        }}
        onSubmit={handleAuthSubmit}
        submitButtonText="Xác nhận"
        title={
          pendingDecision === 'ACCEPT'
            ? canResume
              ? 'Tiếp tục tất toán'
              : 'Đồng ý tất toán sớm'
            : 'Từ chối đề nghị'
        }
        visible={authModalVisible}
        working={working}
      />
    </View>
  );
}

// ============================================================================
// HELPER SUBCOMPONENTS
// ============================================================================
function SpecRow({
  label,
  value,
  freeBadge = false,
  strong = false,
}: {
  label: string;
  value: string;
  freeBadge?: boolean;
  strong?: boolean;
}) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  return (
    <View style={styles.specRow}>
      <AppText color="mutedForeground" style={styles.specLabel}>
        {label}
      </AppText>
      <View style={styles.specValueRow}>
        {freeBadge ? (
          <View
            style={[
              styles.freePill,
              { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : modernBankingColors.successBackground },
            ]}
          >
            <AppText style={styles.freePillText}>Miễn phí</AppText>
          </View>
        ) : null}
        <AppText
          style={[
            styles.specValue,
            {
              color: strong ? theme.primary : theme.foreground,
              fontWeight: strong ? '800' : '600',
            },
          ]}
        >
          {value}
        </AppText>
      </View>
    </View>
  );
}

function TimelineRow({
  icon: Icon,
  label,
  value,
  highlight = false,
}: {
  icon: React.ComponentType<{ color: string; size: number }>;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineLabelGroup}>
        <Icon color={highlight ? theme.primary : theme.mutedForeground} size={14} />
        <AppText
          style={[
            styles.timelineLabel,
            { color: highlight ? theme.foreground : theme.mutedForeground, fontWeight: highlight ? '700' : '500' },
          ]}
        >
          {label}
        </AppText>
      </View>
      <AppText
        numberOfLines={1}
        style={[
          styles.timelineValue,
          {
            color: highlight ? theme.primary : theme.foreground,
            fontWeight: highlight ? '800' : '600',
          },
        ]}
      >
        {value}
      </AppText>
    </View>
  );
}
// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  content: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  detailContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  detailSection: {
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  detailStatusRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailExpiryText: {
    fontSize: 14,
    lineHeight: 19,
  },
  detailProgressBlock: {
    gap: 8,
    marginTop: 4,
    paddingVertical: 4,
  },
  detailVoterRow: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  detailVoteSection: {
    borderTopWidth: 1,
    gap: 8,
    paddingTop: 12,
  },

  // Seamless Card Layout Styles
  seamlessScrollContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  seamlessEligibilityBanner: {
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  seamlessHero: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  heroBigAmount: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  metricsStrip: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  metricCol: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  metricColLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  metricColVal: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metricColDivider: {
    height: 24,
    width: StyleSheet.hairlineWidth,
  },
  sectionBlock: {
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  sectionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  sectionSubtitle: {
    fontSize: 14,
    marginTop: 2,
  },
  specList: {
    marginTop: 2,
  },

  // Auth Notice Box (for modal trigger)
  authNoticeBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  authNoticeTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  authNoticeText: {
    fontSize: 13,
    lineHeight: 19,
  },

  // Cards & Blocks
  card: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  cardHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 10,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  iconCircle: {
    alignItems: 'center',
    borderRadius: 18,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },

  // Eligibility Banner
  eligibilityBanner: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  eligibilityRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
  },
  badgePillRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  badgePill: {
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  badgePillText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  eligibilityTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  eligibilitySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },

  // Error Banner
  errorBanner: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },

  // Term Progress Bar
  progressBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  progressHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  trackContainer: {
    borderRadius: 5,
    height: 9,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  trackFill: {
    borderRadius: 5,
    bottom: 0,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  cutoffIndicator: {
    bottom: 0,
    left: '50%',
    position: 'absolute',
    top: 0,
    width: 2,
    zIndex: 2,
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  scaleLabel: {
    fontSize: 13,
  },
  cutoffLabelWrap: {
    alignItems: 'center',
  },

  // Timeline Rows
  timelineList: {
    gap: 8,
    marginTop: 4,
  },
  timelineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 34,
    paddingVertical: 4,
  },
  timelineLabelGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 7,
  },
  timelineLabel: {
    fontSize: 14,
  },
  timelineValue: {
    fontSize: 14,
    flexShrink: 1,
    fontWeight: '600',
    textAlign: 'right',
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 6,
  },

  // Hero Amount Banner
  heroAmountBox: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  heroAmountLabel: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  heroAmountVal: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  heroAmountSub: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 2,
  },

  // Spec Rows
  breakdownList: {
    marginTop: 4,
  },
  specRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 34,
    paddingVertical: 4,
  },
  specLabel: {
    fontSize: 14,
  },
  specValueRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  specValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  freePill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  freePillText: {
    color: modernBankingColors.success,
    fontSize: 13,
    fontWeight: '700',
  },

  // Fee Sub Card
  feeSubCard: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    padding: 12,
  },
  feeSubHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  feeSubTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  feeSubRows: {
    gap: 6,
  },
  feeSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  // Rules Badges
  ruleBadgesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ruleBadgeCol: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    gap: 3,
    paddingVertical: 8,
  },
  ruleBadgeLabel: {
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  ruleBadgeVal: {
    fontSize: 14,
    fontWeight: '800',
  },

  // Policy Bullet List
  policyBulletList: {
    gap: 7,
    marginTop: 4,
  },
  policyBulletItem: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },
  bulletDot: {
    backgroundColor: modernBankingColors.primary,
    borderRadius: 3,
    height: 6,
    marginTop: 6,
    width: 6,
  },
  policyBulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },

  // Auth Inputs
  inputGroup: {
    gap: 6,
  },
  labelWithActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  autoOtpBtn: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 2,
  },
  autoOtpText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inputContainer: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  inputField: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 8,
  },

  // Action Buttons
  primaryBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  voteBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  voteActionBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
    padding: 10,
  },
  secondaryLinkBtn: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  secondaryLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },

  // List Items
  listItemHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  listCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  clockTag: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 4,
  },
  voteProgressHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  voteProgressSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  miniTrack: {
    borderRadius: 3,
    height: 6,
    overflow: 'hidden',
    width: '100%',
  },
  miniTrackFill: {
    borderRadius: 3,
    height: '100%',
  },

  // Voters item
  voterItemRow: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },

  // Empty state
  emptyCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 32,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 8,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
  },

  // Cardless Flat List Styles
  flatListHeaderStrip: {
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  flatListHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  flatListHeaderHint: {
    fontSize: 14,
    lineHeight: 19,
    paddingLeft: 25,
  },
  flatListItem: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  flatItemTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flatClockText: {
    fontSize: 13,
  },
  flatItemMainRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  settlementCardTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  settlementExpiryRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    minHeight: 18,
    paddingLeft: 2,
  },
  settlementProgressHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  settlementActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  settlementViewButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
    paddingLeft: 8,
    paddingVertical: 4,
  },
  settlementViewButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  flatIconSquare: {
    alignItems: 'center',
    borderRadius: 10,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  flatItemCenterCol: {
    flex: 1,
  },
  flatLoanLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  flatLoanCode: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  flatProgressSection: {
    gap: 6,
    marginTop: 2,
  },
  flatProgressLabel: {
    fontSize: 13,
  },
  flatProgressValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  flatVoterCountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
  },
  flatVoterCountText: {
    fontSize: 13,
  },
  flatEmptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 56,
  },
  flatEmptyIconBox: {
    alignItems: 'center',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: 8,
    width: 64,
  },
  flatEmptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  flatEmptySub: {
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  heroBadgeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 10,
    width: '100%',
  },
});
