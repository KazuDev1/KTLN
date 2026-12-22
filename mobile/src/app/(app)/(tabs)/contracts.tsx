import { ContractsScreen } from '@/features/finance/components/contracts-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function ContractsRoute() {
  return (
    <TabScreenTransition>
      <ContractsScreen />
    </TabScreenTransition>
  );
}
