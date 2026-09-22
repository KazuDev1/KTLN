import { apiRequest } from "@/services/api-client";
import type {
  ContractListResponse,
  InvestmentListResponse,
  OversightQuery,
  PaymentListResponse,
  RoleCatalogResponse,
} from "../types";

function buildSuffix(query: OversightQuery = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return params.toString() ? `?${params.toString()}` : "";
}

export function getStaffInvestments(token: string, query: OversightQuery = {}) {
  return apiRequest<InvestmentListResponse>(
    `/api/v1/staff/investments${buildSuffix(query)}`,
    { accessToken: token },
  );
}

export function getStaffContracts(token: string, query: OversightQuery = {}) {
  return apiRequest<ContractListResponse>(
    `/api/v1/staff/contracts${buildSuffix(query)}`,
    { accessToken: token },
  );
}

export function getStaffPayments(token: string, query: OversightQuery = {}) {
  return apiRequest<PaymentListResponse>(
    `/api/v1/staff/payments${buildSuffix(query)}`,
    { accessToken: token },
  );
}

export function retryStaffInvestorReturn(token: string, paymentId: string, reason: string) {
  return apiRequest<PaymentItem>(
    `/api/v1/staff/payments/${encodeURIComponent(paymentId)}/retry-investor-return`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
}

export function reconcileStaffInvestorReturns(token: string, repaymentId: string, reason: string) {
  return apiRequest<PaymentItem>(
    `/api/v1/staff/payments/${encodeURIComponent(repaymentId)}/reconcile-investor-returns`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
}

export function getStaffRoleCatalog(token: string) {
  return apiRequest<RoleCatalogResponse>(`/api/v1/staff/roles`, {
    accessToken: token,
  });
}
