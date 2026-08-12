import { MarketplaceScreen } from '@/features/finance/components/tab-screens';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function MarketplaceRoute() {
  return (
    <TabScreenTransition>
      <MarketplaceScreen />
    </TabScreenTransition>
  );
}
