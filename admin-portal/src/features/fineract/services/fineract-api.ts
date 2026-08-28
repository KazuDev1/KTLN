import { apiRequest } from "@/services/api-client";
import type { FinancialResource, FinancialResourceItem } from "../types";

const resourcePaths = {
  charges: "/api/v1/staff/charges",
  "loan-products": "/api/v1/staff/loan-products",
  "savings-products": "/api/v1/staff/savings-products",
  "savings-accounts": "/api/v1/staff/savings-accounts",
  users: "/api/v1/staff/clients",
} as const;

export interface FinancialResourceResponse {
  data: FinancialResourceItem[];
  pagination: { page: number; size: number; total: number; totalPages: number };
}

export function getFineractResource(token: string, resource: FinancialResource, page = 1, size = 20) {
  return apiRequest<FinancialResourceResponse>(`${resourcePaths[resource]}?page=${page}&size=${size}`, { accessToken: token });
}

export function isFineractResource(value: string): value is FinancialResource {
  return value in resourcePaths;
}
