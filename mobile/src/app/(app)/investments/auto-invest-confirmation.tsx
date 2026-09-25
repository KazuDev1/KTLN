import React from 'react';

import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { AutoInvestConfirmationScreen } from '@/features/investor/auto-invest-confirmation-screen';

export default function AutoInvestConfirmationRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <AutoInvestConfirmationScreen />
    </FinancialAccessGate>
  );
}
