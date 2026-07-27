import { WalletOverviewScreen } from '@/features/finance/components/account-screens';
import { FinancialAccessGate } from '@/features/ekyc/components/verification-access';
export default function WalletRoute() { return <FinancialAccessGate permission="canCreateWallet"><WalletOverviewScreen /></FinancialAccessGate>; }
