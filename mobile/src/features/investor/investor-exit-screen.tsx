import { cardLayout, modernBankingColors } from '@/theme/tokens';
import React,{ useCallback, useEffect, useMemo, useState } from 'react';
import {
ActivityIndicator,
FlatList,
Modal,
Pressable,
RefreshControl,
ScrollView,
StyleSheet,
TextInput,
TouchableOpacity,
View,
} from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
AlertCircle,
ArrowLeft,
Check,
Clock3,
ReceiptText,
Send,
ShieldCheck,
WalletCards,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import {
ApiInvestorExitListing,
ApiInvestorExitRequest,
ApiInvestmentTransfer,
FinanceApiError,
apiErrorMessage,
financeApi,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import {
buyerCanRetryExit,
canAcceptBuyerExit,
canOpenSellerExitAuth,
sellerCanCancelExit,
} from './investor-exit-actions';
import { TransactionAuthModal } from '@/features/auth/components/transaction-auth-modal';

type ExitRequestWithSide = ApiInvestorExitRequest & { side?: 'SELLER' | 'BUYER' };

// ============================================================================
// 1. INVESTOR EXIT MARKET SCREEN (Danh sách chuyển nhượng & Giao dịch)
// ============================================================================
export function InvestorExitMarketScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ investmentId?: string }>();
  const [pane, setPane] = useState<'MARKET' | 'HISTORY'>(params.investmentId ? 'HISTORY' : 'MARKET');
  const [listings, setListings] = useState<ApiInvestorExitListing[]>([]);
  const [requests, setRequests] = useState<ExitRequestWithSide[]>([]);
  const [transfers, setTransfers] = useState<ApiInvestmentTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [selected, setSelected] = useState<ApiInvestorExitListing | null>(null);
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async (isInitial = false) => {
    if (!isInitial) {
      setLoading(true);
      setError('');
    }
    try {
      const [market, mine] = await Promise.all([
        financeApi.investorExitListings(),
        financeApi.investorExitsMine(),
      ]);
      setListings(market);
      setRequests(mine.requests as ExitRequestWithSide[]);
      setTransfers(mine.transfers);
    } catch (caught) {
      setError(apiErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void reload();
    }, 0);
    return () => clearTimeout(timer);
  }, [reload]);

  const amount = useMemo(() => (value: number) => formatVnd(value, locale), [locale]);

  const acceptListing = async () => {
    const listing = selected;
    if (
      !listing ||
      !canAcceptBuyerExit({
        hasSelectedListing: true,
        working,
        acceptedTerms: accepted,
        pinLength: pin.length,
        otpLength: otp.length,
      })
    )
      return;
    setWorking(true);
    setError('');
    try {
      await financeApi.acceptInvestorExit(listing.exitRequestId, {
        acceptTerms: true,
        transactionPin: pin,
        smartOtp: otp,
      });
      setSelected(null);
      setPin('');
      setOtp('');
      setAccepted(false);
      await reload();
      setPane('HISTORY');
    } catch (caught) {
      const message = apiErrorMessage(caught);
      setOtp('');
      if (caught instanceof FinanceApiError && caught.code === 'EXIT_QUOTE_STALE') {
        setSelected(null);
        setAccepted(false);
        setPin('');
        await reload();
        setPane('MARKET');
      }
      setError(message);
    } finally {
      setWorking(false);
    }
  };

  const cancel = async (request: ExitRequestWithSide) => {
    setWorking(true);
    setError('');
    try {
      await financeApi.cancelInvestorExit(request.id);
      await reload();
    } catch (caught) {
      setError(apiErrorMessage(caught));
    } finally {
      setWorking(false);
    }
  };

  const renderListing = ({ item }: { item: ApiInvestorExitListing }) => (
    <View style={[styles.marketCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: `${theme.primary}18` }]}>
          <WalletCards color={theme.primary} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">Khoản vay {item.loan.referenceCode ?? item.loan.id.slice(-8)}</AppText>
          <AppText color="mutedForeground" variant="caption">
            Đang hoạt động · Trả nợ đúng hạn
          </AppText>
        </View>
        <ShieldCheck color={modernBankingColors.success} size={18} />
      </View>
      <View style={styles.metrics}>
        <Metric label="Giá chuyển nhượng" value={amount(item.transferPrice)} color={theme.primary} />
        <Metric label="Lãi suất năm" value={`${item.loan.annualInterestRate ?? '—'}%`} />
        <Metric label="Kỳ hạn" value={`${item.loan.termMonths} tháng`} />
      </View>
      <AppText color="mutedForeground" variant="caption">
        Dư nợ gốc: {amount(item.outstandingPrincipal)} · Phí: 0 đ
      </AppText>
      <AppText color="mutedForeground" variant="caption">
        Đáo hạn: {item.loan.maturityDate ? formatLocaleDate(item.loan.maturityDate, locale) : 'Chưa xác định'}
      </AppText>
      <Pressable
        style={[styles.primaryButton, { backgroundColor: theme.primary }]}
        onPress={() => {
          setSelected(item);
          setError('');
        }}
      >
        <AppText style={styles.primaryButtonText}>Nhận chuyển nhượng</AppText>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Chuyển nhượng vị thế đầu tư"
        title="Thoát khoản đầu tư"
      />
      <View style={[styles.segment, { backgroundColor: theme.input, borderColor: theme.border }]}>
        {(['MARKET', 'HISTORY'] as const).map((item) => (
          <Pressable
            key={item}
            onPress={() => setPane(item)}
            style={[styles.segmentButton, pane === item && { backgroundColor: theme.surface }]}
          >
            <AppText variant="label" color={pane === item ? 'primary' : 'mutedForeground'}>
              {item === 'MARKET' ? 'Danh sách mua' : 'Giao dịch của tôi'}
            </AppText>
          </Pressable>
        ))}
      </View>
      {error ? <AppText style={[styles.error, { color: modernBankingColors.error }]}>{error}</AppText> : null}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} />
        </View>
      ) : pane === 'MARKET' ? (
        <FlatList
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 32 }]}
          data={listings}
          keyExtractor={(item) => item.exitRequestId}
          renderItem={renderListing}
          refreshControl={
            <RefreshControl
              colors={[theme.primary]}
              onRefresh={reload}
              progressBackgroundColor={theme.surface}
              refreshing={loading}
              tintColor={theme.primary}
            />
          }
          ListEmptyComponent={
            <Empty
              title="Chưa có vị thế đang chào bán"
              text="Các khoản đầu tư đủ điều kiện sẽ xuất hiện tại đây."
            />
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 16) + 32 }]}
          refreshControl={
            <RefreshControl
              colors={[theme.primary]}
              onRefresh={reload}
              progressBackgroundColor={theme.surface}
              refreshing={loading}
              tintColor={theme.primary}
            />
          }
        >
          {params.investmentId ? (
            <Pressable
              style={[styles.primaryButton, { backgroundColor: theme.primary }]}
              onPress={() =>
                router.push({
                  pathname: '/(app)/investor-exits/new' as any,
                  params: { investmentId: params.investmentId },
                })
              }
            >
              <AppText style={styles.primaryButtonText}>Tạo listing chuyển nhượng</AppText>
            </Pressable>
          ) : null}
          {requests.length === 0 && transfers.length === 0 ? (
            <Empty title="Chưa có giao dịch" text="Listing bạn tạo và các vị thế nhận mua sẽ hiển thị tại đây." />
          ) : null}
          {requests.map((request) => (
            <View
              key={request.id}
              style={[styles.marketCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <View style={styles.row}>
                <Clock3 color={theme.primary} size={17} />
                <AppText variant="bodyStrong" style={{ flex: 1 }}>
                  {request.side === 'SELLER' ? 'Bạn đang chuyển nhượng' : 'Bạn đang nhận mua'}
                </AppText>
                <AppText variant="label" color={request.status === 'COMPLETED' ? 'success' : 'mutedForeground'}>
                  {request.status}
                </AppText>
              </View>
              <AppText color="mutedForeground" variant="caption">
                Khoản vay {request.loanId.slice(-8)} · {amount(request.transferPrice)}
              </AppText>
              {request.side === 'SELLER' && sellerCanCancelExit(request.status) ? (
                <Pressable
                  disabled={working}
                  onPress={() => void cancel(request)}
                  style={[styles.secondaryButton, { borderColor: theme.border }]}
                >
                  <AppText variant="label">Huỷ listing</AppText>
                </Pressable>
              ) : null}
              {request.side === 'BUYER' && buyerCanRetryExit(request.status) ? (
                <Pressable
                  disabled={working}
                  onPress={() => {
                    setSelected({
                      exitRequestId: request.id,
                      loan: {
                        id: request.loanId,
                        referenceCode: null,
                        annualInterestRate: null,
                        termMonths: 0,
                        maturityDate: null,
                        performanceStatus: 'PERFORMING',
                        status: 'ACTIVE',
                      },
                      outstandingPrincipal: request.eligiblePrincipal,
                      transferPrice: request.transferPrice,
                      currency: request.currency,
                      listedAt: request.listedAt,
                      expiresAt: request.expiresAt,
                    });
                    setError('');
                  }}
                  style={[styles.secondaryButton, { borderColor: theme.primary }]}
                >
                  <AppText variant="label" style={{ color: theme.primary }}>
                    Tiếp tục / đối soát
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          ))}
          {transfers.map((transfer) => (
            <View
              key={transfer.id}
              style={[styles.marketCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <AppText variant="bodyStrong">
                {transfer.status === 'COMPLETED' ? 'Đã chuyển nhượng' : 'Giao dịch chuyển nhượng'} · {transfer.status}
              </AppText>
              <AppText color="mutedForeground" variant="caption">
                {amount(transfer.transferPrice)} ·{' '}
                {transfer.effectiveAt ? formatLocaleDate(transfer.effectiveAt, locale) : 'Chưa có hiệu lực'}
              </AppText>
            </View>
          ))}
        </ScrollView>
      )}
      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={() => setSelected(null)}
        statusBarTranslucent
        transparent
        visible={Boolean(selected)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable onPress={() => setSelected(null)} style={StyleSheet.absoluteFill} />
          <View
            style={[
              styles.modal,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <Pressable style={styles.close} onPress={() => setSelected(null)}>
              <ArrowLeft color={theme.foreground} size={21} />
            </Pressable>
            <AppText variant="title">Xác nhận nhận chuyển nhượng</AppText>
            <AppText color="mutedForeground">
              Bạn thanh toán {selected ? amount(selected.transferPrice) : ''} cho nhà đầu tư hiện tại. Tiền không chuyển
              vào khoản vay; dư nợ, kỳ hạn và nghĩa vụ người vay không đổi.
            </AppText>
            <AppText color="mutedForeground" variant="caption">
              Phí nền tảng: 0 đ. Bạn nhận gốc và toàn bộ lãi của các kỳ được phân bổ sau chuyển nhượng, gồm phần lãi chưa
              phân bổ phát sinh trước ngày chuyển nhượng. Các khoản đã phân bổ trước đó thuộc nhà đầu tư cũ.
            </AppText>
            <SecureField
              label="Transaction PIN"
              value={pin}
              onChangeText={setPin}
              secureTextEntry
              keyboardType="number-pad"
            />
            <SecureField label="Smart OTP" value={otp} onChangeText={setOtp} keyboardType="number-pad" />
            <Pressable onPress={() => setAccepted((value) => !value)} style={styles.acceptRow}>
              <View
                style={[
                  styles.checkbox,
                  accepted && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
              >
                {accepted ? <Check color="#fff" size={14} /> : null}
              </View>
              <AppText style={{ flex: 1 }} variant="caption">
                Tôi đã đọc và đồng ý với điều khoản chuyển nhượng vị thế đầu tư.
              </AppText>
            </Pressable>
            <Pressable
              disabled={
                !canAcceptBuyerExit({
                  hasSelectedListing: Boolean(selected),
                  working,
                  acceptedTerms: accepted,
                  pinLength: pin.length,
                  otpLength: otp.length,
                })
              }
              onPress={() => void acceptListing()}
              style={[
                styles.primaryButton,
                {
                  backgroundColor: theme.primary,
                  opacity: !canAcceptBuyerExit({
                    hasSelectedListing: Boolean(selected),
                    working,
                    acceptedTerms: accepted,
                    pinLength: pin.length,
                    otpLength: otp.length,
                  })
                    ? 0.55
                    : 1,
                },
              ]}
            >
              {working ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <AppText style={styles.primaryButtonText}>Thanh toán và nhận vị thế</AppText>
              )}
            </Pressable>
            <AppText color="mutedForeground" variant="caption">
              Nếu thanh toán đang được đối soát, listing được giữ cho bạn; hãy thử lại sau hoặc liên hệ hỗ trợ.
            </AppText>
            {error ? (
              <AppText style={{ color: modernBankingColors.error }} variant="caption">
                {error}
              </AppText>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================================
// 2. CREATE INVESTOR EXIT SCREEN (Redesigned - Seamless, NO CARD CONTAINER)
// ============================================================================
export function CreateInvestorExitScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
  const insets = useSafeAreaInsets();
  const currentUserId = useAuthStore((state) => state.currentUser?.id);

  const { investmentId } = useLocalSearchParams<{ investmentId: string }>();
  const [preview, setPreview] = useState<{
    eligiblePrincipal: number;
    transferPrice: number;
    loanReferenceCode: string | null;
    annualInterestRate: string | null;
    termMonths: number;
    remainingDays: number | null;
    maturityDate: string | null;
    interestReceived: number;
    status: string;
  } | null>(null);

  const [accepted, setAccepted] = useState(false);
  const [acceptedWaiver, setAcceptedWaiver] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [authModalVisible, setAuthModalVisible] = useState(false);

  const dividerColor = isDark ? '#374151' : modernBankingColors.border;
  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.12)' : modernBankingColors.border;

  useEffect(() => {
    let active = true;
    financeApi
      .investmentExitPreview(String(investmentId ?? ''))
      .then((result) => {
        if (active) setPreview(result);
      })
      .catch((caught) => {
        if (active) setError(apiErrorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [investmentId]);

  const canProceed = canOpenSellerExitAuth({
    eligibilityStatus: preview?.status ?? null,
    working,
    acceptedTerms: accepted,
    acceptedAccruedInterestWaiver: acceptedWaiver,
  });

  const handleAuthSubmit = async ({ pin: pinValue, otp: otpValue }: { pin: string; otp: string }) => {
    if (!investmentId) return;
    setWorking(true);
    setError('');
    try {
      await financeApi.createInvestmentExit(String(investmentId), {
        acceptTerms: true,
        acceptAccruedInterestWaiver: true,
        transactionPin: pinValue,
        smartOtp: otpValue,
      });
      setAuthModalVisible(false);
      router.replace({
        pathname: '/(app)/investor-exits',
        params: { investmentId: String(investmentId) },
      } as unknown as Href);
    } catch (caught) {
      const msg = apiErrorMessage(caught);
      setError(msg);
      throw new Error(msg);
    } finally {
      setWorking(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Chỉ chuyển nhượng toàn bộ dư nợ gốc hiện tại"
        title="Tạo yêu cầu thoát"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.primary} size="large" />
          <AppText color="mutedForeground" style={{ fontSize: 14, marginTop: 12 }}>
            Đang tải dữ liệu vị thế...
          </AppText>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.seamlessContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 36 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {preview ? (
            <>
              {/* SECTION 1: HERO AMOUNT (GIÁ CHUYỂN NHƯỢNG VỊ THẾ) */}
              <View style={[styles.seamlessHero, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.badgePillRow}>
                  <View
                    style={[
                      styles.badgePill,
                      {
                        backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : modernBankingColors.warningBackground,
                        borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    <WalletCards color={theme.primary} size={13} />
                    <AppText style={[styles.badgePillText, { color: theme.primary }]}>
                      CHUYỂN NHƯỢNG VỊ THẾ ĐẦU TƯ
                    </AppText>
                  </View>
                </View>

                <AppText style={[styles.heroMicroLabel, { color: theme.mutedForeground }]}>
                  GIÁ CHUYỂN NHƯỢNG VỊ THẾ
                </AppText>
                <AppText style={[styles.heroBigAmount, { color: theme.primary }]}>
                  {formatVnd(preview.transferPrice, locale)}
                </AppText>
                <AppText color="mutedForeground" style={styles.heroSubText}>
                  Khoản vay {preview.loanReferenceCode ?? '—'} · Bằng 100% dư nợ gốc hiện tại
                </AppText>
              </View>

              {/* SECTION 2: METRICS STRIP (DƯ NỢ GỐC, LÃI ĐÃ NHẬN, LÃI SUẤT) */}
              <View
                style={[
                  styles.metricsStrip,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)',
                    borderColor: dividerColor,
                  },
                ]}
              >
                <View style={styles.metricCol}>
                  <AppText color="mutedForeground" style={styles.metricColLabel}>
                    DƯ NỢ GỐC
                  </AppText>
                  <AppText style={[styles.metricColVal, { color: theme.foreground }]}>
                    {formatVnd(preview.eligiblePrincipal, locale)}
                  </AppText>
                </View>

                <View style={[styles.metricColDivider, { backgroundColor: dividerColor }]} />

                <View style={styles.metricCol}>
                  <AppText color="mutedForeground" style={styles.metricColLabel}>
                    LÃI ĐÃ NHẬN
                  </AppText>
                  <AppText style={[styles.metricColVal, { color: modernBankingColors.success }]}>
                    +{formatVnd(preview.interestReceived, locale)}
                  </AppText>
                </View>

                <View style={[styles.metricColDivider, { backgroundColor: dividerColor }]} />

                <View style={styles.metricCol}>
                  <AppText color="mutedForeground" style={styles.metricColLabel}>
                    LÃI SUẤT NĂM
                  </AppText>
                  <AppText style={[styles.metricColVal, { color: modernBankingColors.warning }]}>
                    {preview.annualInterestRate ?? '—'}%
                  </AppText>
                </View>
              </View>

              {/* SECTION 3: SPECIFICATIONS LIST */}
              <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View style={styles.sectionHeaderRow}>
                  <View
                    style={[
                      styles.iconSquare,
                      { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15` },
                    ]}
                  >
                    <ReceiptText color={theme.primary} size={15} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                      Thông tin kỳ hạn & Phí giao dịch
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                      Chi tiết thông số khoản vay chuyển nhượng
                    </AppText>
                  </View>
                </View>

                <View style={styles.specList}>
                  <SpecRow label="Kỳ hạn khoản vay" value={`${preview.termMonths} tháng`} />
                  <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                  <SpecRow label="Thời gian còn lại" value={`Còn ${preview.remainingDays ?? '—'} ngày`} />
                  <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                  <SpecRow
                    label="Ngày đáo hạn dự kiến"
                    value={preview.maturityDate ? formatLocaleDate(preview.maturityDate, locale) : 'Chưa xác định'}
                  />
                  <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                  <SpecRow freeBadge label="Phí nền tảng chuyển nhượng" value="0 ₫" />
                  <View style={[styles.dashedDivider, { borderColor: dashedBorderColor }]} />
                  <SpecRow freeBadge label="Chiết khấu chuyển nhượng" value="0 ₫" />
                </View>
              </View>

              {/* SECTION 4: TRANSFER POLICY CALLOUT */}
              <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <View
                  style={[
                    styles.policyNoticeBox,
                    {
                      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.08)' : modernBankingColors.primaryLight,
                      borderColor: isDark ? 'rgba(59, 130, 246, 0.22)' : '#BFDBFE',
                    },
                  ]}
                >
                  <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={18} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1 }}>
                    <AppText style={[styles.policyNoticeTitle, { color: isDark ? '#93C5FD' : modernBankingColors.primary }]}>
                      Quy định chuyển nhượng vị thế PERA
                    </AppText>
                    <AppText style={[styles.policyNoticeText, { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textPrimary }]}>
                      Giá chuyển nhượng bằng đúng dư nợ gốc còn lại thuộc sở hữu của bạn. Không áp dụng chiết khấu,
                      phụ phí, phí nền tảng và không làm thay đổi lịch trả nợ của người vay.
                    </AppText>
                  </View>
                </View>
              </View>

              {/* SECTION 5: COMMITMENT TERMS & CHECKBOXES */}
              <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <AppText style={[styles.sectionTitle, { color: theme.foreground, marginBottom: 12 }]}>
                  Điều khoản cam kết của bên chuyển nhượng
                </AppText>

                <Pressable onPress={() => setAccepted((v) => !v)} style={styles.termRow}>
                  <View
                    style={[
                      styles.checkboxBox,
                      accepted && { backgroundColor: theme.primary, borderColor: theme.primary },
                    ]}
                  >
                    {accepted ? <Check color={modernBankingColors.white} size={14} strokeWidth={2.8} /> : null}
                  </View>
                  <AppText style={[styles.termText, { color: theme.foreground }]}>
                    Tôi xác nhận chuyển toàn bộ quyền sở hữu gốc còn lại và quyền nhận gốc, lãi trong tương lai;
                    nghĩa vụ của người vay không thay đổi.
                  </AppText>
                </Pressable>

                <Pressable onPress={() => setAcceptedWaiver((v) => !v)} style={[styles.termRow, { marginTop: 14 }]}>
                  <View
                    style={[
                      styles.checkboxBox,
                      acceptedWaiver && { backgroundColor: theme.primary, borderColor: theme.primary },
                    ]}
                  >
                    {acceptedWaiver ? <Check color={modernBankingColors.white} size={14} strokeWidth={2.8} /> : null}
                  </View>
                  <AppText style={[styles.termText, { color: theme.foreground }]}>
                    Tôi đồng ý: Lãi chưa đến kỳ thanh toán phát sinh trước ngày chuyển nhượng không được thanh toán
                    riêng và quyền nhận kỳ lãi tiếp theo được chuyển cho bên nhận chuyển nhượng. Các khoản chi trả đã
                    phân bổ trước đó vẫn thuộc về tôi.
                  </AppText>
                </Pressable>
              </View>

              {/* SECTION 6: AUTHENTICATION NOTICE & PRIMARY CTA (NO INLINE PIN/OTP) */}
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

                {error ? (
                  <View
                    style={[
                      styles.errorBanner,
                      {
                        backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
                        borderColor: isDark ? 'rgba(239, 68, 68, 0.3)' : '#FCA5A5',
                        marginTop: 12,
                      },
                    ]}
                  >
                    <AlertCircle color={modernBankingColors.error} size={16} />
                    <AppText style={{ color: modernBankingColors.error, flex: 1, fontSize: 14, fontWeight: '600' }}>
                      {error}
                    </AppText>
                  </View>
                ) : null}

                {/* Primary Action Button */}
                <TouchableOpacity
                  disabled={!canProceed || working}
                  onPress={() => {
                    setError('');
                    setAuthModalVisible(true);
                  }}
                  style={[
                    styles.primaryActionBtn,
                    {
                      backgroundColor: theme.primary,
                      opacity: !canProceed || working ? 0.5 : 1,
                      marginTop: 20,
                    },
                  ]}
                >
                  {working ? (
                    <ActivityIndicator color={modernBankingColors.white} size="small" />
                  ) : (
                    <>
                      <Send color={modernBankingColors.white} size={17} />
                      <AppText style={styles.primaryActionBtnText}>
                        Đưa lên danh sách chuyển nhượng
                      </AppText>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </>
          ) : null}
        </ScrollView>
      )}

      {/* 2-Step Modal for PIN and Smart OTP */}
      <TransactionAuthModal
        currentUserId={currentUserId}
        description="Nhập mã PIN giao dịch để đưa khoản đầu tư lên thị trường chuyển nhượng"
        errorMessage={error}
        onClose={() => setAuthModalVisible(false)}
        onSubmit={handleAuthSubmit}
        submitButtonText="Xác nhận"
        title="Chuyển nhượng vị thế"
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
}: {
  label: string;
  value: string;
  freeBadge?: boolean;
}) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  return (
    <View style={styles.specRow}>
      <AppText color="mutedForeground" style={styles.specLabel}>
        {label}
      </AppText>
      <View style={styles.specValueGroup}>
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
        <AppText style={[styles.specValue, { color: theme.foreground }]}>{value}</AppText>
      </View>
    </View>
  );
}

function SecureField(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const theme = useTheme();
  const { label, ...inputProps } = props;
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        {...inputProps}
        placeholder={label}
        placeholderTextColor={theme.mutedForeground}
        style={[
          styles.marketInput,
          { backgroundColor: theme.input, borderColor: theme.border, color: theme.foreground },
        ]}
      />
    </View>
  );
}

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ gap: 3, flex: 1 }}>
      <AppText color="mutedForeground" variant="caption">
        {label}
      </AppText>
      <AppText variant="bodyStrong" style={color ? { color } : undefined}>
        {value}
      </AppText>
    </View>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <View style={styles.empty}>
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText color="mutedForeground" style={{ textAlign: 'center' }}>
        {text}
      </AppText>
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },

  // Segment
  segment: {
    alignSelf: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 0,
    marginHorizontal: 12,
    marginTop: 8,
    maxWidth: 496,
    padding: 4,
    width: '100%',
  },
  segmentButton: {
    alignItems: 'center',
    borderRadius: 6,
    flex: 1,
    paddingVertical: 10,
  },

  // Market Listing Card
  marketCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  icon: {
    alignItems: 'center',
    borderRadius: 10,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  metrics: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 46,
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: modernBankingColors.white,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondaryButton: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 10,
  },
  marketInput: {
    borderRadius: 8,
    borderWidth: 1,
    fontSize: 15,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  error: {
    marginHorizontal: 18,
    marginTop: 10,
  },
  empty: {
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    minHeight: 180,
    paddingHorizontal: 22,
  },
  modalBackdrop: {
    backgroundColor: '#0008',
    flex: 1,
    justifyContent: 'flex-end',
  },
  modal: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    gap: 14,
    padding: 20,
    paddingBottom: 32,
  },
  close: {
    alignSelf: 'flex-start',
    padding: 4,
  },
  acceptRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  checkbox: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: 6,
    borderWidth: 1,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },

  // ==========================================
  // CARD LAYOUT STYLES (CREATE EXIT SCREEN)
  // ==========================================
  seamlessContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingBottom: 40,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  seamlessHero: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  badgePillRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  badgePill: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  badgePillText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  heroMicroLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  heroBigAmount: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  heroSubText: {
    fontSize: 13,
    marginTop: 2,
    textAlign: 'center',
  },

  // 3-Column Metrics Strip
  metricsStrip: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  metricCol: {
    alignItems: 'center',
    flex: 1,
    gap: 3,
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
    height: 26,
    width: 1,
  },

  // Section Blocks
  sectionBlock: {
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  sectionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 8,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  sectionSubtitle: {
    fontSize: 13,
    marginTop: 0.5,
  },

  // Specifications
  specList: {
    marginTop: 2,
  },
  specRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingVertical: 4,
  },
  specLabel: {
    fontSize: 14,
  },
  specValueGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  specValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  freePill: {
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  freePillText: {
    color: modernBankingColors.success,
    fontSize: 13,
    fontWeight: '700',
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 3,
  },

  // Policy Notice Box
  policyNoticeBox: {
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  policyNoticeTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  policyNoticeText: {
    fontSize: 13,
    lineHeight: 19,
  },

  // Terms & Commitments
  termRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
  },
  checkboxBox: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: 6,
    borderWidth: 1.5,
    height: 22,
    justifyContent: 'center',
    marginTop: 1,
    width: 22,
  },
  termText: {
    flex: 1,
    fontSize: 14,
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
  inputLabel: {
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
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 8,
  },
  errorBanner: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 10,
  },
  primaryActionBtn: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  primaryActionBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  authNoticeBox: {
    borderRadius: 12,
    borderWidth: 1,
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
});
