import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AlertCircle, Calendar, CheckCircle2, ChevronRight, Clock, FileText, Info, Layers, ReceiptText, ShieldCheck } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { apiErrorMessage, financeApi, type ApiInvestorSettlementRequest } from '@/features/finance/api/finance.api';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { canBorrowerDecide, canBorrowerResume, canOpenBorrowerSettlementAuth, formatShortLoanCode } from './investor-settlement-actions';
import { useTheme } from '@/hooks/use-theme';
import { useResponsive } from '@/hooks/use-responsive';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { TransactionAuthModal } from '@/features/auth/components/transaction-auth-modal';
import { getStatusBadgeConfig, SpecRow, TimelineRow } from './investor-settlement-ui';
import { styles } from './investor-settlement.styles';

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

export function BorrowerSettlementDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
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
          behavior={getSafeKeyboardBehavior(Platform.OS)}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={[
              styles.seamlessScrollContent,
              {
                alignSelf: 'center',
                maxWidth: contentMaxWidth,
                paddingBottom: Math.max(insets.bottom, 24) + 40,
                paddingHorizontal: horizontalPadding,
                width: '100%',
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
