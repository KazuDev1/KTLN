import { InvestScreen } from '@/features/finance/components/investment-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function InvestRoute() { return <FinancialAccessGate permission="canInvest"><InvestScreen /></FinancialAccessGate>; }
