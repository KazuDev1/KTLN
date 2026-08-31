import React from 'react';
import { InvestContractScreen } from '@/features/investor/components/invest-contract-screen';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function InvestmentContractRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <InvestContractScreen />
    </FinancialAccessGate>
  );
}
