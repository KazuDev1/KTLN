import React, { useCallback, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck, FileText, Landmark, LockKeyhole, ShieldCheck } from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { StyledCard, StyledRow } from '@/features/finance/components/premium-ui';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';

/** Read-only receipt for the persisted investor acceptance evidence. */
export function InvestContractScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { loanId, investmentId, quantity: quantityParam, amount: amountParam } =
    useLocalSearchParams<{
      loanId?: string;
      investmentId?: string;
      quantity?: string;
      amount?: string;
    }>();

  const marketplaceResource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const investmentsResource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const constraintsResource = useFinanceResource(
    useCallback(() => financeApi.investmentConstraints(), []),
  );
  const unitAmount = constraintsResource.data?.inMultiplesOf ?? 0;
  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : quantityParam && unitAmount > 0
      ? Math.max(0, Number(quantityParam) || 0) * unitAmount
      : 0;
  const quantity = unitAmount > 0
    ? Math.max(0, Math.round(investmentAmount / unitAmount))
    : 0;
  const persistedInvestment = useMemo(
    () => investmentsResource.data?.find((item) => item.id === investmentId) ?? null,
    [investmentId, investmentsResource.data],
  );
  const currentLoan = useMemo(
    () => persistedInvestment?.loan ?? marketplaceResource.data?.find((item) => item.id === loanId) ?? null,
    [loanId, marketplaceResource.data, persistedInvestment],
  );
  const resolvedLoanId = persistedInvestment?.loanId || loanId;

  const amount = Number(persistedInvestment?.amount ?? investmentAmount);
  const purpose = currentLoan?.purpose || '—';
  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;
  const shareRatio = totalLoanPrincipal > 0 ? amount / totalLoanPrincipal : 1;
  const { totalProfit, monthlyIncome } = useMemo(() => {
    const monthlyRate = annualRate / 100 / 12;
    let payment = termMonths > 0 ? totalLoanPrincipal / termMonths : 0;
    if (monthlyRate > 0 && termMonths > 0) {
      const compound = Math.pow(1 + monthlyRate, termMonths);
      payment = (totalLoanPrincipal * monthlyRate * compound) / (compound - 1);
    }
    let remaining = totalLoanPrincipal;
    let interest = 0;
    for (let month = 1; month <= termMonths; month += 1) {
      const monthInterest = remaining * monthlyRate;
      interest += monthInterest;
      const principal = month === termMonths
        ? remaining
        : Math.min(remaining, Math.max(0, payment - monthInterest));
      remaining = Math.max(0, remaining - principal);
    }
    const profit = Math.round(interest * shareRatio);
    return {
      totalProfit: profit,
      monthlyIncome: termMonths > 0 ? Math.round((amount + profit) / termMonths) : 0,
    };
  }, [amount, annualRate, shareRatio, termMonths, totalLoanPrincipal]);

  const acceptedAt = persistedInvestment?.acceptedAt ?? persistedInvestment?.signedAt ?? null;
  const acceptanceId = persistedInvestment?.investorAcceptanceId ?? null;
  const accepted = Boolean(acceptedAt && acceptanceId);
  const resourceError = investmentsResource.error || marketplaceResource.error;
  const finalAgreementAvailable = ['FUNDED', 'ACTIVE', 'OVERDUE', 'REPAID', 'SETTLED'].includes(
    currentLoan?.status ?? '',
  );

  const viewFinalAgreement = () => {
    if (!resolvedLoanId) return;
    router.push({
      pathname: '/(app)/loans/contract-viewer',
      params: {
        ...(finalAgreementAvailable ? { final: 'true' } : {}),
        loanId: resolvedLoanId,
        role: 'investor',
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Bằng chứng chấp thuận được lưu sau giao dịch thành công"
        title="Xác nhận đầu tư"
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <StyledCard icon={<Landmark color={theme.primary} size={22} />} title="Thông tin khoản đầu tư">
            <StyledRow label="Vốn đầu tư" value={formatVnd(amount)} />
            <StyledRow label="Mục đích vay" value={purpose} />
            <StyledRow label="Quy mô" value={`${quantity} phần`} />
            <StyledRow label="Kỳ hạn" value={`${termMonths} tháng`} />
            <StyledRow label="Lãi suất năm" value={`${annualRate.toFixed(1)}%`} />
            <StyledRow label="Thu nhập hàng tháng" value={formatVnd(monthlyIncome)} />
            <StyledRow isLast label="Tổng lợi nhuận dự kiến" value={`+${formatVnd(totalProfit)}`} />
          </StyledCard>

          <StyledCard
            icon={accepted
              ? <CircleCheck color={theme.success} size={22} />
              : <LockKeyhole color={theme.warning} size={22} />}
            subtitle="Một khoản đầu tư tương ứng với một acceptance evidence riêng"
            title={accepted ? 'Đã xác nhận đầu tư' : 'Đang đồng bộ bằng chứng'}
          >
            <View style={styles.evidenceBox}>
              <ShieldCheck color={theme.primary} size={18} />
              <View style={{ flex: 1, gap: 3 }}>
                <AppText style={styles.evidenceTitle} variant="bodyStrong">
                  Xác nhận bằng Smart OTP
                </AppText>
                <AppText color="mutedForeground" style={styles.evidenceText} variant="caption">
                  Chấp thuận chỉ hợp lệ khi Smart OTP được xác minh và giao dịch chuyển tiền vào tài khoản quyết toán đã hoàn tất.
                </AppText>
              </View>
            </View>

            {acceptedAt ? (
              <StyledRow label="Thời gian chấp thuận" value={new Date(acceptedAt).toLocaleString('vi-VN')} />
            ) : null}
            {acceptanceId ? (
              <StyledRow isLast label="Mã bằng chứng" value={acceptanceId} />
            ) : null}

            {resourceError ? (
              <View style={[styles.errorBox, { backgroundColor: `${theme.destructive}15` }]}>
                <AppText color="destructive" style={{ fontSize: 11.5 }} variant="caption">
                  {apiErrorMessage(resourceError)}
                </AppText>
              </View>
            ) : null}

            <AppButton
              onPress={viewFinalAgreement}
              style={styles.secondaryButton}
              textStyle={{ color: theme.primary, fontSize: 12.5 }}
            >
              Xem hợp đồng cuối cùng
            </AppButton>
            {accepted ? (
              <AppButton
                onPress={() => router.replace('/portfolio')}
                style={{ height: 44, minHeight: 44 }}
                textStyle={{ fontSize: 12.5 }}
              >
                Xem danh mục đầu tư
              </AppButton>
            ) : null}
          </StyledCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { alignItems: 'center', paddingBottom: 36, paddingHorizontal: 12, paddingTop: 10 },
  content: { gap: 12, maxWidth: 440, width: '100%' },
  evidenceBox: {
    alignItems: 'flex-start',
    backgroundColor: '#2563EB12',
    borderColor: '#2563EB35',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    padding: 11,
  },
  evidenceTitle: { fontSize: 12.5, fontWeight: '700' },
  evidenceText: { fontSize: 11, lineHeight: 15 },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderColor: '#2563EB',
    borderWidth: 1,
    elevation: 0,
    height: 38,
    minHeight: 38,
  },
  errorBox: { borderRadius: 10, marginTop: 8, padding: 10 },
});
