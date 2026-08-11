import {
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Info,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  XCircle,
  ChevronDown,
  X
} from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, useMemo } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View, Modal, Pressable, TextInput } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { typography, spacing } from '@/theme/tokens';

const ELIGIBILITY_REASON_MAP: Record<string, string> = {
  TRANSACTION_PIN_NOT_CONFIGURED: 'Chưa thiết lập mã PIN giao dịch (Smart OTP)',
  RISK_DATA_UNAVAILABLE: 'Dữ liệu đánh giá rủi ro tín dụng chưa khả dụng',
  CREDIT_SCORE_UNAVAILABLE: 'Chưa có điểm đánh giá tín dụng AI',
  CREDIT_SCORE_TOO_LOW: 'Điểm tín dụng AI chưa đạt mức yêu cầu tối thiểu',
  EKYC_NOT_VERIFIED: 'Chưa hoàn tất xác minh danh tính eKYC',
  EKYC_REQUIRED: 'Yêu cầu thực hiện xác minh danh tính eKYC chính chủ',
  EKYC_NOT_APPROVED: 'Hồ sơ eKYC chưa được phê duyệt',
  ACCOUNT_NOT_ACTIVE: 'Tài khoản cá nhân chưa được kích hoạt',
  OVERDUE_LOAN_EXISTS: 'Đang có khoản vay quá hạn chưa hoàn tất',
  ACTIVE_LOAN_EXISTS: 'Đang có khoản vay hiện hữu chưa thanh toán hết',
  BORROWER_PROFILE_INCOMPLETE: 'Thông tin hồ sơ người vay chưa cập nhật đầy đủ',
};

function FormSelect({ label, value, options, onSelect, placeholder, helperText }: { label: string, value: string, options: {value: string, label: string}[], onSelect: (v: string) => void, placeholder: string, helperText?: string }) {
  const [visible, setVisible] = useState(false);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const selectedLabel = options.find(o => o.value === value)?.label;

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText style={{ fontSize: 11.5, fontWeight: '600', marginBottom: 2 }}>{label}</AppText>
      <TouchableOpacity 
        onPress={() => setVisible(true)}
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1,
          borderRadius: 8, minHeight: 42, paddingHorizontal: 12
        }}
      >
        <AppText style={{ fontSize: 13, color: selectedLabel ? theme.inputForeground : theme.placeholder, fontWeight: '600' }}>
          {selectedLabel || placeholder}
        </AppText>
        <ChevronDown size={18} color={theme.mutedForeground} />
      </TouchableOpacity>
      {helperText ? <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 0 }}>{helperText}</AppText> : null}
      
      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }} onPress={() => setVisible(false)}>
          <View style={{ backgroundColor: theme.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '70%' }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <AppText variant="bodyStrong" style={{ fontSize: 16 }}>{label}</AppText>
              <TouchableOpacity onPress={() => setVisible(false)}><X size={22} color={theme.foreground} /></TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: (insets?.bottom || 24) + 16 }}>
              {options.map(opt => (
                <TouchableOpacity
                  key={opt.value}
                  style={{ paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }}
                  onPress={() => { onSelect(opt.value); setVisible(false); }}
                >
                  <AppText style={{ color: value === opt.value ? theme.primary : theme.foreground, fontWeight: value === opt.value ? '700' : '500', fontSize: 16 }}>
                    {opt.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/* legacy date control removed: {
  const options = useMemo(() => {
    return Array.from({ length: 30 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      const iso = d.toISOString().split('T')[0];
      const display = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}`;
      return { value: iso, label: display };
    });
  }, []);
  
  return <FormSelect label={label} value={value} options={options} onSelect={onChange} placeholder="Chọn ngày" />;
}

} */

function FormInput({ label, value, onChangeText, placeholder, suffix, ...props }: any) {
  const theme = useTheme();
  const [isFocused, setFocused] = useState(false);
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText style={{ fontSize: 11.5, fontWeight: '600', marginBottom: 2 }}>{label}</AppText>
      <View
        style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          backgroundColor: theme.input, borderColor: isFocused ? theme.focusRing : theme.border, borderWidth: 1,
          borderRadius: 8, minHeight: 42, paddingHorizontal: 12
        }}
      >
        <TextInput
          {...props}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={theme.placeholder}
          selectionColor={theme.focusRing}
          style={{ flex: 1, fontSize: 13, fontWeight: '600', minHeight: 40, paddingVertical: 0, color: theme.inputForeground }}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
        />
        {suffix ? <AppText style={{ fontSize: 13, color: theme.mutedForeground, fontWeight: '600', marginLeft: 8 }}>{suffix}</AppText> : null}
      </View>
      {props.helperText ? <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 0 }}>{props.helperText}</AppText> : null}
    </View>
  );
}

