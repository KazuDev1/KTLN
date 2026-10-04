import { apiRequest } from "@/services/api-client";
import type {
  ContractListResponse,
  InvestmentListResponse,
  InvestorExitDetail,
  InvestorExitRequestItem,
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

export function getStaffInvestorExits(token: string, status?: string) {
  return apiRequest<InvestorExitRequestItem[]>(
    `/api/v1/staff/investment-exits${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    { accessToken: token },
  );
}

export function getStaffInvestorExitDetail(token: string, exitRequestId: string) {
  return apiRequest<InvestorExitDetail>(
    `/api/v1/staff/investment-exits/${encodeURIComponent(exitRequestId)}`,
    { accessToken: token },
  );
}

export function reconcileStaffInvestorExit(token: string, exitRequestId: string, reason: string) {
  return apiRequest<unknown>(
    `/api/v1/staff/investment-exits/${encodeURIComponent(exitRequestId)}/reconcile`,
    { accessToken: token, method: "POST", body: JSON.stringify({ reason: reason.trim() }) },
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
