import { LinkedBankAccountScreen } from '@/features/finance/components/linked-bank-account-screen';

/**
 * Compatibility route exports. Money movement is not implemented; all legacy
 * wallet entry points now land on the linked simulated bank account screen.
 */
export function DepositScreen() {
  return <LinkedBankAccountScreen />;
}

export function WithdrawScreen() {
  return <LinkedBankAccountScreen />;
}

export function AddBankAccountScreen() {
  return <LinkedBankAccountScreen />;
}

