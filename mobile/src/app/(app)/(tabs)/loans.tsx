import { MyLoansScreen } from '@/features/finance/components/my-loans-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function LoansRoute() {
  return (
    <TabScreenTransition>
      <MyLoansScreen />
    </TabScreenTransition>
  );
}
