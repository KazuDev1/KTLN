import { DepositScreen } from '@/features/finance/components/wallet-flow-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function DepositRoute() { return <FinancialAccessGate permission="canDeposit"><DepositScreen /></FinancialAccessGate>; }
