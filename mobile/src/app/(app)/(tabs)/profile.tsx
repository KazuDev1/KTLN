import { ProfileScreen } from '@/features/finance/components/account-screens';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function ProfileRoute() {
  return (
    <TabScreenTransition>
      <ProfileScreen />
    </TabScreenTransition>
  );
}
