import { AddBankAccountScreen } from '@/features/finance/components/wallet-flow-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function AddBankAccountRoute() { return <FinancialAccessGate permission="canLinkBank"><AddBankAccountScreen /></FinancialAccessGate>; }
