import { WithdrawScreen } from '@/features/finance/components/wallet-flow-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function WithdrawRoute() { return <FinancialAccessGate permission="canWithdraw"><WithdrawScreen /></FinancialAccessGate>; }
