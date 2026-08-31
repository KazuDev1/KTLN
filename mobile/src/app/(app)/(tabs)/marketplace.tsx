import React from 'react';
import { InvestmentMarketplaceScreen } from '@/features/investor/components/investment-marketplace-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function MarketplaceRoute() {
  return (
    <TabScreenTransition>
      <InvestmentMarketplaceScreen />
    </TabScreenTransition>
  );
}