function formatEligibilityReason(reason: string): string {
  if (ELIGIBILITY_REASON_MAP[reason]) {
    return ELIGIBILITY_REASON_MAP[reason];
  }
  return reason
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function LoanApplyScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  const eligibilityResource = useFinanceResource(
    useCallback(() => financeApi.checkEligibility(), []),
  );
  const productResource = useFinanceResource(
    useCallback(() => financeApi.loanProducts(), []),
  );

  useFocusEffect(
    useCallback(() => {
      // Reload resource silently (or with loading state) to get fresh status
      eligibilityResource.reload();
      productResource.reload();
    }, [eligibilityResource.reload, productResource.reload])
  );

  const [selectedProductId, setSelectedProductId] = useState<number>();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [requestedInterestRate, setRequestedInterestRate] = useState('');
  const [receivingAccountId, setReceivingAccountId] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = productResource.data?.find((p) => p.id === selectedProductId);

  const amountOptions = useMemo(() => {
    if (!selectedProduct) return [];
    const min = selectedProduct.effectiveMinPrincipal;
    const max = selectedProduct.effectiveMaxPrincipal;
    const def = Math.min(
      Math.max(selectedProduct.principal.default, min),
      max,
    );
    const span = max - min;
    const base = 10 ** Math.floor(Math.log10(Math.max(span / 10, 1)));
    const step = Math.max(1, Math.ceil(span / (10 * base)) * base);
    const opts = [];
    for (let val = min; val <= max; val += step) {
      opts.push({ value: String(val), label: formatVnd(val) });
    }
    if (opts.length > 0 && Number(opts[opts.length - 1].value) !== max) {
      opts.push({ value: String(max), label: formatVnd(max) });
    }
    if (def && !opts.find(o => o.value === String(def))) {
      opts.push({ value: String(def), label: formatVnd(def) });
    }
    return opts.sort((a, b) => Number(a.value) - Number(b.value));
  }, [selectedProduct]);

  const termOptions = useMemo(() => {
    if (!selectedProduct) return [];
    const min = selectedProduct.term.min || 1;
    const max = selectedProduct.term.max || 12;
    const def = selectedProduct.term.default;
    const step = 1;
    const opts = [];
    const termFreq = (selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month') ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months');
    
    for (let val = min; val <= max; val += step) {
      opts.push({ value: String(val), label: `${val} ${t(`finance.loanApply.frequency.${termFreq}` as any)}` });
    }
    if (def && !opts.find(o => o.value === String(def))) {
      opts.push({ value: String(def), label: `${def} ${t(`finance.loanApply.frequency.${termFreq}` as any)}` });
    }
    return opts.sort((a, b) => Number(a.value) - Number(b.value));
  }, [selectedProduct, t]);

  const interestOptions = useMemo(() => {
    if (!selectedProduct) return [];
    const min = selectedProduct.interest.min || 0;
    const max = selectedProduct.interest.max || 0;
    const def = selectedProduct.interest.default;
    const step = 0.1;
    const opts = [];
    const freq = (selectedProduct.interestFrequencyType === 'Months' || selectedProduct.interestFrequencyType === 'MONTHS' || selectedProduct.interestFrequencyType === 'Per month') ? 'month' : (selectedProduct.interestFrequencyType?.toLowerCase() || 'month');
    
    for (let val = min; val <= max; val = Math.round((val + step) * 100) / 100) {
      opts.push({ value: String(val), label: `${val}% / ${t(`finance.loanApply.frequency.${freq}` as any)}` });
    }
    if (def && !opts.find(o => o.value === String(def))) {
      opts.push({ value: String(def), label: `${def}% / ${t(`finance.loanApply.frequency.${freq}` as any)}` });
    }
    return opts.sort((a, b) => Number(a.value) - Number(b.value));
  }, [selectedProduct, t]);

  // Loading State
  if (eligibilityResource.loading || productResource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kiểm tra điều kiện và tạo hồ sơ vay"
          title="Đăng ký vay vốn"
        />
        <LoadingState />
      </View>
    );
  }

  // Eligibility Error State
  if (eligibilityResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kiểm tra điều kiện vay vốn"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(eligibilityResource.error)}
          onRetry={eligibilityResource.reload}
        />
      </View>
    );
  }

  // NOT ELIGIBLE STATE (Redesigned Loan Eligibility Screen)
  if (eligibilityResource.data && !eligibilityResource.data.eligible) {
    const reasons = eligibilityResource.data.reasons || ['Chưa đáp ứng đủ tiêu chí vay vốn'];

    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kết quả kiểm tra điều kiện vay vốn P2P"
          title="Điều kiện vay vốn"
        />

        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: (insets?.bottom || 0) + 40,
            gap: 12,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            {/* Top Warning Banner */}
            <View
              style={{
                alignItems: 'center',
                backgroundColor: `${theme.destructive}15`,
                borderColor: `${theme.destructive}40`,
                borderRadius: 16,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                padding: 14,
                width: '100%',
              }}
            >
              <ShieldAlert color={theme.destructive} size={28} />
              <View style={{ flex: 1 }}>
                <AppText style={{ color: theme.destructive, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Chưa đủ điều kiện đăng ký vay
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12, marginTop: 2 }} variant="caption">
                  Tài khoản của bạn tạm thời chưa đáp ứng đủ điều kiện theo quy định P2P.
                </AppText>
              </View>
            </View>

            {/* Card 1: Tiêu chí chưa đạt */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 6,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <View style={{ backgroundColor: '#FEE2E2', borderRadius: 10, padding: 6 }}>
                  <XCircle color={theme.destructive} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Chi tiết tiêu chí chưa đạt
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Vui lòng bổ sung để tiếp tục tạo khoản vay
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              {reasons.map((reason, index) => {
                const isPinMissing = reason === 'TRANSACTION_PIN_NOT_CONFIGURED';
                const isEkycMissing =
                  reason === 'EKYC_NOT_VERIFIED' ||
                  reason === 'EKYC_REQUIRED' ||
                  reason === 'EKYC_NOT_APPROVED';

                return (
                  <View key={index}>
                    <View style={{ paddingVertical: 10 }}>
                      <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 10 }}>
                        <XCircle color={theme.destructive} size={18} style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <AppText style={{ fontSize: 13, fontWeight: '600', color: theme.foreground }} variant="body">
                            {formatEligibilityReason(reason)}
                          </AppText>

                          {isPinMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/settings/transaction-pin')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: '#EFF6FF',
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: '#2563EB', fontSize: 12, fontWeight: '700' }} variant="caption">
                                Thiết lập ngay
                              </AppText>
                              <ChevronRight color="#2563EB" size={14} />
                            </TouchableOpacity>
                          ) : null}

                          {isEkycMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/(app)/(tabs)/ekyc')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: '#EFF6FF',
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: '#2563EB', fontSize: 12, fontWeight: '700' }} variant="caption">
                                Xác minh ngay
                              </AppText>
                              <ChevronRight color="#2563EB" size={14} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>
                    {index < reasons.length - 1 ? (
                      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />
                    ) : null}
                  </View>
                );
              })}
            </View>

            {/* Card 2: Hướng dẫn khắc phục */}
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 14,
                width: '100%',
                gap: 10,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 6 }}>
                  <Info color="#2563EB" size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
                    Các bước cần thực hiện
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Hướng dẫn để nhanh chóng đủ điều kiện vay
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              <View style={{ gap: 10, marginTop: 4 }}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <ShieldCheck color="#2563EB" size={18} />
                  <AppText style={{ fontSize: 12.5, flex: 1 }} variant="body">
                    Hoàn tất xác minh danh tính eKYC (CCCD & khuôn mặt).
                  </AppText>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <CheckCircle2 color="#10B981" size={18} />
                  <AppText style={{ fontSize: 12.5, flex: 1 }} variant="body">
                    Đảm bảo không có khoản nợ quá hạn trên nền tảng.
                  </AppText>
                </View>
              </View>
            </View>


          </View>
        </ScrollView>
      </View>
    );
  }

  if (productResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Tải danh sách gói vay"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(productResource.error)}
          onRetry={productResource.reload}
        />
      </View>
    );
  }

  if (!productResource.data || productResource.data.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle' as any)}
          title={t('finance.loanApply.headerTitle' as any)}
        />
        <EmptyState
          message={t('finance.loanApply.noProductsMessage' as any)}
          title={t('finance.loanApply.noProductsTitle' as any)}
        />
      </View>
    );
  }



  async function submit() {
    if (!selectedProduct) return;
    const numericAmount = Number(amount);
    const numericTerm = Number(termMonths);
    const numericInterest = Number(requestedInterestRate);
    if (!Number.isFinite(numericAmount) || !Number.isInteger(numericTerm) || !Number.isFinite(numericInterest) || purpose.trim().length < 5) {
      setError('Vui lòng kiểm tra lại thông tin, mục đích vay tối thiểu 5 ký tự.');
      return;
    }

    setSubmitting(true);
    setError(undefined);
    try {
      const draft = await financeApi.createLoanDraft({
        amount: numericAmount,
        loanProductId: selectedProduct.id,
        purpose: purpose.trim(),
        termMonths: numericTerm,
        requestedInterestRate: numericInterest,
      });
      router.push(`/loans/preview?draftId=${draft.id}`);
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  // PRODUCT SELECTION STATE
  if (!selectedProduct) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle' as any)}
          title={t('finance.loanApply.chooseProductHeader' as any)}
        />

        <ScrollView
          contentContainerStyle={{
            alignItems: 'center',
            paddingBottom: (insets?.bottom || 0) + 40,
            paddingHorizontal: 12,
            paddingTop: 10,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            {productResource.data.map((p) => {
              const nameKey = `finance.loanProducts.${p.shortName}.name` as any;
              const descKey = `finance.loanProducts.${p.shortName}.description` as any;
              const localizedName = t(nameKey) === nameKey ? p.name : t(nameKey);
              const localizedDesc = t(descKey) === descKey ? (p.description || p.shortName) : t(descKey);
              
              const freq = (p.interestFrequencyType === 'Months' || p.interestFrequencyType === 'MONTHS' || p.interestFrequencyType === 'Per month') ? 'month' : (p.interestFrequencyType?.toLowerCase() || 'month');
              const termFreq = (p.termFrequencyType === 'Months' || p.termFrequencyType === 'MONTHS' || p.termFrequencyType === 'Per month') ? 'months' : (p.termFrequencyType?.toLowerCase() || 'months');

              return (
              <View
                key={p.id}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderRadius: 16,
                  borderWidth: 1,
                  padding: 14,
                  gap: 12,
                  width: '100%',
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                  <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 8 }}>
                    <CircleDollarSign color="#2563EB" size={22} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                      {localizedName}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                      {localizedDesc}
                    </AppText>
                  </View>
                </View>

                <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

                <View style={{ flexDirection: 'column', gap: 12 }}>
                  <View>
                    <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                      {t('finance.loanApply.limit' as any)}
                    </AppText>
                    <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                      {p.eligibleForProduct
                        ? `${formatVnd(p.effectiveMinPrincipal)} - ${formatVnd(p.effectiveMaxPrincipal)}`
                        : `${formatVnd(p.principal.min ?? p.effectiveMinPrincipal)} - ${formatVnd(p.principal.max ?? p.effectiveMaxPrincipal)}`}
                    </AppText>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <View style={{ flexBasis: '45%' }}>
                      <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                        {t('finance.loanApply.interestRate' as any)}
                      </AppText>
                      <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                        {p.interest.min}% - {p.interest.max}% / {t(`finance.loanApply.frequency.${freq}` as any)}
                      </AppText>
                    </View>
                    <View style={{ flexBasis: '45%' }}>
                      <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                        {t('finance.loanApply.term' as any)}
                      </AppText>
                      <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                        {p.term.min} - {p.term.max} {t(`finance.loanApply.frequency.${termFreq}` as any)}
                      </AppText>
                    </View>
                  </View>
                </View>

                <AppButton
                  disabled={!p.eligibleForProduct}
                  onPress={() => {
                    if (!p.eligibleForProduct) return;
                    setSelectedProductId(p.id);
                    setAmount(String(p.effectiveMinPrincipal));
                    setTermMonths(String(p.term.default || p.term.min || ''));
                    setRequestedInterestRate(String(p.interest.default || p.interest.min || ''));
                  }}
                  style={{ width: '100%' }}
                  textStyle={{ fontSize: 13, fontWeight: '600' }}
                >
                  {p.eligibleForProduct
                    ? t('finance.loanApply.chooseThisProduct' as any)
                    : t('finance.loanApply.unavailableProduct' as any)}
                </AppButton>
              </View>
            )})}
          </View>
        </ScrollView>
      </View>
    );
  }

  // FORM INPUT STATE
  const selNameKey = `finance.loanProducts.${selectedProduct.shortName}.name` as any;
  const selLocalizedName = t(selNameKey) === selNameKey ? selectedProduct.name : t(selNameKey);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => setSelectedProductId(undefined)}
        subtitle={`${t('finance.loanApply.productSubtitlePrefix' as any)} ${selLocalizedName}`}
        title={t('finance.loanApply.headerTitle' as any)}
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: (insets?.bottom || 0) + 40,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 12,
              gap: 10,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 6 }}>
                <Landmark color="#2563EB" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                  Điền thông tin yêu cầu vay
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
                  Vui lòng điền chính xác thông tin khoản vay
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

            <FormInput
              label={t('finance.loanApply.form.purpose' as any)}
              onChangeText={setPurpose}
              placeholder={t('finance.loanApply.form.purposePlaceholder' as any)}
              value={purpose}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.limitHelper' as any)}: ${formatVnd(selectedProduct.effectiveMinPrincipal)} \u2013 ${formatVnd(selectedProduct.effectiveMaxPrincipal)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.amount' as any)}
              onChangeText={(t: string) => setAmount(t.replace(/[^0-9]/g, ''))}
              placeholder="Nhập số tiền cần vay"
              value={amount ? amount.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ''}
              suffix="đ"
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.termHelper' as any)}: ${selectedProduct.term.min} \u2013 ${selectedProduct.term.max} ${t(`finance.loanApply.frequency.${selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month' ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months')}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.term' as any)}
              onChangeText={(t: string) => setTermMonths(t.replace(/[^0-9]/g, ''))}
              placeholder="Nhập kỳ hạn"
              value={termMonths}
              suffix={t(`finance.loanApply.frequency.${selectedProduct.termFrequencyType === 'Months' || selectedProduct.termFrequencyType === 'MONTHS' || selectedProduct.termFrequencyType === 'Per month' ? 'months' : (selectedProduct.termFrequencyType?.toLowerCase() || 'months')}` as any)}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.interestHelper' as any)}: ${selectedProduct.interest.min}% \u2013 ${selectedProduct.interest.max}% / ${t(`finance.loanApply.frequency.${selectedProduct.interestFrequencyType === 'Months' || selectedProduct.interestFrequencyType === 'MONTHS' || selectedProduct.interestFrequencyType === 'Per month' ? 'month' : (selectedProduct.interestFrequencyType?.toLowerCase() || 'month')}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.interest' as any)}
              onChangeText={(t: string) => setRequestedInterestRate(t.replace(/[^0-9.]/g, ''))}
              placeholder="Nhập lãi suất"
              value={requestedInterestRate}
              suffix={`% / ${t(`finance.loanApply.frequency.${selectedProduct.interestFrequencyType === 'Months' || selectedProduct.interestFrequencyType === 'MONTHS' || selectedProduct.interestFrequencyType === 'Per month' ? 'month' : (selectedProduct.interestFrequencyType?.toLowerCase() || 'month')}` as any)}`}
            />
            {error ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {error}
              </AppText>
            ) : null}

            <AppButton disabled={submitting} loading={submitting} onPress={() => void submit()} style={{ marginTop: 8 }}>
              {t('finance.loanApply.form.submit' as any)}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
