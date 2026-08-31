import React from 'react';
import { OrderMatchingScreen } from '@/features/investor/components/order-matching-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function OrdersRoute() {
  return (
    <TabScreenTransition>
      <OrderMatchingScreen />
    </TabScreenTransition>
  );
}
