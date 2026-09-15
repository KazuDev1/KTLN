import React from 'react';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { InvestmentOrdersScreen } from '@/features/investor/components/investment-orders-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function OrdersRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <TabScreenTransition>
        <InvestmentOrdersScreen />
      </TabScreenTransition>
    </FinancialAccessGate>
  );
}
