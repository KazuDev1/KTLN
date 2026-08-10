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
function generateUUID() {
  // Simple UUID v4 generator for React Native
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

export function MakePaymentScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  
  const idempotencyKeyRef = useRef<string>(generateUUID());
  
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
    if (!loanId || !Number.isFinite(numericAmount) || numericAmount < financeConstraints.repaymentMinimum) {
      setMessage('Vui lòng nhập số tiền thanh toán hợp lệ từ 1 VNĐ.');
      return;
    }
    
    setSubmitting(true); 
    setMessage('Đang kiểm tra trạng thái giao dịch...');
    
    try { 
      await financeApi.requestRepayment(loanId, numericAmount, smartOtp, idempotencyKeyRef.current); 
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
