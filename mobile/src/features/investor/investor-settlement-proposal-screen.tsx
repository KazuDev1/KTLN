import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, ArrowRight, Calendar, CheckCircle2, Clock, FileText, ReceiptText, Send, ShieldAlert, ShieldCheck, Users } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { apiErrorMessage, financeApi, type ApiInvestorSettlementPreview } from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { canOpenSettlementProposalAuth, formatShortLoanCode } from './investor-settlement-actions';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { TransactionAuthModal } from '@/features/auth/components/transaction-auth-modal';
import { SpecRow, TimelineRow } from './investor-settlement-ui';
import { styles } from './investor-settlement.styles';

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
                colors={[theme.primary]}
                onRefresh={() => {
                  setRefreshing(true);
                  void reload(true);
                }}
                progressBackgroundColor={theme.surface}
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
                      <AppText color="mutedForeground" style={{ fontSize: 13, marginBottom: 4 }}>Khoản vay {formatShortLoanCode(preview.loanId)}</AppText>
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
