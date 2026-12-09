import { apiRequest } from "@/services/api-client";
import type { LoanProduct, SavingsAccount } from "../types";

export interface SavingsAccountsResponse {
  data: SavingsAccount[];
  pagination: { page: number; size: number; total: number; totalPages: number };
}

export interface LoanProductsResponse {
  data: LoanProduct[];
  pagination: { page: number; size: number; total: number; totalPages: number };
}

export function getSavingsAccounts(token: string, page = 1, size = 20) {
  return apiRequest<SavingsAccountsResponse>(
    `/api/v1/staff/savings-accounts?page=${page}&size=${size}`,
    { accessToken: token },
  );
}

export function getLoanProducts(token: string, page = 1, size = 50) {
  return apiRequest<LoanProductsResponse>(
    `/api/v1/staff/loan-products?page=${page}&size=${size}`,
    { accessToken: token },
  );
}
