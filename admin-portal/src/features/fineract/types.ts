export type FinancialResource =
  | "users"
  | "loan-products"
  | "savings-products"
  | "savings-accounts"
  | "charges";

export interface Client {
  id: string;
  accountNo?: string;
  externalId?: string;
  phoneNumber?: string;
  officeId?: number | null;
  status?: string | null;
}

export interface LoanProduct {
  id: number;
  name: string;
  shortName: string;
  currencyCode?: string;
  minPrincipal?: number;
  maxPrincipal?: number;
  status?: string;
}

export interface SavingsAccount {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}

export interface SavingsProduct {
  id: string;
  name: string;
  shortName?: string;
  currencyCode?: string;
  active?: boolean;
}

export interface Charge {
  id: string;
  name?: string;
  amount?: number;
  currencyCode?: string;
  active?: boolean;
  penalty?: boolean;
  chargeTimeType?: string;
  chargeCalculationType?: string;
}

export type FinancialResourceItem = Client | LoanProduct | SavingsProduct | SavingsAccount | Charge;
