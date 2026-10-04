import { CircleDollarSign, FileText } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import {
  AppScreen,
  EmptyState,
  ErrorState,
  InfoCard,
  ListRow,
  LoadingState,
} from '@/components/finance/finance-ui';
import { AppText } from '@/components/ui/app-text';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

/** Read-only final agreement screen. Borrower signs the offer before funding. */
export function ContractScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const { locale } = useI18n();
  const resource = useFinanceResource(
    useCallback(() => {
      if (!loanId) return Promise.reject(new Error('Missing loan ID'));
      return financeApi.finalContract(loanId);
    }, [loanId]),
  );
  const contract = resource.data;

  if (resource.loading && !contract) {
    return <AppScreen title="Hợp đồng khoản vay"><LoadingState /></AppScreen>;
  }
  if (resource.error && !contract) {
    return (
      <AppScreen title="Hợp đồng khoản vay">
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      </AppScreen>
    );
  }
  if (!contract) {
    return (
      <AppScreen title="Hợp đồng khoản vay">
        <EmptyState
          message="Hợp đồng sẽ được xác lập tự động khi khoản vay đủ vốn và các xác nhận đầu tư đã hoàn tất."
          title="Chưa có hợp đồng cuối"
        />
      </AppScreen>
    );
  }

  const isFinalized = contract.status === 'ACTIVE';
  return (
    <AppScreen
      backHref={`/loans/${loanId}`}
      subtitle={`Mã hợp đồng: ${contract.contractNumber || contract.id}`}
      title="Hợp đồng khoản vay"
    >
      <InfoCard>
        <ListRow
          icon={FileText}
          title="Trạng thái hợp đồng"
          value={isFinalized ? 'Đã xác lập (ACTIVE)' : 'Đang xử lý'}
        />
        <ListRow icon={CircleDollarSign} title="Số tiền vay" value={formatVnd(Number(contract.amount), locale)} />
        <ListRow icon={CircleDollarSign} title="Thời hạn cho vay" value={`${contract.termMonths} tháng`} />
        {contract.signedAt ? (
          <ListRow
            icon={FileText}
            title="Ngày ký đề nghị vay"
            value={formatLocaleDate(contract.signedAt, locale)}
          />
        ) : null}
      </InfoCard>
      <AppText color="mutedForeground" style={{ padding: 16, textAlign: 'center' }}>
        {isFinalized
          ? 'Hợp đồng khoản vay được xác lập tự động từ đề nghị vay đã ký và toàn bộ xác nhận của nhà đầu tư. Bạn không cần ký lại.'
          : 'Hợp đồng đang được hoàn tất bởi hệ thống.'}
      </AppText>
    </AppScreen>
  );
}
