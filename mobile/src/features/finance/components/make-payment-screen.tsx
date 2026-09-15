import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, InfoCard } from '@/components/finance/finance-ui';
import {
  apiErrorMessage,
  financeApi,
  financeConstraints,
} from '@/features/finance/api/finance.api';

function generateSecureUuid() {
  const secureCrypto = (globalThis as {
    crypto?: { getRandomValues?: (values: Uint8Array) => Uint8Array };
  }).crypto;
  if (!secureCrypto?.getRandomValues) {
    throw new Error('Thiết bị không hỗ trợ bộ sinh số ngẫu nhiên an toàn.');
  }

  const bytes = secureCrypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function MakePaymentScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  
  const idempotencyKeyRef = useRef<{ intent: string; key: string } | null>(null);
  
  const [amount, setAmount] = useState('');
  const [transactionPin, setTransactionPin] = useState('');
  const [smartOtp, setSmartOtp] = useState('');
  const [message, setMessage] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!/^\d{6}$/.test(transactionPin)) {
      setMessage('Nhập mã PIN giao dịch gồm 6 chữ số.');
      return;
    }
    if (!/^\d{6}$/.test(smartOtp)) {
      setMessage('Nhập Smart OTP gồm 6 chữ số.');
      return;
    }

    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    if (!loanId || !Number.isFinite(numericAmount) || numericAmount < financeConstraints.repaymentMinimum) {
      setMessage('Vui lòng nhập số tiền thanh toán hợp lệ từ 1 VNĐ.');
      return;
    }

    const intent = `${loanId}:${numericAmount}`;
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
    setMessage('Đang kiểm tra trạng thái giao dịch...');
    
    try { 
      await financeApi.requestRepayment(
        loanId,
        numericAmount,
        transactionPin,
        smartOtp,
        idempotencyKey,
      ); 
      setMessage('Thanh toán thành công.');
      // Refresh after payment success by navigating back which triggers a remount or using router.replace
      setTimeout(() => {
        router.back();
      }, 1500);
    } catch (reason) { 
      setMessage(apiErrorMessage(reason)); 
    } finally { 
      setSubmitting(false); 
    }
  }

  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Thanh toán khoản vay">
      <InfoCard>
        <AppText style={{ marginBottom: 16 }}>Mã khoản vay: {loanId}</AppText>
        <AppInput 
          keyboardType="numeric" 
          label="Số tiền thanh toán" 
          onChangeText={setAmount} 
          value={amount} 
        />
        <AppInput 
          keyboardType="number-pad" 
          label="Mã PIN giao dịch" 
          maxLength={6} 
          onChangeText={setTransactionPin} 
          placeholder="Nhập 6 chữ số" 
          secureTextEntry
          value={transactionPin} 
        />
        <AppInput 
          keyboardType="number-pad" 
          label="Smart OTP" 
          maxLength={6} 
          onChangeText={setSmartOtp} 
          placeholder="Nhập 6 chữ số" 
          value={smartOtp} 
        />
        {message ? (
          <AppText color="mutedForeground" variant="caption" style={{ marginBottom: 16 }}>
            {message}
          </AppText>
        ) : null}
        <AppButton 
          disabled={submitting} 
          loading={submitting} 
          onPress={() => void submit()}
        >
          Xác nhận thanh toán
        </AppButton>
      </InfoCard>
    </AppScreen>
  );
}
