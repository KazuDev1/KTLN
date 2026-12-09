import type {
  FineractLoanProduct,
  FineractSavingsAccount,
} from '@integrations/integration.types';

export interface StaffSavingsAccountDto {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}

export interface StaffLoanProductChargeDto {
  id: number;
  name: string | null;
  amount: number;
  penalty: boolean;
  chargeTimeType: string | null;
  chargeCalculationType: string | null;
}

export interface StaffLoanProductDto {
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
  charges: StaffLoanProductChargeDto[];
  status: string;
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

export function mapStaffLoanProduct(
  product: FineractLoanProduct,
): StaffLoanProductDto {
  return {
    id: product.id,
    name: product.name,
    shortName: product.shortName,
    description: product.description ?? null,
    currencyCode: product.currency?.code ?? 'VND',
    principal: product.principal,
    minPrincipal: product.minPrincipal ?? null,
    maxPrincipal: product.maxPrincipal ?? null,
    numberOfRepayments: product.numberOfRepayments,
    minNumberOfRepayments: product.minNumberOfRepayments ?? null,
    maxNumberOfRepayments: product.maxNumberOfRepayments ?? null,
    repaymentEvery: product.repaymentEvery,
    repaymentFrequency: product.repaymentFrequencyType?.value ?? null,
    interestRatePerPeriod: product.interestRatePerPeriod,
    minInterestRatePerPeriod: product.minInterestRatePerPeriod,
    maxInterestRatePerPeriod: product.maxInterestRatePerPeriod,
    interestRateFrequency: product.interestRateFrequencyType?.value ?? null,
    amortizationType: product.amortizationType?.value ?? null,
    interestType: product.interestType?.value ?? null,
    interestCalculationPeriodType:
      product.interestCalculationPeriodType?.value ?? null,
    charges: (product.charges ?? []).map((charge) => ({
      id: charge.id,
      name: charge.name ?? null,
      amount: charge.amount ?? charge.amountOrPercentage ?? 0,
      penalty: Boolean(charge.penalty),
      chargeTimeType: charge.chargeTimeType?.value ?? null,
      chargeCalculationType: charge.chargeCalculationType?.value ?? null,
    })),
    status: product.status,
  };
}
