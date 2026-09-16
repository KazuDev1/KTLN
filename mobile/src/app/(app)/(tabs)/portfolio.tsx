import { PortfolioScreen } from '@/features/investor/components/portfolio-screen';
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
