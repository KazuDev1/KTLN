import React from 'react';

import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { AutoInvestSetupScreen } from '@/features/investor/auto-invest-setup-screen';

export default function AutoInvestSetupRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <AutoInvestSetupScreen />
    </FinancialAccessGate>
  );
}
