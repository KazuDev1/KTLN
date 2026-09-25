import React from 'react';
import { AutoInvestScreen } from '@/features/investor/auto-invest-screen';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function AutoInvestRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <AutoInvestScreen />
    </FinancialAccessGate>
  );
}
