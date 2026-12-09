import { ProfileScreen } from '@/features/finance/components/profile-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function ProfileRoute() {
  return (
    <TabScreenTransition>
      <ProfileScreen />
    </TabScreenTransition>
  );
}
