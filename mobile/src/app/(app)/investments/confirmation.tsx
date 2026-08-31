import React from 'react';
import { InvestConfirmationScreen } from '@/features/investor/components/invest-confirmation';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function InvestmentConfirmationRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <InvestConfirmationScreen />
    </FinancialAccessGate>
  );
}
