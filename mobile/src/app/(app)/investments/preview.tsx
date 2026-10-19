import React from 'react';
import { InvestPreviewScreen } from '@/features/investor/invest-preview';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function InvestPreviewRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <InvestPreviewScreen />
    </FinancialAccessGate>
  );
}
