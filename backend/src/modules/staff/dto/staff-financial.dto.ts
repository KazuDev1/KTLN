import type {
  FineractCharge,
  FineractClient,
  FineractLoanProduct,
  FineractSavingsAccount,
  FineractSavingsProduct,
} from '@integrations/integration.types';

export interface StaffClientDto {
  id: string;
  accountNo?: string | null;
  externalId?: string;
  phoneNumber?: string;
  officeId?: number | null;
  status?: string | null;
}

export interface StaffLoanProductDto {
  principal?: number;
  numberOfRepayments?: number;
  minNumberOfRepayments?: number;
  maxNumberOfRepayments?: number;
  repaymentEvery?: number;
  repaymentFrequency?: string;
  interestRatePerPeriod?: number;
  minInterestRatePerPeriod?: number;
  maxInterestRatePerPeriod?: number;
  interestRateFrequency?: string;
  interestType?: string;
  amortizationType?: string;
  id: number;
  name: string;
  shortName: string;
  currencyCode?: string;
  minPrincipal?: number;
  maxPrincipal?: number;
  status?: string;
}

export interface StaffSavingsAccountDto {
  id: string;
  accountNo?: string | null;
  clientId?: string;
  productId: string;
  currencyCode?: string | null;
  status?: string | null;
  availableBalance?: number;
}

export interface StaffSavingsProductDto {
  id: string;
  name: string;
  shortName?: string;
  currencyCode?: string;
  active?: boolean;
}

export interface StaffChargeDto {
  id: string;
  name?: string;
  amount?: number;
  currencyCode?: string;
  active?: boolean;
  penalty?: boolean;
  chargeTimeType?: string;
  chargeCalculationType?: string;
}

export function mapStaffClient(client: FineractClient): StaffClientDto {
  return {
    accountNo: maskAccountNumber(client.accountNo),
    externalId: client.externalId,
    id: client.id,
    officeId: client.officeId,
    phoneNumber: client.phoneNumber,
    status: client.status,
  };
}

export function mapStaffLoanProduct(
  product: FineractLoanProduct,
): StaffLoanProductDto {
  return {
    currencyCode: product.currency?.code,
    principal: product.principal,
    numberOfRepayments: product.numberOfRepayments,
    minNumberOfRepayments: product.minNumberOfRepayments,
    maxNumberOfRepayments: product.maxNumberOfRepayments,
    repaymentEvery: product.repaymentEvery,
    repaymentFrequency: product.repaymentFrequencyType?.value,
    interestRatePerPeriod: product.interestRatePerPeriod,
    minInterestRatePerPeriod: product.minInterestRatePerPeriod,
    maxInterestRatePerPeriod: product.maxInterestRatePerPeriod,
    interestRateFrequency: product.interestRateFrequencyType?.value,
    interestType: product.interestType?.value,
    amortizationType: product.amortizationType?.value,
    id: product.id,
    maxPrincipal: product.maxPrincipal,
    minPrincipal: product.minPrincipal,
    name: product.name,
    shortName: product.shortName,
    status: product.status,
  };
}

export function mapStaffSavingsAccount(
  account: FineractSavingsAccount,
): StaffSavingsAccountDto {
  return {
    accountNo: maskAccountNumber(account.accountNo),
    availableBalance: account.availableBalance,
    clientId: account.clientId,
    currencyCode: account.currencyCode,
    id: account.id,
    productId: account.productId,
    status: account.status,
  };
}

export function mapStaffSavingsProduct(
  product: FineractSavingsProduct,
): StaffSavingsProductDto {
  return {
    active: product.active,
    currencyCode: product.currencyCode,
    id: product.id,
    name: product.name,
    shortName: product.shortName,
  };
}

export function mapStaffCharge(charge: FineractCharge): StaffChargeDto {
  return { ...charge };
}

function maskAccountNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${'*'.repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
}
