import React from 'react';
import { InvestPaymentSourceScreen } from '@/features/investor/components/invest-payment-source';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function InvestPaymentSourceRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <InvestPaymentSourceScreen />
    </FinancialAccessGate>
  );
}
