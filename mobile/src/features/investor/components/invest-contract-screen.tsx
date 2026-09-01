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

  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
    smartOtp = '610237',
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
    smartOtp?: string;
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
      await financeApi.createInvestment(loanId || '', investmentAmount, smartOtp, method);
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
            icon={<FileText color={theme.primary} size={22} />}
            subtitle="Phiên bản hợp đồng 1"
            title="Hợp đồng đầu tư"
          >
            <View style={{ gap: 12, paddingVertical: 12 }}>
              {/* Trạng thái đã ký / chưa ký */}
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                {isSigned ? (
                  <CircleCheck color={theme.success} size={18} />
                ) : (
                  <LockKeyhole color={theme.warning} size={18} />
                )}
                <AppText color={isSigned ? 'success' : 'mutedForeground'} variant="bodyStrong">
                  {isSigned ? 'Đã ký — Hợp đồng đang hoạt động' : 'Chưa ký'}
                </AppText>
              </View>

              {isSigned && signedAt ? (
                <AppText color="mutedForeground" variant="caption">
                  Thời gian ký: {new Date(signedAt).toLocaleString('vi-VN')}
                </AppText>
              ) : null}

              {isSigned ? (
                <AppText color="mutedForeground" variant="caption">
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
                }}
                textStyle={{ color: theme.primary }}
              >
                Xem hợp đồng
              </AppButton>

              {/* Khi đã ký: hiển thị nút Về danh mục đầu tư */}
              {isSigned ? (
                <AppButton
                  onPress={() => router.replace('/portfolio')}
                  style={{ marginTop: 4 }}
                >
                  Xem danh mục đầu tư
                </AppButton>
              ) : null}

              {/* Lựa chọn phương thức ký & nút ký */}
              {!isSigned ? (
                <>
                  <AppText variant="bodyStrong" style={{ marginTop: 6 }}>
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
                        <AppText variant="bodyStrong">Ký viết tay</AppText>
                        <AppText color="mutedForeground" variant="caption">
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
                        <AppText variant="bodyStrong">Ký số SmartCA</AppText>
                        <AppText color="mutedForeground" variant="caption">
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
                padding: 12,
              }}
            >
              <AppText color="destructive" style={{ fontSize: typography.fontSize.sm }} variant="caption">
                {actionError}
              </AppText>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Modal 1: Ký viết tay */}
      <Modal
        animationType="slide"
        onRequestClose={() => setSignaturePadVisible(false)}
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
              <AppText variant="title">Ký viết tay</AppText>
              <TouchableOpacity
                hitSlop={{ bottom: 8, left: 8, right: 8, top: 8 }}
                onPress={() => setSignaturePadVisible(false)}
                style={{ padding: 4 }}
              >
                <X color={theme.mutedForeground} size={22} />
              </TouchableOpacity>
            </View>
            <AppText color="mutedForeground" variant="caption">
              Vẽ chữ ký của bạn trong vùng bên dưới. Chữ ký sẽ được lưu riêng tư cùng hồ sơ.
            </AppText>

            <LoanSignaturePad
              backgroundColor={theme.input}
              borderColor={theme.border}
              ref={signaturePadRef}
              strokeColor={theme.foreground}
            />

            {actionError ? (
              <AppText color="destructive" variant="caption">
                {actionError}
              </AppText>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                containerStyle={{ flex: 1 }}
                onPress={() => setSignaturePadVisible(false)}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                }}
                textStyle={{ color: theme.foreground }}
              >
                Thoát
              </AppButton>
              <AppButton
                containerStyle={{ flex: 1 }}
                onPress={() => signaturePadRef.current?.clear()}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                }}
                textStyle={{ color: theme.foreground }}
              >
                Xóa chữ ký
              </AppButton>
              <AppButton
                containerStyle={{ flex: 1.2 }}
                disabled={actionInProgress}
                loading={actionInProgress}
                onPress={confirmHandwrittenSignature}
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
        onRequestClose={() => setSmartCaVisible(false)}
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
            <AppText variant="title">Ký số SmartCA — Môi trường mô phỏng</AppText>
            <AppText color="mutedForeground" variant="caption">
              Xác nhận bằng dịch vụ chứng thư số từ xa. Đây là môi trường mô phỏng SmartCA phục vụ phát triển.
            </AppText>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 12,
                borderWidth: 1,
                gap: 6,
                padding: 12,
              }}
            >
              <AppText variant="bodyStrong">Chờ xác nhận</AppText>
              <AppText color="mutedForeground" variant="caption">
                Mã giao dịch: SMARTCA_{loanId?.slice(-8) || 'TX849201'}
              </AppText>
              <AppText color="mutedForeground" variant="caption">
                Môi trường mô phỏng chứng thư số cá nhân P2P
              </AppText>
            </View>

            {actionError ? (
              <AppText color="destructive" variant="caption">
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
                }}
                textStyle={{ color: theme.foreground }}
              >
                Hủy
              </AppButton>
              <AppButton
                containerStyle={{ flex: 1 }}
                disabled={actionInProgress}
                loading={actionInProgress}
                onPress={confirmSmartCaSignature}
              >
                Xác nhận
              </AppButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal 3: Thông báo ký thành công, hợp đồng đang hoạt động */}
      <Modal
        animationType="fade"
        onRequestClose={() => setSuccessModalVisible(false)}
        transparent
        visible={successModalVisible}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                alignItems: 'center',
                paddingVertical: 24,
              },
            ]}
          >
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: `${theme.success}20`,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 12,
              }}
            >
              <CircleCheck color={theme.success} size={40} />
            </View>

            <AppText variant="title" style={{ textAlign: 'center', fontSize: 19 }}>
              Ký hợp đồng thành công!
            </AppText>

            <View
              style={{
                backgroundColor: `${theme.success}18`,
                paddingHorizontal: 12,
                paddingVertical: 4,
                borderRadius: 16,
                marginTop: 6,
                marginBottom: 12,
              }}
            >
              <AppText color="success" variant="caption" style={{ fontWeight: '700' }}>
                HỢP ĐỒNG ĐANG HOẠT ĐỘNG
              </AppText>
            </View>

            <AppText
              color="mutedForeground"
              variant="body"
              style={{ textAlign: 'center', paddingHorizontal: 10, marginBottom: 16 }}
            >
              Khoản đầu tư của bạn đã được ghi nhận vào hệ thống. Hợp đồng đầu tư đã được kích hoạt thành công.
            </AppText>

            <View
              style={{
                backgroundColor: theme.input,
                borderRadius: 12,
                padding: 12,
                width: '100%',
                gap: 6,
                marginBottom: 18,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText color="mutedForeground" variant="caption">Vốn đầu tư</AppText>
                <AppText variant="bodyStrong">{formatVnd(investmentAmount)}</AppText>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText color="mutedForeground" variant="caption">Phương thức ký</AppText>
                <AppText variant="bodyStrong">
                  {signatureMethod === 'HANDWRITTEN' ? 'Ký viết tay' : 'Ký số SmartCA'}
                </AppText>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText color="mutedForeground" variant="caption">Trạng thái hợp đồng</AppText>
                <AppText color="success" variant="bodyStrong">Đang hoạt động</AppText>
              </View>
            </View>

            <View style={{ width: '100%', gap: 8 }}>
              <AppButton
                onPress={() => {
                  setSuccessModalVisible(false);
                  router.replace('/portfolio');
                }}
              >
                Về danh mục đầu tư
              </AppButton>
              <AppButton
                onPress={() => setSuccessModalVisible(false)}
                style={{
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  borderWidth: 1,
                }}
                textStyle={{ color: theme.foreground }}
              >
                Đóng
              </AppButton>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  methodOption: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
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
});
