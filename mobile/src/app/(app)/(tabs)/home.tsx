import { HomeScreen } from '@/features/finance/components/home-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function HomeRoute() {
  return (
    <TabScreenTransition>
      <HomeScreen />
    </TabScreenTransition>
  );
}
