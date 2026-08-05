import { InvestmentConfirmationScreen } from '@/features/finance/components/investment-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function InvestmentConfirmationRoute() { return <FinancialAccessGate permission="canInvest"><InvestmentConfirmationScreen /></FinancialAccessGate>; }
