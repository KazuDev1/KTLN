import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, LoadingState, ListRow } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

function generateSecureUuid() {
  const secureCrypto = (globalThis as { crypto?: { getRandomValues?: (values: Uint8Array) => Uint8Array } }).crypto;
  if (!secureCrypto?.getRandomValues) throw new Error('Thiết bị không hỗ trợ bộ sinh số ngẫu nhiên an toàn.');
  const bytes = secureCrypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function MakePaymentScreen() {
  const router = useRouter();
  const { locale } = useI18n();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const idempotencyKeyRef = useRef<{ intent: string; key: string } | null>(null);
  const [transactionPin, setTransactionPin] = useState('');
  const [smartOtp, setSmartOtp] = useState('');
  const [message, setMessage] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.officialSchedule(loanId);
  }, [loanId]));

  async function submit() {
    const installment = resource.data?.nextInstallment;
    if (!loanId || !installment) {
      setMessage('Khoản vay hiện không có kỳ phải thanh toán.');
      return;
    }
    if (!/^\d{6}$/.test(transactionPin)) {
      setMessage('Nhập mã PIN giao dịch gồm 6 chữ số.');
      return;
    }
    if (!/^\d{6}$/.test(smartOtp)) {
      setMessage('Nhập Smart OTP gồm 6 chữ số.');
      return;
    }

    const intent = `${loanId}:${installment.installmentNumber}`;
    let idempotencyKey: string;
    try {
      if (idempotencyKeyRef.current?.intent !== intent) {
        idempotencyKeyRef.current = { intent, key: generateSecureUuid() };
      }
      idempotencyKey = idempotencyKeyRef.current.key;
    } catch (reason) {
      setMessage(apiErrorMessage(reason));
      return;
    }

    setSubmitting(true);
    setMessage('Đang xác nhận thanh toán với Core Banking...');
    try {
      await financeApi.requestRepayment(
        loanId,
        installment.installmentNumber,
        transactionPin,
        smartOtp,
        idempotencyKey,
      );
      setMessage('Thanh toán thành công.');
      setTimeout(() => router.back(), 900);
    } catch (reason) {
      setMessage(apiErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  if (resource.loading) return <AppScreen title="Thanh toán khoản vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Thanh toán khoản vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data) return <AppScreen title="Thanh toán khoản vay"><EmptyState title="Không có lịch trả nợ" message="Không thể tải lịch trả nợ chính thức." /></AppScreen>;

  const schedule = resource.data;
  const installment = schedule.nextInstallment;
  if (!installment) {
    return <AppScreen backHref={`/loans/${loanId}`} title="Thanh toán khoản vay"><EmptyState title="Đã hoàn tất" message="Khoản vay không còn kỳ phải thanh toán." /></AppScreen>;
  }

  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Thanh toán khoản vay" subtitle={`${schedule.repaymentType === 'BULLET' ? 'Bullet' : 'Trả góp'} · Kỳ ${installment.installmentNumber}`}>
      <InfoCard>
        <AppText color="mutedForeground" variant="caption">Số tiền do hệ thống xác định từ lịch Fineract</AppText>
        <AppText variant="title">{formatVnd(installment.remainingTotal, locale)}</AppText>
        <ListRow title="Gốc kỳ này" value={formatVnd(installment.principalDue - installment.principalPaid, locale)} />
        <ListRow title="Lãi kỳ này" value={formatVnd(installment.interestDue - installment.interestPaid, locale)} />
        <ListRow title="Phí/phạt kỳ này" value={formatVnd((installment.feesDue - installment.feesPaid) + (installment.penaltyDue - installment.penaltyPaid), locale)} />
        <ListRow title="Ngày đến hạn" value={installment.dueDate ? formatLocaleDate(installment.dueDate, locale) : '—'} />
      </InfoCard>
      <InfoCard>
        <AppInput keyboardType="number-pad" label="Mã PIN giao dịch" maxLength={6} onChangeText={setTransactionPin} placeholder="Nhập 6 chữ số" secureTextEntry value={transactionPin} />
        <AppInput keyboardType="number-pad" label="Smart OTP" maxLength={6} onChangeText={setSmartOtp} placeholder="Nhập 6 chữ số" value={smartOtp} />
        {message ? <AppText color="mutedForeground" variant="caption">{message}</AppText> : null}
        <AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Xác nhận thanh toán</AppButton>
      </InfoCard>
    </AppScreen>
  );
}
