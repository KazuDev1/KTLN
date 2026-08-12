import { HomeDashboardScreen } from '@/features/finance/components/tab-screens';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function HomeRoute() {
  return (
    <TabScreenTransition>
      <HomeDashboardScreen />
    </TabScreenTransition>
  );
}
