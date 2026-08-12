import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import {
  apiErrorMessage,
  financeApi,
  financeConstraints,
  isApiUuid,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

export function InvestmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const investment = resource.data?.find((item) => item.id === id);
  return <AppScreen backHref="/portfolio" title="Chi tiết đầu tư">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : investment ? <InfoCard><ListRow subtitle={investment.loan?.purpose ?? investment.loanId} title={formatVnd(Number(investment.amount))} value={investment.status} /></InfoCard> : <EmptyState message="Khoản đầu tư không tồn tại." title="Không tìm thấy đầu tư" />}</AppScreen>;
}

export function InvestScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const [amount, setAmount] = useState('');
  const [smartOtp, setSmartOtp] = useState('');
  const [message, setMessage] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  async function submit() {
    if (!/^\d{6}$/.test(smartOtp)) {
      setMessage('Nhập Smart OTP gồm 6 chữ số.');
      return;
    }
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    if (
      !isApiUuid(loanId ?? '') ||
      !Number.isFinite(numericAmount) ||
      numericAmount < financeConstraints.investmentMinimum ||
      numericAmount > financeConstraints.loanMaximum
    ) {
      setMessage('Mã khoản vay không hợp lệ hoặc số tiền đầu tư phải từ 100.000 đến 2.000.000.000 VNĐ.');
      return;
    }
    setSubmitting(true); setMessage(undefined);
    try { await financeApi.createInvestment(loanId, numericAmount, smartOtp); router.replace('/portfolio'); }
    catch (reason) { setMessage(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }
  return <AppScreen backHref="/marketplace" title="Đầu tư vào khoản vay"><InfoCard><AppText color="mutedForeground" variant="caption">Mã khoản vay: {loanId ?? 'Không xác định'}</AppText><AppInput keyboardType="numeric" label="Số tiền đầu tư" onChangeText={setAmount} placeholder="Nhập số tiền" value={amount} /><AppInput keyboardType="number-pad" label="Smart OTP" maxLength={6} onChangeText={setSmartOtp} placeholder="Nhập 6 chữ số" value={smartOtp} />{message ? <AppText color="destructive" variant="caption">{message}</AppText> : null}<AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Xác nhận đầu tư</AppButton></InfoCard></AppScreen>;
}

export function InvestmentConfirmationScreen() { return <AppScreen title="Xác nhận đầu tư"><EmptyState message="Khoản đầu tư được tạo trực tiếp từ biểu mẫu đầu tư sau khi xác nhận." title="Không có giao dịch chờ" /></AppScreen>; }
export function InvestmentSuccessScreen() { return <AppScreen title="Đầu tư"><EmptyState message="Kiểm tra danh mục để xem trạng thái khoản đầu tư đã được API ghi nhận." title="Danh mục đầu tư" /></AppScreen>; }
