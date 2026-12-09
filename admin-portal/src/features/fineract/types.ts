export interface SavingsAccount {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}

export interface LoanProductCharge {
  id: number;
  name: string | null;
  amount: number;
  penalty: boolean;
  chargeTimeType: string | null;
  chargeCalculationType: string | null;
}

export interface LoanProduct {
  id: number;
  name: string;
  shortName: string;
  description: string | null;
  currencyCode: string;
  principal: number;
  minPrincipal: number | null;
  maxPrincipal: number | null;
  numberOfRepayments: number;
  minNumberOfRepayments: number | null;
  maxNumberOfRepayments: number | null;
  repaymentEvery: number;
  repaymentFrequency: string | null;
  interestRatePerPeriod: number;
  minInterestRatePerPeriod: number;
  maxInterestRatePerPeriod: number;
  interestRateFrequency: string | null;
  amortizationType: string | null;
  interestType: string | null;
  interestCalculationPeriodType: string | null;
  charges: LoanProductCharge[];
  status: string;
}
