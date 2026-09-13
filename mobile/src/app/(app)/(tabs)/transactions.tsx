import { NotificationsScreen } from '@/features/finance/components/notifications-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function TransactionsRoute() {
  return (
    <TabScreenTransition>
      <NotificationsScreen showBack={false} />
    </TabScreenTransition>
  );
}
