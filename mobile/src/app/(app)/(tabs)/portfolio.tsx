import { PortfolioScreen } from '@/features/finance/components/tab-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';

export default function PortfolioRoute() { return <FinancialAccessGate permission="canInvest"><PortfolioScreen /></FinancialAccessGate>; }
