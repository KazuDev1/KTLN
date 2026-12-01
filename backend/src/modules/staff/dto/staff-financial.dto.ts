import type { FineractSavingsAccount } from '@integrations/integration.types';

export interface StaffSavingsAccountDto {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}

export function mapStaffSavingsAccount(
  account: FineractSavingsAccount,
): StaffSavingsAccountDto {
  return {
    accountNo: account.accountNo ?? null,
    availableBalance: account.availableBalance,
    clientId: account.clientId,
    currencyCode: account.currencyCode,
    id: account.id,
    productId: account.productId,
    status: account.status,
  };
}
