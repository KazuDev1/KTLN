import { CircleDollarSign, FileText } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import { apiErrorMessage, financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

export function ContractScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.getContract(loanId);
  }, [loanId]));

  if (resource.loading) return <AppScreen title="Hợp đồng vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Hợp đồng vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  const contract = resource.data;
  if (!contract) return <AppScreen title="Hợp đồng vay"><EmptyState message="Chưa có hợp đồng nào được tạo." title="Không tìm thấy" /></AppScreen>;

  const isSigned = contract.status === 'ACTIVE';
  return (
    <AppScreen backHref={`/loans/${loanId}`} title="Hợp đồng vay" subtitle={`Mã hợp đồng: ${contract.contractNumber || contract.id}`}>
      <InfoCard>
        <ListRow icon={FileText} title="Trạng thái hợp đồng" value={isSigned ? 'Đã ký (ACTIVE)' : 'Chờ ký'} />
        <ListRow icon={CircleDollarSign} title="Số tiền vay" value={formatVnd(Number(contract.amount))} />
        <ListRow icon={CircleDollarSign} title="Kỳ hạn" value={`${contract.termMonths} tháng`} />
        {contract.signedAt ? <ListRow icon={FileText} title="Ngày ký" value={new Date(contract.signedAt).toLocaleDateString('vi-VN')} /> : null}
      </InfoCard>
      {!isSigned ? (
        <InfoCard>
          <AppText variant="title">Xác nhận ký hợp đồng</AppText>
          <AppText color="mutedForeground" variant="caption">
            Việc ký số được thực hiện qua giao dịch SmartCA đã gắn với hồ sơ vay. Hãy mở màn hình xem hồ sơ vay để tạo và xác nhận giao dịch.
          </AppText>
        </InfoCard>
      ) : (
        <AppText color="mutedForeground" style={{ padding: 16, textAlign: 'center' }}>
          Hợp đồng này đã được ký thành công.
        </AppText>
      )}
    </AppScreen>
  );
}
