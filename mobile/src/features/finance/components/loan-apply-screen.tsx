import {
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Info,
  Landmark,
  Sparkles,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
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
  type LocalLoanSupportingDocument,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { typography } from '@/theme/tokens';
import {
  FormInput,
  RangeSlider,
  LoanSupportingDocumentGrid,
} from '@/components/finance/forms';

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

const MAX_SUPPORTING_DOCUMENTS = 5;
const MAX_SUPPORTING_DOCUMENT_SIZE = 10 * 1024 * 1024;
const SUPPORTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function inferDocumentMime(name: string, mimeType?: string | null) {
  if (mimeType && SUPPORTED_DOCUMENT_TYPES.includes(mimeType)) return mimeType;
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  return null;
}

function getAmountSliderStep(min: number, max: number) {
  const range = Math.max(0, max - min);
  if (range >= 5_000_000) return 10_000;
  if (range >= 500_000) return 5_000;
  if (range >= 100_000) return 1_000;
  return Math.max(1, Math.round(range / 100));
}

function getInterestSliderStep(min: number, max: number) {
  return max > min ? 0.01 : 0.1;
}

function getFrequencyKey(
  value: string | undefined,
  plural: boolean,
): 'month' | 'months' | 'year' | 'years' | 'week' | 'weeks' | 'day' | 'days' {
  const normalized = (value ?? '')
    .trim()
    .toLowerCase()
    .replaceAll(' ', '')
    .replaceAll('_', '')
    .replaceAll('-', '');
  if (normalized.includes('year')) return plural ? 'years' : 'year';
  if (normalized.includes('week')) return plural ? 'weeks' : 'week';
  if (normalized.includes('day')) return plural ? 'days' : 'day';
  return plural ? 'months' : 'month';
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

function normalizeDecimalInput(value: string) {
  return value.trim().replace(',', '.');
}

function parseFiniteDecimal(value: string) {
  const normalized = normalizeDecimalInput(value);
  if (!normalized || normalized === '.' || normalized === '-') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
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
  const [supportingDocuments, setSupportingDocuments] = useState<LocalLoanSupportingDocument[]>([]);
  const [error, setError] = useState<string>();
  const [previewing, setPreviewing] = useState(false);

  const selectedProduct = productResource.data?.find((p) => p.id === selectedProductId);
  const applicationConstraints = selectedProduct?.applicationConstraints;

  const canonicalLoanIntent = selectedProduct?.loanIntent ?? selectedProduct?.purposeCategory ?? null;
  const purposeCategoryLabel = canonicalLoanIntent
    ? t(`finance.loanApply.form.intentOptions.${canonicalLoanIntent}` as any)
    : '';

  const generatePurposeSuggestion = () => {
    if (!canonicalLoanIntent || !purposeCategoryLabel) return;
    const template = t('finance.loanApply.form.purposeSuggestionTemplate' as any);
    setPurpose(template.replace('{{category}}', purposeCategoryLabel));
    setError(undefined);
  };

  const pickSupportingDocuments = async () => {
    const remaining = MAX_SUPPORTING_DOCUMENTS - supportingDocuments.length;
    if (remaining <= 0) {
      setError(t('finance.loanApply.form.supportingDocumentsMax' as any));
      return;
    }
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: true,
      type: SUPPORTED_DOCUMENT_TYPES,
    });
    if (result.canceled) return;
    const picked = result.assets.slice(0, remaining);
    const invalid = picked.find((asset) => {
      const size = asset.size ?? 0;
      return !inferDocumentMime(asset.name, asset.mimeType) || size > MAX_SUPPORTING_DOCUMENT_SIZE;
    });
    if (invalid) {
      setError(t('finance.loanApply.form.supportingDocumentsInvalid' as any));
      return;
    }
    setSupportingDocuments((current) => [
      ...current,
      ...picked.map((asset, index) => ({
        localId: `${Date.now()}-${index}-${asset.name}`,
        mimeType: inferDocumentMime(asset.name, asset.mimeType) as string,
        name: asset.name,
        size: asset.size ?? 0,
        status: 'PENDING' as const,
        uri: asset.uri,
      })),
    ]);
    setError(undefined);
  };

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
                  <AppText style={{ fontSize: typography.fontSize.base + 2, fontWeight: '800' }} variant="bodyStrong">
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
                              onPress={() => router.push('/(app)/ekyc')}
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
                  <AppText style={{ fontSize: typography.fontSize.base + 2, fontWeight: '800' }} variant="bodyStrong">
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



  async function openPreview() {
    if (!selectedProduct) return;
    if (previewing) return;
    const constraints = selectedProduct.applicationConstraints;
    const principalMin = constraints?.principal.min ?? selectedProduct.effectiveMinPrincipal;
    const principalMax = constraints?.principal.max ?? selectedProduct.effectiveMaxPrincipal;
    const termMin = constraints?.term.minMonths ?? selectedProduct.term.min ?? 1;
    const termMax = constraints?.term.maxMonths ?? selectedProduct.term.max ?? 60;
    const rateMin = constraints?.requestedInterestRate.min ?? selectedProduct.interest.min ?? 0;
    const rateMax = constraints?.requestedInterestRate.max ?? selectedProduct.interest.max ?? 100;
    const rateDecimalPlaces = constraints?.requestedInterestRate.decimalPlaces ?? 2;
    const numericAmount = Number(amount);
    const numericTerm = Number(termMonths.trim());
    const numericInterest = parseFiniteDecimal(requestedInterestRate);
    if (!canonicalLoanIntent) {
      setError(t('finance.loanApply.form.purposeCategoryUnavailable' as any));
      return;
    }
    if (!Number.isInteger(numericAmount) || numericAmount < principalMin || numericAmount > principalMax) {
      setError(`Số tiền vay phải từ ${formatVnd(principalMin)} đến ${formatVnd(principalMax)}.`);
      return;
    }
    if (!Number.isInteger(numericTerm) || numericTerm < termMin || numericTerm > termMax) {
      setError(`Kỳ hạn phải từ ${termMin} đến ${termMax} tháng.`);
      return;
    }
    const ratePattern = new RegExp(`^\\d+(?:[.,]\\d{1,${rateDecimalPlaces}})?$`);
    if (numericInterest === null || numericInterest < rateMin || numericInterest > rateMax || !ratePattern.test(requestedInterestRate.trim())) {
      setError(`Lãi suất phải từ ${rateMin}% đến ${rateMax}% và tối đa ${rateDecimalPlaces} chữ số thập phân.`);
      return;
    }

    setError(undefined);
    const previewInput = {
      amount: numericAmount,
      loanProductId: selectedProduct.id,
      loanIntent: canonicalLoanIntent,
      purpose: purpose.trim(),
      requestedInterestRate: numericInterest,
      termMonths: numericTerm,
    };
    setPreviewing(true);
    try {
      const preview = await financeApi.previewRepaymentFromInput(previewInput);
      router.push({
        pathname: '/loans/preview',
        params: {
          loanIntent: canonicalLoanIntent,
          preview: JSON.stringify(preview),
          previewInput: JSON.stringify(previewInput),
          purpose: purpose.trim(),
          supportingDocuments: JSON.stringify(supportingDocuments),
          step: '1',
        },
      });
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setPreviewing(false);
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
            paddingBottom: (insets?.bottom || 0) + 24,
            paddingHorizontal: 12,
            paddingTop: 8,
          }}
          decelerationRate="normal"
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 8 }}>
            {productResource.data.map((p) => {
              const nameKey = `finance.loanProducts.${p.shortName}.name` as any;
              const descKey = `finance.loanProducts.${p.shortName}.description` as any;
              const localizedName = t(nameKey) === nameKey ? p.name : t(nameKey);
              const localizedDesc = t(descKey) === descKey ? (p.description || p.shortName) : t(descKey);
              
              const freq = getFrequencyKey(p.interestFrequencyType, false);
              const termFreq = getFrequencyKey(p.termFrequencyType, true);

              return (
              <View
                key={p.id}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderRadius: 12,
                  borderWidth: 1,
                  padding: 10,
                  gap: 8,
                  width: '100%',
                }}
              >
                {/* Hàng trên: Icon + Tên gói + Badge trạng thái */}
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                    <CircleDollarSign color="#2563EB" size={16} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                      {localizedName}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 10.5, lineHeight: 14 }} variant="caption">
                      {localizedDesc}
                    </AppText>
                  </View>
                  <View
                    style={{
                      backgroundColor: p.eligibleForProduct ? '#10B98115' : '#EF444415',
                      borderColor: p.eligibleForProduct ? '#10B98135' : '#EF444435',
                      borderRadius: 6,
                      borderWidth: 1,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                    }}
                  >
                    <AppText
                      style={{
                        color: p.eligibleForProduct ? '#10B981' : '#EF4444',
                        fontSize: 9.5,
                        fontWeight: '700',
                      }}
                    >
                      {p.eligibleForProduct ? 'Khả dụng' : 'Chưa đạt'}
                    </AppText>
                  </View>
                </View>

                {/* Khối thông tin chi tiết gói vay (không bị cắt chữ hay ...) */}
                <View
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: `${theme.border}80`,
                    borderRadius: 10,
                    borderWidth: 1,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    gap: 6,
                  }}
                >
                  {/* Hạn mức vay: Hiển thị trọn vẹn bề ngang */}
                  <View>
                    <AppText color="mutedForeground" style={{ fontSize: 9, fontWeight: '600', letterSpacing: 0.3 }} variant="caption">
                      {t('finance.loanApply.limit' as any)}
                    </AppText>
                    <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '800', marginTop: 1 }}>
                      {p.eligibleForProduct
                        ? `${formatVnd(p.effectiveMinPrincipal)} - ${formatVnd(p.effectiveMaxPrincipal)}`
                        : `${formatVnd(p.principal.min ?? p.effectiveMinPrincipal)} - ${formatVnd(p.principal.max ?? p.effectiveMaxPrincipal)}`}
                    </AppText>
                  </View>

                  <View style={{ backgroundColor: `${theme.border}60`, height: StyleSheet.hairlineWidth }} />

                  {/* Lãi suất & Kỳ hạn: 2 cột rộng rãi, không bao giờ bị tràn dấu ... */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ flex: 1.1, paddingRight: 6 }}>
                      <AppText color="mutedForeground" style={{ fontSize: 9, fontWeight: '600' }} variant="caption">
                        {t('finance.loanApply.interestRate' as any)}
                      </AppText>
                      <AppText style={{ color: theme.foreground, fontSize: 11.5, fontWeight: '600', marginTop: 1 }}>
                        {p.interest.min}% - {p.interest.max}%/{t(`finance.loanApply.frequency.${freq}` as any)}
                      </AppText>
                    </View>

                    <View style={{ backgroundColor: `${theme.border}60`, height: 22, width: 1 }} />

                    <View style={{ flex: 0.9, paddingLeft: 12 }}>
                      <AppText color="mutedForeground" style={{ fontSize: 9, fontWeight: '600' }} variant="caption">
                        {t('finance.loanApply.term' as any)}
                      </AppText>
                      <AppText style={{ color: theme.foreground, fontSize: 11.5, fontWeight: '600', marginTop: 1 }}>
                        {p.term.min} - {p.term.max} {t(`finance.loanApply.frequency.${termFreq}` as any)}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Nút bấm chọn gói */}
                <AppButton
                  disabled={!p.eligibleForProduct}
                  onPress={() => {
                    if (!p.eligibleForProduct) return;
                    setSelectedProductId(p.id);
                    setAmount(String(p.effectiveMinPrincipal));
                    setTermMonths(String(p.term.default || p.term.min || ''));
                    setRequestedInterestRate(String(p.interest.default || p.interest.min || ''));
                  }}
                  style={{
                    borderRadius: 10,
                    elevation: 0,
                    height: 42,
                    minHeight: 42,
                    paddingHorizontal: 12,
                    width: '100%',
                  }}
                  textStyle={{ fontSize: 13, fontWeight: '700' }}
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
              label={t('finance.loanApply.form.intent' as any)}
              editable={false}
              placeholder={t('finance.loanApply.form.intentPlaceholder' as any)}
              value={purposeCategoryLabel}
            />
            {!canonicalLoanIntent ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {t('finance.loanApply.form.purposeCategoryUnavailable' as any)}
              </AppText>
            ) : null}
            <FormInput
              label={t('finance.loanApply.form.purpose' as any)}
              onChangeText={setPurpose}
              placeholder={t('finance.loanApply.form.purposePlaceholder' as any)}
              trailing={(
                <TouchableOpacity
                  accessibilityLabel={t('finance.loanApply.form.purposeGenerate' as any)}
                  accessibilityRole="button"
                  disabled={!canonicalLoanIntent}
                  hitSlop={8}
                  onPress={generatePurposeSuggestion}
                  style={{ alignItems: 'center', justifyContent: 'center', marginLeft: 8, opacity: canonicalLoanIntent ? 1 : 0.35 }}
                >
                  <Sparkles color={canonicalLoanIntent ? theme.primary : theme.mutedForeground} size={18} strokeWidth={2} />
                </TouchableOpacity>
              )}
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
            <RangeSlider
              formatValue={formatVnd}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={selectedProduct.effectiveMaxPrincipal}
              min={selectedProduct.effectiveMinPrincipal}
              onChange={(value) => setAmount(String(Math.round(value)))}
              step={getAmountSliderStep(selectedProduct.effectiveMinPrincipal, selectedProduct.effectiveMaxPrincipal)}
              value={amount}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.termHelper' as any)}: ${applicationConstraints?.term.minMonths ?? selectedProduct.term.min} \u2013 ${applicationConstraints?.term.maxMonths ?? selectedProduct.term.max} ${t(`finance.loanApply.frequency.${getFrequencyKey(selectedProduct.termFrequencyType, true)}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.term' as any)}
              onChangeText={(t: string) => setTermMonths(t.replace(/[^0-9]/g, ''))}
              placeholder="Nhập kỳ hạn"
              value={termMonths}
              suffix={t(`finance.loanApply.frequency.${getFrequencyKey(selectedProduct.termFrequencyType, true)}` as any)}
            />
            <RangeSlider
              formatValue={(value) => `${Math.round(value)} ${t(`finance.loanApply.frequency.${getFrequencyKey(selectedProduct.termFrequencyType, true)}` as any)}`}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={applicationConstraints?.term.maxMonths ?? selectedProduct.term.max ?? selectedProduct.term.default}
              min={applicationConstraints?.term.minMonths ?? selectedProduct.term.min ?? selectedProduct.term.default}
              onChange={(value) => setTermMonths(String(Math.round(value)))}
              step={applicationConstraints?.term.stepMonths ?? 1}
              value={termMonths}
            />
            <FormInput
              helperText={`${t('finance.loanApply.form.interestHelper' as any)}: ${applicationConstraints?.requestedInterestRate.min ?? selectedProduct.interest.min}% \u2013 ${applicationConstraints?.requestedInterestRate.max ?? selectedProduct.interest.max}% / ${t(`finance.loanApply.frequency.${getFrequencyKey(selectedProduct.interestFrequencyType, false)}` as any)}`}
              keyboardType="numeric"
              label={t('finance.loanApply.form.interest' as any)}
              onChangeText={(value: string) => setRequestedInterestRate(value.replace(/[^0-9.,]/g, '').replace(',', '.'))}
              placeholder="Nhập lãi suất"
              value={requestedInterestRate}
              suffix={`% / ${t(`finance.loanApply.frequency.${getFrequencyKey(selectedProduct.interestFrequencyType, false)}` as any)}`}
            />
            <RangeSlider
              formatValue={(value) => `${Number(value.toFixed(2))}%`}
              hint={t('finance.loanApply.form.quickSelectHint' as any)}
              max={applicationConstraints?.requestedInterestRate.max ?? selectedProduct.interest.max ?? selectedProduct.interest.default}
              min={applicationConstraints?.requestedInterestRate.min ?? selectedProduct.interest.min ?? selectedProduct.interest.default}
              onChange={(value) => setRequestedInterestRate(String(Number(value.toFixed(2))))}
              step={applicationConstraints?.requestedInterestRate.step ?? getInterestSliderStep(selectedProduct.interest.min ?? selectedProduct.interest.default, selectedProduct.interest.max ?? selectedProduct.interest.default)}
              value={requestedInterestRate}
            />
            {error ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {error}
              </AppText>
            ) : null}

            <LoanSupportingDocumentGrid
              documents={supportingDocuments}
              maxFiles={MAX_SUPPORTING_DOCUMENTS}
              onAdd={() => void pickSupportingDocuments()}
              onRemove={(localId) => setSupportingDocuments((current) => current.filter((item) => item.localId !== localId))}
            />

            <AppButton
              disabled={!canonicalLoanIntent || previewing}
              onPress={openPreview}
              style={{ marginTop: 8 }}
              textStyle={{ fontSize: 13 }}
            >
              {previewing ? 'Đang tạo dự toán...' : t('finance.loanApply.form.preview' as any)}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
