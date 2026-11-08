import { apiRequest } from "@/services/api-client";
import type { SavingsAccount } from "../types";

export interface SavingsAccountsResponse {
  data: SavingsAccount[];
  pagination: { page: number; size: number; total: number; totalPages: number };
}

export function getSavingsAccounts(token: string, page = 1, size = 20) {
  return apiRequest<SavingsAccountsResponse>(
    `/api/v1/staff/savings-accounts?page=${page}&size=${size}`,
    { accessToken: token },
  );
}
