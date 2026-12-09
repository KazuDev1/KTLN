import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, CheckCircle2, ChevronRight, Clock, FileText, Layers, LockKeyhole, ReceiptText, Users, XCircle } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { apiErrorMessage, financeApi, type ApiInvestorSettlementRequest } from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { canInvestorVote, formatShortLoanCode, formatShortUserId, settlementVoteProgress } from './investor-settlement-actions';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { createSettlementVoteAuth, type VoteAuthState } from './settlement-vote-auth';
import { validateDeviceSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { TransactionPinModal, TransactionSmartOtpModal } from '@/features/auth/components/transaction-auth-modal';
import { getStatusBadgeConfig, SpecRow } from './investor-settlement-ui';
import { styles } from './investor-settlement.styles';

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
              colors={[theme.primary]}
              onRefresh={() => {
                setRefreshing(true);
                void load(true);
              }}
              progressBackgroundColor={theme.surface}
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
