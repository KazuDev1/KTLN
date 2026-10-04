import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Check, Clock3, ShieldCheck, WalletCards } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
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
import { buyerCanRetryExit, canAcceptBuyerExit, canSubmitSellerExit, sellerCanCancelExit } from './investor-exit-actions';

type ExitRequestWithSide = ApiInvestorExitRequest & { side?: 'SELLER' | 'BUYER' };

export function InvestorExitMarketScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { isDark } = useAppTheme();
  const { locale } = useI18n();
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

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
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

  useEffect(() => { void reload(); }, [reload]);

  const amount = useMemo(() => (value: number) => formatVnd(value, locale), [locale]);

  const acceptListing = async () => {
    const listing = selected;
    if (!listing || !canAcceptBuyerExit({ hasSelectedListing: true, working, acceptedTerms: accepted, pinLength: pin.length, otpLength: otp.length })) return;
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
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: `${theme.primary}18` }]}><WalletCards color={theme.primary} size={18} /></View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyStrong">Khoản vay {item.loan.referenceCode ?? item.loan.id.slice(-8)}</AppText>
          <AppText color="mutedForeground" variant="caption">Đang hoạt động · Trả nợ đúng hạn</AppText>
        </View>
        <ShieldCheck color="#10B981" size={18} />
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
      <Pressable style={[styles.primaryButton, { backgroundColor: theme.primary }]} onPress={() => { setSelected(item); setError(''); }}>
        <AppText style={styles.primaryButtonText}>Nhận chuyển nhượng</AppText>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader onBack={() => router.back()} subtitle="Chuyển nhượng vị thế đầu tư" title="Thoát khoản đầu tư" />
      <View style={[styles.segment, { backgroundColor: theme.input, borderColor: theme.border }]}>
        {(['MARKET', 'HISTORY'] as const).map((item) => (
          <Pressable key={item} onPress={() => setPane(item)} style={[styles.segmentButton, pane === item && { backgroundColor: theme.surface }]}>
            <AppText variant="label" color={pane === item ? 'primary' : 'mutedForeground'}>{item === 'MARKET' ? 'Danh sách mua' : 'Giao dịch của tôi'}</AppText>
          </Pressable>
        ))}
      </View>
      {error ? <AppText style={[styles.error, { color: '#DC2626' }]}>{error}</AppText> : null}
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={theme.primary} /></View>
      ) : pane === 'MARKET' ? (
        <FlatList
          contentContainerStyle={styles.list}
          data={listings}
          keyExtractor={(item) => item.exitRequestId}
          renderItem={renderListing}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={theme.primary} />}
          ListEmptyComponent={<Empty title="Chưa có vị thế đang chào bán" text="Các khoản đầu tư đủ điều kiện sẽ xuất hiện tại đây." />}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={theme.primary} />}>
          {params.investmentId ? (
            <Pressable style={[styles.primaryButton, { backgroundColor: theme.primary }]} onPress={() => router.push({ pathname: '/(app)/investor-exits/new' as any, params: { investmentId: params.investmentId } })}>
              <AppText style={styles.primaryButtonText}>Tạo listing chuyển nhượng</AppText>
            </Pressable>
          ) : null}
          {requests.length === 0 && transfers.length === 0 ? <Empty title="Chưa có giao dịch" text="Listing bạn tạo và các vị thế nhận mua sẽ hiển thị tại đây." /> : null}
          {requests.map((request) => (
            <View key={request.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.row}>
                <Clock3 color={theme.primary} size={17} />
                <AppText variant="bodyStrong" style={{ flex: 1 }}>{request.side === 'SELLER' ? 'Bạn đang chuyển nhượng' : 'Bạn đang nhận mua'}</AppText>
                <AppText variant="label" color={request.status === 'COMPLETED' ? 'success' : 'mutedForeground'}>{request.status}</AppText>
              </View>
              <AppText color="mutedForeground" variant="caption">Khoản vay {request.loanId.slice(-8)} · {amount(request.transferPrice)}</AppText>
              {request.side === 'SELLER' && sellerCanCancelExit(request.status) ? (
                <Pressable disabled={working} onPress={() => void cancel(request)} style={[styles.secondaryButton, { borderColor: theme.border }]}>
                  <AppText variant="label">Huỷ listing</AppText>
                </Pressable>
              ) : null}
              {request.side === 'BUYER' && buyerCanRetryExit(request.status) ? (
                <Pressable disabled={working} onPress={() => {
                  setSelected({
                    exitRequestId: request.id,
                    loan: { id: request.loanId, referenceCode: null, annualInterestRate: null, termMonths: 0, maturityDate: null, performanceStatus: 'PERFORMING', status: 'ACTIVE' },
                    outstandingPrincipal: request.eligiblePrincipal,
                    transferPrice: request.transferPrice,
                    currency: request.currency,
                    listedAt: request.listedAt,
                    expiresAt: request.expiresAt,
                  });
                  setError('');
                }} style={[styles.secondaryButton, { borderColor: theme.primary }]}>
                  <AppText variant="label" style={{ color: theme.primary }}>Tiếp tục / đối soát</AppText>
                </Pressable>
              ) : null}
            </View>
          ))}
          {transfers.map((transfer) => (
            <View key={transfer.id} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <AppText variant="bodyStrong">{transfer.status === 'COMPLETED' ? 'Đã chuyển nhượng' : 'Giao dịch chuyển nhượng'} · {transfer.status}</AppText>
              <AppText color="mutedForeground" variant="caption">{amount(transfer.transferPrice)} · {transfer.effectiveAt ? formatLocaleDate(transfer.effectiveAt, locale) : 'Chưa có hiệu lực'}</AppText>
            </View>
          ))}
        </ScrollView>
      )}
      <Modal visible={Boolean(selected)} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modal, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
            <Pressable style={styles.close} onPress={() => setSelected(null)}><ArrowLeft color={theme.foreground} size={21} /></Pressable>
            <AppText variant="title">Xác nhận nhận chuyển nhượng</AppText>
            <AppText color="mutedForeground">Bạn thanh toán {selected ? amount(selected.transferPrice) : ''} cho nhà đầu tư hiện tại. Tiền không chuyển vào khoản vay; dư nợ, kỳ hạn và nghĩa vụ người vay không đổi.</AppText>
            <AppText color="mutedForeground" variant="caption">Phí nền tảng: 0 đ. Bạn nhận gốc và toàn bộ lãi của các kỳ được phân bổ sau chuyển nhượng, gồm phần lãi chưa phân bổ phát sinh trước ngày chuyển nhượng. Các khoản đã phân bổ trước đó thuộc nhà đầu tư cũ.</AppText>
            <SecureField label="Transaction PIN" value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" />
            <SecureField label="Smart OTP" value={otp} onChangeText={setOtp} keyboardType="number-pad" />
            <Pressable onPress={() => setAccepted((value) => !value)} style={styles.acceptRow}>
              <View style={[styles.checkbox, accepted && { backgroundColor: theme.primary, borderColor: theme.primary }]}>{accepted ? <Check color="#fff" size={14} /> : null}</View>
              <AppText style={{ flex: 1 }} variant="caption">Tôi đã đọc và đồng ý với điều khoản chuyển nhượng vị thế đầu tư.</AppText>
            </Pressable>
            <Pressable disabled={!canAcceptBuyerExit({ hasSelectedListing: Boolean(selected), working, acceptedTerms: accepted, pinLength: pin.length, otpLength: otp.length })} onPress={() => void acceptListing()} style={[styles.primaryButton, { backgroundColor: theme.primary, opacity: !canAcceptBuyerExit({ hasSelectedListing: Boolean(selected), working, acceptedTerms: accepted, pinLength: pin.length, otpLength: otp.length }) ? 0.55 : 1 }]}>
              {working ? <ActivityIndicator color="#fff" /> : <AppText style={styles.primaryButtonText}>Thanh toán và nhận vị thế</AppText>}
            </Pressable>
            <AppText color="mutedForeground" variant="caption">Nếu thanh toán đang được đối soát, listing được giữ cho bạn; hãy thử lại sau hoặc liên hệ hỗ trợ.</AppText>
            {error ? <AppText style={{ color: '#DC2626' }} variant="caption">{error}</AppText> : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function CreateInvestorExitScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { locale } = useI18n();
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
  const [pin, setPin] = useState('');
  const [otp, setOtp] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [acceptedWaiver, setAcceptedWaiver] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    financeApi.investmentExitPreview(String(investmentId ?? '')).then((result) => {
      if (active) setPreview(result);
    }).catch((caught) => {
      if (active) setError(apiErrorMessage(caught));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [investmentId]);

  const submit = async () => {
    if (!investmentId || !canSubmitSellerExit({ eligibilityStatus: preview?.status ?? null, working, acceptedTerms: accepted, acceptedAccruedInterestWaiver: acceptedWaiver, pinLength: pin.length, otpLength: otp.length })) return;
    setWorking(true);
    setError('');
    try {
      await financeApi.createInvestmentExit(String(investmentId), { acceptTerms: true, acceptAccruedInterestWaiver: true, transactionPin: pin, smartOtp: otp });
      router.replace({ pathname: '/(app)/investor-exits', params: { investmentId: String(investmentId) } } as unknown as Href);
    } catch (caught) {
      setError(apiErrorMessage(caught));
      setOtp('');
    } finally {
      setWorking(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <GradientHeader onBack={() => router.back()} subtitle="Chỉ chuyển nhượng toàn bộ dư nợ gốc hiện tại" title="Tạo yêu cầu thoát" />
      {loading ? <View style={styles.center}><ActivityIndicator color={theme.primary} /></View> : (
        <ScrollView contentContainerStyle={styles.form}>
          {preview ? <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="bodyStrong">Khoản vay {preview.loanReferenceCode ?? '—'}</AppText>
            <Metric label="Dư nợ gốc còn sở hữu" value={formatVnd(preview.eligiblePrincipal, locale)} />
            <Metric label="Giá chuyển nhượng" value={formatVnd(preview.transferPrice, locale)} color={theme.primary} />
            <Metric label="Lãi đã nhận trước chuyển nhượng" value={formatVnd(preview.interestReceived, locale)} />
            <AppText color="mutedForeground" variant="caption">
              Lãi suất {preview.annualInterestRate ?? '—'}% · Kỳ hạn {preview.termMonths} tháng · Còn {preview.remainingDays ?? '—'} ngày
            </AppText>
            <AppText color="mutedForeground" variant="caption">
              Đáo hạn: {preview.maturityDate ? formatLocaleDate(preview.maturityDate, locale) : 'Chưa xác định'}
            </AppText>
            <AppText color="mutedForeground" variant="caption">Giá bằng đúng dư nợ gốc còn thuộc về bạn. Không có chiết khấu, phụ phí, phí nền tảng hoặc thay đổi lịch trả nợ của người vay.</AppText>
          </View> : null}
          <Pressable onPress={() => setAccepted((value) => !value)} style={styles.acceptRow}>
            <View style={[styles.checkbox, accepted && { backgroundColor: theme.primary, borderColor: theme.primary }]}>{accepted ? <Check color="#fff" size={14} /> : null}</View>
            <AppText style={{ flex: 1 }} variant="caption">Tôi xác nhận chuyển toàn bộ quyền sở hữu gốc còn lại và quyền nhận gốc, lãi trong tương lai; nghĩa vụ của người vay không thay đổi.</AppText>
          </Pressable>
          <Pressable onPress={() => setAcceptedWaiver((value) => !value)} style={styles.acceptRow}>
            <View style={[styles.checkbox, acceptedWaiver && { backgroundColor: theme.primary, borderColor: theme.primary }]}>{acceptedWaiver ? <Check color="#fff" size={14} /> : null}</View>
            <AppText style={{ flex: 1 }} variant="caption">Tôi đồng ý: Lãi chưa đến kỳ thanh toán phát sinh trước ngày chuyển nhượng không được thanh toán riêng và quyền nhận kỳ lãi tiếp theo được chuyển cho bên nhận chuyển nhượng. Các khoản chi trả đã phân bổ trước đó vẫn thuộc về tôi.</AppText>
          </Pressable>
          <SecureField label="Transaction PIN" value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" />
          <SecureField label="Smart OTP" value={otp} onChangeText={setOtp} keyboardType="number-pad" />
          {error ? <AppText style={{ color: '#DC2626' }}>{error}</AppText> : null}
          <Pressable disabled={!canSubmitSellerExit({ eligibilityStatus: preview?.status ?? null, working, acceptedTerms: accepted, acceptedAccruedInterestWaiver: acceptedWaiver, pinLength: pin.length, otpLength: otp.length })} onPress={() => void submit()} style={[styles.primaryButton, { backgroundColor: theme.primary, opacity: !canSubmitSellerExit({ eligibilityStatus: preview?.status ?? null, working, acceptedTerms: accepted, acceptedAccruedInterestWaiver: acceptedWaiver, pinLength: pin.length, otpLength: otp.length }) ? 0.55 : 1 }]}>
            {working ? <ActivityIndicator color="#fff" /> : <AppText style={styles.primaryButtonText}>Đưa lên danh sách chuyển nhượng</AppText>}
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

function SecureField(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const theme = useTheme();
  const { label, ...inputProps } = props;
  return <View style={{ gap: 6 }}>
    <AppText variant="label">{label}</AppText>
    <TextInput {...inputProps} placeholder={label} placeholderTextColor={theme.mutedForeground} style={[styles.input, { backgroundColor: theme.input, borderColor: theme.border, color: theme.foreground }]} />
  </View>;
}

function Metric({ label, value, color }: { label: string; value: string; color?: string }) {
  return <View style={{ gap: 3, flex: 1 }}>
    <AppText color="mutedForeground" variant="caption">{label}</AppText>
    <AppText variant="bodyStrong" style={color ? { color } : undefined}>{value}</AppText>
  </View>;
}

function Empty({ title, text }: { title: string; text: string }) {
  return <View style={styles.empty}><AppText variant="bodyStrong">{title}</AppText><AppText color="mutedForeground" style={{ textAlign: 'center' }}>{text}</AppText></View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: 18, gap: 12, paddingBottom: 36 },
  form: { padding: 20, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segment: { margin: 16, marginBottom: 0, flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4 },
  segmentButton: { flex: 1, alignItems: 'center', borderRadius: 9, paddingVertical: 10 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  metrics: { flexDirection: 'row', gap: 10 },
  primaryButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, marginTop: 4 },
  primaryButtonText: { color: '#fff', fontWeight: '800', textAlign: 'center' },
  secondaryButton: { borderWidth: 1, borderRadius: 10, alignItems: 'center', paddingVertical: 10 },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 46, paddingHorizontal: 12, fontSize: 15 },
  error: { marginHorizontal: 18, marginTop: 10 },
  empty: { minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 22 },
  modalBackdrop: { flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' },
  modal: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, padding: 20, paddingBottom: 32, gap: 14 },
  close: { alignSelf: 'flex-start', padding: 4 },
  acceptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: '#94A3B8', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
});
