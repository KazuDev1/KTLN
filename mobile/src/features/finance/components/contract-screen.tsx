import { CircleDollarSign, FileText } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

export function ContractScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  
  const [smartOtp, setSmartOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();

  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.getContract(loanId);
  }, [loanId]));

  if (resource.loading) return <AppScreen title="Hợp đồng vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Hợp đồng vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  
  const contract = resource.data;
  if (!contract) return <AppScreen title="Hợp đồng vay"><EmptyState message="Chưa có hợp đồng nào được tạo." title="Lỗi" /></AppScreen>;

  const isSigned = contract.status === 'ACTIVE';

  async function sign() {
    if (!/^\d{6}$/.test(smartOtp)) {
      setSubmitError('Nhập Smart OTP gồm 6 chữ số.');
      return;
    }
    setSubmitting(true);
    setSubmitError(undefined);
    try {
      if (!contract) return;
      await financeApi.signContract(contract.loanId, smartOtp);
      resource.reload(); // Reload contract to show signed state
    } catch (reason) {
      setSubmitError(apiErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Hợp đồng vay" subtitle={`Mã hợp đồng: ${contract.contractNumber || contract.id}`}>
      <InfoCard>
        <ListRow icon={FileText} title="Trạng thái hợp đồng" value={isSigned ? 'Đã ký (ACTIVE)' : 'Chờ ký'} />
        <ListRow icon={CircleDollarSign} title="Số tiền vay" value={formatVnd(Number(contract.amount))} />
        <ListRow icon={CircleDollarSign} title="Kỳ hạn" value={`${contract.termMonths} tháng`} />
        {contract.signedAt && (
          <ListRow icon={FileText} title="Ngày ký" value={new Date(contract.signedAt).toLocaleDateString('vi-VN')} />
        )}
      </InfoCard>

      {!isSigned ? (
        <View style={{ padding: 16 }}>
          <AppText variant="title" style={{ marginBottom: 16 }}>Xác nhận ký hợp đồng</AppText>
          <AppInput 
            keyboardType="number-pad" 
            label="Smart OTP" 
            maxLength={6} 
            onChangeText={setSmartOtp} 
            placeholder="Nhập 6 chữ số" 
            value={smartOtp} 
          />
          {submitError ? (
            <AppText color="destructive" variant="caption" style={{ marginBottom: 8 }}>{submitError}</AppText>
          ) : null}
          <AppText color="mutedForeground" variant="caption" style={{ marginBottom: 16 }}>
            Bằng việc nhập Smart OTP, bạn xác nhận đồng ý với các điều khoản vay vốn. (Xác nhận hợp đồng bằng Smart OTP)
          </AppText>
          <AppButton 
            disabled={submitting} 
            loading={submitting} 
            onPress={() => void sign()} 
            style={{ marginBottom: 8 }}
          >
            Ký hợp đồng
          </AppButton>
        </View>
      ) : (
        <View style={{ padding: 16 }}>
          <AppText color="mutedForeground" style={{ textAlign: 'center' }}>
            Hợp đồng này đã được ký thành công.
          </AppText>
        </View>
      )}
    </AppScreen>
  );
}
