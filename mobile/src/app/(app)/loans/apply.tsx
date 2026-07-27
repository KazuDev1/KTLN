import { LoanApplyScreen } from '@/features/finance/components/lending-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function LoanApplyRoute() { return <FinancialAccessGate permission="canBorrow"><LoanApplyScreen /></FinancialAccessGate>; }
