export interface SavingsAccount {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}
