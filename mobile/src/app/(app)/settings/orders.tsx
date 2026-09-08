import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
import { OrderMatchingScreen } from '@/features/investor/components/order-matching-screen';

export default function SettingsOrdersRoute() {
  return (
    <FinancialAccessGate permission="canInvest">
      <OrderMatchingScreen showBack />
    </FinancialAccessGate>
  );
}
