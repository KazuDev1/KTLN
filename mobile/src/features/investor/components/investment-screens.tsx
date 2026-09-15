import React from 'react';
import { AppScreen, EmptyState } from '@/components/finance/finance-ui';
import { useI18n } from '@/i18n/i18n-provider';

export { PortfolioScreen } from './portfolio-screen';
export { InvestmentDetailScreen } from './investment-detail-screen';
export { InvestAmountScreen, InvestAmountScreen as InvestScreen } from './invest-amount';
export { InvestPreviewScreen } from './invest-preview';
export { InvestPaymentSourceScreen } from './invest-payment-source';

export { InvestConfirmationScreen, InvestConfirmationScreen as InvestmentConfirmationScreen } from './invest-confirmation';
export { InvestContractScreen } from './invest-contract-screen';

export function InvestmentSuccessScreen() {
  const { t } = useI18n();

  return (
    <AppScreen title={t('ui.investor.investment')}>
      <EmptyState
        message={t('ui.investor.investmentSuccessMessage')}
        title={t('ui.investor.portfolio')}
      />
    </AppScreen>
  );
}
