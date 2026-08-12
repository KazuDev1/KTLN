import { PortfolioScreen } from '@/features/finance/components/tab-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { TabScreenTransition } from '@/components/ui/tab-screen-transition';

export default function PortfolioRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <TabScreenTransition>
        <PortfolioScreen />
      </TabScreenTransition>
    </FinancialAccessGate>
  );
}
