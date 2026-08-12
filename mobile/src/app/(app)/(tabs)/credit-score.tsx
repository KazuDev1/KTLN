import { CreditScoreScreen } from '@/features/credit-score/components/credit-score-screen';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function CreditScoreRoute() {
  return (
    <TabScreenTransition>
      <CreditScoreScreen />
    </TabScreenTransition>
  );
}
