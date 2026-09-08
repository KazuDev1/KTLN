import { useAuthStore } from '@/features/auth/stores/auth.store';
import { NotificationsScreen } from '@/features/finance/components/notifications-screen';
import { TransactionsScreen } from '@/features/transactions/components/transactions-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function TransactionsRoute() {
  const role = useAuthStore((state) => state.currentUser?.role);

  return (
    <TabScreenTransition>
      {role === 'investor' ? <NotificationsScreen showBack={false} /> : <TransactionsScreen />}
    </TabScreenTransition>
  );
}
