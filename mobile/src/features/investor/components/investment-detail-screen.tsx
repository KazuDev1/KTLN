import React, { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState } from '@/components/finance/finance-ui';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

export function InvestmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const investment = resource.data?.find((item) => item.id === id);

  return (
    <AppScreen backHref="/portfolio" title="Chi tiết đầu tư">
      {resource.loading ? (
        <LoadingState />
      ) : resource.error ? (
        <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
      ) : investment ? (
        <InfoCard>
          <ListRow
            subtitle={investment.loan?.purpose ?? investment.loanId}
            title={formatVnd(Number(investment.amount))}
            value={investment.status}
          />
        </InfoCard>
      ) : (
        <EmptyState message="Khoản đầu tư không tồn tại." title="Không tìm thấy đầu tư" />
      )}
    </AppScreen>
  );
}
