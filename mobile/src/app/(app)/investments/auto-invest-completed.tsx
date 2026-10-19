import React from 'react';

import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { AutoInvestCompletedScreen } from '@/features/investor/auto-invest-completed-screen';

export default function AutoInvestCompletedRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <AutoInvestCompletedScreen />
    </FinancialAccessGate>
  );
}
