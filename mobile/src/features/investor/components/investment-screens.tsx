import React from 'react';
import { AppScreen, EmptyState } from '@/components/finance/finance-ui';

export { PortfolioScreen } from './portfolio-screen';
export { InvestmentDetailScreen } from './investment-detail-screen';
export { InvestAmountScreen, InvestAmountScreen as InvestScreen } from './invest-amount';
export { InvestPreviewScreen } from './invest-preview';
export { InvestPaymentSourceScreen } from './invest-payment-source';

export { InvestConfirmationScreen, InvestConfirmationScreen as InvestmentConfirmationScreen } from './invest-confirmation';
export { InvestContractScreen } from './invest-contract-screen';

export function InvestmentSuccessScreen() {
  return (
    <AppScreen title="Đầu tư">
      <EmptyState
        message="Kiểm tra danh mục để xem trạng thái khoản đầu tư đã được API ghi nhận."
        title="Danh mục đầu tư"
      />
    </AppScreen>
  );
}
