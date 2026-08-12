import { TransactionsScreen } from '@/features/transactions/components/transactions-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function TransactionsRoute() {
  return (
    <TabScreenTransition>
      <TransactionsScreen />
    </TabScreenTransition>
  );
}
