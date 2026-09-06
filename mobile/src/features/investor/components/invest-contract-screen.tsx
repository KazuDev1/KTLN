import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CircleCheck,
  FileText,
  Home,
  Landmark,
  LockKeyhole,
  X,
} from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { StyledCard, StyledRow } from '@/features/finance/components/premium-ui';
import { ConsentCheckbox } from '@/features/ekyc/components/ekyc-ui';
import {
  LoanSignaturePad,
  type LoanSignaturePadHandle,
} from '@/features/finance/components/loan-signature-pad';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { typography } from '@/theme/tokens';

const UNIT_AMOUNT = 100000; // 100.000 VNĐ / phần

export function InvestContractScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
    smartOtp = '610237',
    idempotencyKey,
    sourceSavingsAccountId,
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
    smartOtp?: string;
    idempotencyKey?: string;
    sourceSavingsAccountId?: string;
  }>();

  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : Math.max(1, Number(quantityParam) || 1) * UNIT_AMOUNT;
  const quantity = Math.max(1, Math.round(investmentAmount / UNIT_AMOUNT));

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const purpose = currentLoan?.purpose || 'Vay học phí';
  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 10000000;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 15.0;
  const termMonths = currentLoan ? currentLoan.termMonths : 9;

  // Tỉ lệ góp vốn
  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;

  // Tính tổng nhận dự kiến, tổng lợi nhuận, thu nhập hàng tháng
  const { totalProfit, monthlyIncome } = useMemo(() => {
    const n = termMonths;
    const r = annualRate / 100 / 12;
    const L = totalLoanPrincipal;

    let pmt = 0;
    if (r > 0) {
      const compound = Math.pow(1 + r, n);
      pmt = (L * r * compound) / (compound - 1);
    } else {
      pmt = L / n;
    }

    let remainingBalance = L;
    let totalBorrowerInterest = 0;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

      let principal = isLast ? remainingBalance : pmt - interest;
      if (principal > remainingBalance) {
        principal = remainingBalance;
      }
      remainingBalance = Math.max(0, remainingBalance - principal);
    }

    const profit = Math.round(totalBorrowerInterest * shareRatio);
    const expected = investmentAmount + profit;
    const monthly = n > 0 ? Math.round(expected / n) : 0;

    return {
      totalProfit: profit,
      monthlyIncome: monthly,
    };
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio]);

  // Trạng thái ký hợp đồng
  const [isSigned, setIsSigned] = useState<boolean>(false);
  const [signedAt, setSignedAt] = useState<string | null>(null);
  const [signatureMethod, setSignatureMethod] = useState<'HANDWRITTEN' | 'SMART_CA'>('HANDWRITTEN');
  const [consentAccepted, setConsentAccepted] = useState<boolean>(true);

  // Modals ký & thành công
  const [signaturePadVisible, setSignaturePadVisible] = useState<boolean>(false);
  const [smartCaVisible, setSmartCaVisible] = useState<boolean>(false);
  const [successModalVisible, setSuccessModalVisible] = useState<boolean>(false);
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);

  // Xử lý nộp hồ sơ đầu tư
  const [actionInProgress, setActionInProgress] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Chuyển hướng sang xem file PDF hợp đồng chính thức
  const viewContract = () => {
    if (!loanId) return;
    router.push({
      params: { loanId, role: 'investor' },
      pathname: '/(app)/loans/contract-viewer',
    });
  };

  // Bắt đầu ký
  const handleBeginSignature = () => {
    if (!consentAccepted) {
      setActionError('Vui lòng đọc và đồng ý với nội dung hồ sơ vay và hợp đồng.');
      return;
    }
    setActionError(null);
    if (signatureMethod === 'HANDWRITTEN') {
      setSignaturePadVisible(true);
    } else {
      setSmartCaVisible(true);
    }
  };

  // Thực hiện lưu hợp đồng & khoản đầu tư vào database
  const executeSignAndInvest = async (method: 'HANDWRITTEN' | 'SMART_CA') => {
    setActionInProgress(true);
    setActionError(null);
    try {
      await financeApi.createInvestment(
        loanId || '',
        investmentAmount,
        smartOtp,
        method,
        sourceSavingsAccountId,
        idempotencyKey,
      );
      setSignaturePadVisible(false);
      setSmartCaVisible(false);
      setIsSigned(true);
      setSignedAt(new Date().toISOString());
      setSignatureMethod(method);
      setSuccessModalVisible(true);
    } catch (error) {
      setActionError(apiErrorMessage(error));
    } finally {
      setActionInProgress(false);
    }
  };

  // Xác nhận ký tay
  const confirmHandwrittenSignature = () => {
    if (!signaturePadRef.current?.hasSignature?.()) {
      setActionError('Vui lòng ký vào vùng chữ ký trước khi xác nhận.');
      return;
    }
    void executeSignAndInvest('HANDWRITTEN');
  };

  // Xác nhận ký SmartCA
  const confirmSmartCaSignature = () => {
    void executeSignAndInvest('SMART_CA');
  };

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle="Kiểm tra và ký để xác nhận đầu tư"
        title="Hợp đồng đầu tư"
      />

      <ScrollView
        contentContainerStyle={{
          alignItems: 'center',
          paddingBottom: 36,
          paddingHorizontal: 12,
          paddingTop: 10,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 12, maxWidth: 440, width: '100%' }}>
          {/* Thẻ 1: Thông tin khoản đầu tư */}
          <StyledCard
            icon={<Landmark color={theme.primary} size={22} />}
            title="Thông tin khoản đầu tư"
          >
            <StyledRow label="Vốn đầu tư" value={formatVnd(investmentAmount)} />
            <StyledRow label="Mục đích vay" value={purpose} />
            <StyledRow label="Kỳ hạn" value={`${termMonths} tháng`} />
            <StyledRow label="Lãi suất năm" value={`${annualRate.toFixed(1)}%`} />
            <StyledRow label="Thu nhập hàng tháng" value={formatVnd(monthlyIncome)} />
            <StyledRow isLast label="Tổng lợi nhuận" value={`+${formatVnd(totalProfit)}`} />
          </StyledCard>

          {/* Thẻ 2: Hợp đồng đầu tư */}
          <StyledCard
            icon={<FileText color={theme.primary} size={20} />}
            subtitle="Phiên bản hợp đồng 1"
            title="Hợp đồng đầu tư"
          >
            <View style={{ gap: 10, paddingVertical: 8 }}>
              {/* Trạng thái đã ký / chưa ký */}
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                {isSigned ? (
                  <CircleCheck color={theme.success} size={16} />
                ) : (
                  <LockKeyhole color={theme.warning} size={16} />
                )}
                <AppText color={isSigned ? 'success' : 'mutedForeground'} style={{ fontSize: 12.5, fontWeight: '600' }} variant="bodyStrong">
                  {isSigned ? 'Đã ký — Hợp đồng đang hoạt động' : 'Chưa ký'}
                </AppText>
              </View>

              {isSigned && signedAt ? (
                <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                  Thời gian ký: {new Date(signedAt).toLocaleString('vi-VN')}
                </AppText>
              ) : null}

              {isSigned ? (
                <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                  Phương thức ký: {signatureMethod === 'HANDWRITTEN' ? 'Ký viết tay' : 'Ký số SmartCA'}
                </AppText>
              ) : null}

              {/* Nút Xem hợp đồng (Mở file PDF gốc từ backend) */}
              <AppButton
                onPress={viewContract}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.primary,
                  borderWidth: 1,
                  elevation: 0,
                  height: 38,
                  minHeight: 38,
                }}
                textStyle={{ color: theme.primary, fontSize: 12.5 }}
              >
                Xem hợp đồng
              </AppButton>

              {/* Khi đã ký: hiển thị nút Về danh mục đầu tư */}
              {isSigned ? (
                <AppButton
                  onPress={() => router.replace('/portfolio')}
                  style={{ marginTop: 2, height: 40, minHeight: 40 }}
                  textStyle={{ fontSize: 12.5 }}
                >
                  Xem danh mục đầu tư
                </AppButton>
              ) : null}

              {/* Lựa chọn phương thức ký & nút ký */}
              {!isSigned ? (
                <>
                  <AppText style={{ fontSize: 12.5, fontWeight: '700', marginTop: 2 }} variant="bodyStrong">
                    Phương thức ký
                  </AppText>
                  <View style={{ gap: 8 }}>
                    {/* Option 1: Ký viết tay */}
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected: signatureMethod === 'HANDWRITTEN' }}
                      onPress={() => setSignatureMethod('HANDWRITTEN')}
                      style={[
                        styles.methodOption,
                        {
                          backgroundColor:
                            signatureMethod === 'HANDWRITTEN' ? `${theme.primary}12` : theme.input,
                          borderColor:
                            signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.methodRadio,
                          {
                            borderColor:
                              signatureMethod === 'HANDWRITTEN' ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        {signatureMethod === 'HANDWRITTEN' ? (
                          <View
                            style={[styles.methodRadioDot, { backgroundColor: theme.primary }]}
                          />
                        ) : null}
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText style={{ fontSize: 12, fontWeight: '700' }} variant="bodyStrong">Ký viết tay</AppText>
                        <AppText color="mutedForeground" style={{ fontSize: 11, lineHeight: 15 }} variant="caption">
                          Vẽ chữ ký của bạn trong vùng bên dưới. Chữ ký sẽ được lưu riêng tư cùng hồ sơ.
                        </AppText>
                      </View>
                    </Pressable>

                    {/* Option 2: Ký số SmartCA */}
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected: signatureMethod === 'SMART_CA' }}
                      onPress={() => setSignatureMethod('SMART_CA')}
                      style={[
                        styles.methodOption,
                        {
                          backgroundColor:
                            signatureMethod === 'SMART_CA' ? `${theme.primary}12` : theme.input,
                          borderColor:
                            signatureMethod === 'SMART_CA' ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.methodRadio,
                          {
                            borderColor:
                              signatureMethod === 'SMART_CA' ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        {signatureMethod === 'SMART_CA' ? (
                          <View
                            style={[styles.methodRadioDot, { backgroundColor: theme.primary }]}
                          />
                        ) : null}
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText style={{ fontSize: 12, fontWeight: '700' }} variant="bodyStrong">Ký số SmartCA</AppText>
                        <AppText color="mutedForeground" style={{ fontSize: 11, lineHeight: 15 }} variant="caption">
                          Xác nhận bằng dịch vụ chứng thư số từ xa. Đây là môi trường mô phỏng SmartCA phục vụ phát triển.
                        </AppText>
                      </View>
                    </Pressable>
                  </View>

                  <ConsentCheckbox
                    checked={consentAccepted}
                    label="Tôi đã đọc và đồng ý với nội dung hồ sơ vay và hợp đồng."
                    onPress={() => setConsentAccepted((v) => !v)}
                  />

                  <AppButton
                    disabled={!consentAccepted || actionInProgress}
                    loading={actionInProgress}
                    onPress={handleBeginSignature}
                    style={{ height: 48, minHeight: 48 }}
                    textStyle={{ fontSize: 13, fontWeight: '700' }}
                  >
                    Ký hợp đồng
                  </AppButton>
                </>
              ) : null}
            </View>
          </StyledCard>

          {actionError ? (
            <View
              style={{
                backgroundColor: `${theme.destructive}15`,
                borderRadius: 10,
                padding: 10,
              }}
            >
              <AppText color="destructive" style={{ fontSize: 11.5 }} variant="caption">
                {actionError}
              </AppText>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Modal 1: Ký viết tay */}
      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={() => setSignaturePadVisible(false)}
        statusBarTranslucent
        transparent
        visible={signaturePadVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText style={{ fontSize: 15, fontWeight: '700' }}>Ký viết tay</AppText>
              <TouchableOpacity
                hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
                onPress={() => setSignaturePadVisible(false)}
                style={{ padding: 4 }}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
              Vẽ chữ ký của bạn trong vùng bên dưới. Chữ ký sẽ được lưu riêng tư cùng hồ sơ.
            </AppText>

            <LoanSignaturePad
              backgroundColor={theme.input}
              borderColor={theme.border}
              ref={signaturePadRef}
              strokeColor={theme.foreground}
            />

            {actionError ? (
              <AppText color="destructive" style={{ fontSize: 11.5 }} variant="caption">
                {actionError}
              </AppText>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                containerStyle={{ flex: 1 }}
                onPress={() => signaturePadRef.current?.clear()}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                  height: 48,
                  minHeight: 48,
                }}
                textStyle={{ color: theme.foreground, fontSize: 12.5 }}
              >
                Xóa chữ ký
              </AppButton>
              <AppButton
                containerStyle={{ flex: 1 }}
                disabled={actionInProgress}
                loading={actionInProgress}
                onPress={confirmHandwrittenSignature}
                style={{
                  height: 48,
                  minHeight: 48,
                }}
                textStyle={{ fontSize: 12.5 }}
              >
                Xác nhận
              </AppButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal 2: Ký số SmartCA */}
      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={() => setSmartCaVisible(false)}
        statusBarTranslucent
        transparent
        visible={smartCaVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText style={{ fontSize: 15, fontWeight: '700', flex: 1 }}>Ký số SmartCA — Môi trường mô phỏng</AppText>
              <TouchableOpacity
                hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
                onPress={() => setSmartCaVisible(false)}
                style={{ padding: 4 }}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 11.5 }} variant="caption">
              Xác nhận bằng dịch vụ chứng thư số từ xa. Đây là môi trường mô phỏng SmartCA phục vụ phát triển.
            </AppText>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 12,
                borderWidth: 1,
                gap: 5,
                padding: 10,
              }}
            >
              <AppText style={{ fontSize: 12.5, fontWeight: '700' }} variant="bodyStrong">Chờ xác nhận</AppText>
              <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                Mã giao dịch: SMARTCA_{loanId?.slice(-8) || 'TX849201'}
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 11 }} variant="caption">
                Môi trường mô phỏng chứng thư số cá nhân P2P
              </AppText>
            </View>

            {actionError ? (
              <AppText color="destructive" style={{ fontSize: 11.5 }} variant="caption">
                {actionError}
              </AppText>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                containerStyle={{ flex: 1 }}
                onPress={() => setSmartCaVisible(false)}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                  height: 40,
                  minHeight: 40,
                }}
                textStyle={{ color: theme.foreground, fontSize: 12.5 }}
              >
                Hủy
              </AppButton>
              <AppButton
                containerStyle={{ flex: 1 }}
                disabled={actionInProgress}
                loading={actionInProgress}
                onPress={confirmSmartCaSignature}
                style={{
                  height: 40,
                  minHeight: 40,
                }}
                textStyle={{ fontSize: 12.5 }}
              >
                Xác nhận
              </AppButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal 3: Thông báo ký thành công, hợp đồng đang hoạt động (Compact & Elegant) */}
      <Modal
        animationType="fade"
        navigationBarTranslucent
        onRequestClose={() => {
          setSuccessModalVisible(false);
          router.replace('/portfolio');
        }}
        statusBarTranslucent
        transparent
        visible={successModalVisible}
      >
        <View
          style={[
            styles.modalBackdrop,
            {
              paddingTop: Math.max(insets.top + 16, 24),
              paddingBottom: Math.max(insets.bottom + 16, 24),
              paddingHorizontal: 20,
            },
          ]}
        >
          <View
            style={[
              styles.successCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {/* Nút đóng góc trên phải */}
            <TouchableOpacity
              hitSlop={{ bottom: 10, left: 10, right: 10, top: 10 }}
              onPress={() => {
                setSuccessModalVisible(false);
                router.replace('/portfolio');
              }}
              style={styles.successCloseBtn}
            >
              <X color={theme.mutedForeground} size={18} />
            </TouchableOpacity>

            {/* Biểu tượng thành công tinh tế */}
            <View style={styles.successIconOuter}>
              <View style={[styles.successIconInner, { backgroundColor: '#10B98118' }]}>
                <CircleCheck color="#10B981" size={30} />
              </View>
            </View>

            {/* Tiêu đề & Phụ đề súc tích */}
            <AppText style={[styles.successTitle, { color: theme.foreground }]}>
              Ký hợp đồng thành công!
            </AppText>
            <AppText style={[styles.successSubtitle, { color: theme.mutedForeground }]}>
              Khoản đầu tư đã được ghi nhận và bắt đầu sinh lời
            </AppText>

            {/* Phiếu tóm tắt thông tin hợp đồng nhỏ gọn */}
            <View style={[styles.successSummaryBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
              <View style={styles.successSummaryRow}>
                <AppText color="mutedForeground" numberOfLines={1} style={styles.summaryRowLabel}>
                  Vốn đầu tư
                </AppText>
                <AppText numberOfLines={1} style={[styles.summaryRowValueHighlight, { color: theme.primary }]}>
                  {formatVnd(investmentAmount)}
                </AppText>
              </View>

              <View style={[styles.summaryDivider, { backgroundColor: `${theme.border}80` }]} />

              <View style={styles.successSummaryRow}>
                <AppText color="mutedForeground" numberOfLines={1} style={styles.summaryRowLabel}>
                  Hình thức ký
                </AppText>
                <AppText numberOfLines={1} style={[styles.summaryRowValue, { color: theme.foreground }]}>
                  {signatureMethod === 'HANDWRITTEN' ? 'Ký viết tay' : 'Ký số SmartCA'}
                </AppText>
              </View>

              <View style={styles.successSummaryRow}>
                <AppText color="mutedForeground" numberOfLines={1} style={styles.summaryRowLabel}>
                  Trạng thái
                </AppText>
                <View style={styles.activeStatusPill}>
                  <View style={styles.activeDot} />
                  <AppText style={styles.activeStatusText}>
                    Đang hoạt động
                  </AppText>
                </View>
              </View>
            </View>

            {/* Nút hành động chính */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                setSuccessModalVisible(false);
                router.replace('/portfolio');
              }}
              style={[styles.successActionBtn, { backgroundColor: theme.primary }]}
            >
              <AppText style={styles.successActionBtnText}>
                Xem danh mục đầu tư
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  methodOption: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 10,
  },
  methodRadio: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  methodRadioDot: {
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(2,6,23,0.72)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    maxWidth: 440,
    padding: 16,
    width: '100%',
  },

  /* Compact Success Modal Card */
  successCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
    width: '100%',
    maxWidth: 350,
    alignItems: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 10,
  },
  successCloseBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  successIconOuter: {
    marginBottom: 8,
  },
  successIconInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 3,
    marginBottom: 12,
    paddingHorizontal: 8,
    lineHeight: 15,
  },
  successSummaryBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    marginBottom: 14,
  },
  successSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryRowLabel: {
    fontSize: 11.5,
    flexShrink: 0,
    minWidth: 80,
  },
  summaryRowValue: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 0,
  },
  summaryRowValueHighlight: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 0,
    textAlign: 'right',
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 1,
  },
  activeStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  activeStatusText: {
    color: '#10B981',
    fontSize: 10.5,
    fontWeight: '700',
  },
  successActionBtn: {
    width: '100%',
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successActionBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
