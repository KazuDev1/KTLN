import React from 'react';
import { InvestAmountScreen } from '@/features/investor/components/invest-amount';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function InvestRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <InvestAmountScreen />
    </FinancialAccessGate>
  );
}
