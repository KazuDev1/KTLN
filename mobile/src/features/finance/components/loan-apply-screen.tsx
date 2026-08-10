import {
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Info,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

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
import { typography } from '@/theme/tokens';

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
  const [expectedDisbursementDate, setExpectedDisbursementDate] = useState(
    () => new Date(Date.now() + 86400000).toISOString().split('T')[0],
  );
  const [receivingAccountId, setReceivingAccountId] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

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
            alignItems: 'center',
            paddingBottom: 24,
            paddingHorizontal: 12,
            paddingTop: 10,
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
          subtitle="Các gói vay mở"
          title="Đăng ký vay vốn"
        />
        <EmptyState
          message="Hiện không có sản phẩm vay nào phù hợp với bạn."
          title="Không có gói vay"
        />
      </View>
    );
  }

  const selectedProduct = productResource.data.find((p) => p.id === selectedProductId);

  async function submit() {
    if (!selectedProduct) return;
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    const numericTerm = Number(termMonths);
    if (!Number.isFinite(numericAmount) || !Number.isInteger(numericTerm) || purpose.trim().length < 5) {
      setError('Vui lòng nhập số tiền, thời hạn hợp lệ và mục đích tối thiểu 5 ký tự.');
      return;
    }
    setSubmitting(true);
    setError(undefined);
    try {
      const draft = await financeApi.createLoanDraft({
        amount: numericAmount,
        expectedDisbursementDate: expectedDisbursementDate
          ? new Date(expectedDisbursementDate).toISOString()
          : new Date(Date.now() + 86400000).toISOString(),
        loanProductId: selectedProduct.id,
        purpose: purpose.trim(),
        receivingAccountId: receivingAccountId || undefined,
        termMonths: numericTerm,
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
          subtitle="Lựa chọn gói vay phù hợp với nhu cầu của bạn"
          title="Chọn gói vay"
        />

        <ScrollView
          contentContainerStyle={{
            alignItems: 'center',
            paddingBottom: 24,
            paddingHorizontal: 12,
            paddingTop: 10,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            {productResource.data.map((p) => (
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
                      {p.name}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                      {p.description || p.shortName}
                    </AppText>
                  </View>
                </View>

                <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View>
                    <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                      Hạn mức
                    </AppText>
                    <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                      {formatVnd(p.principal.min)} - {formatVnd(p.principal.max)}
                    </AppText>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                      Kỳ hạn
                    </AppText>
                    <AppText style={{ fontSize: 13, fontWeight: '600', marginTop: 2 }}>
                      {p.term.min} - {p.term.max} tháng
                    </AppText>
                  </View>
                </View>

                <AppButton
                  onPress={() => {
                    setSelectedProductId(p.id);
                    setAmount(String(p.principal.default || ''));
                    setTermMonths(String(p.term.default || ''));
                  }}
                >
                  Chọn vay gói này
                </AppButton>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  // FORM INPUT STATE
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => setSelectedProductId(undefined)}
        subtitle={`Sản phẩm: ${selectedProduct.name}`}
        title="Đăng ký vay vốn"
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 24,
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
              padding: 14,
              gap: 12,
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

            <AppInput
              keyboardType="numeric"
              label="Số tiền cần vay (VNĐ)"
              onChangeText={setAmount}
              placeholder="Nhập số tiền (ví dụ: 10000000)"
              value={amount}
            />
            <AppInput
              label="Mục đích vay"
              onChangeText={setPurpose}
              placeholder="Nhập mục đích (ví dụ: Mua sắm máy tính)"
              value={purpose}
            />
            <AppInput
              keyboardType="numeric"
              label="Kỳ hạn (tháng)"
              onChangeText={setTermMonths}
              placeholder="Nhập số tháng"
              value={termMonths}
            />
            <AppInput
              label="Ngày dự kiến giải ngân (YYYY-MM-DD)"
              onChangeText={setExpectedDisbursementDate}
              value={expectedDisbursementDate}
            />
            <AppInput
              label="Tài khoản nhận tiền (Tùy chọn)"
              onChangeText={setReceivingAccountId}
              placeholder="Nhập Account ID hoặc để trống"
              value={receivingAccountId}
            />

            {error ? (
              <AppText color="destructive" style={{ fontSize: 12 }} variant="caption">
                {error}
              </AppText>
            ) : null}

            <AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>
              Tạo yêu cầu vay (Draft)
            </AppButton>
            <AppButton onPress={() => setSelectedProductId(undefined)}>
              Chọn gói vay khác
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
