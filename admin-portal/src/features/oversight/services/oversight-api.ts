import { apiRequest } from "@/services/api-client";
import type {
  AutoInvestConfigListResponse,
  AutoInvestExecutionListResponse,
  AutoInvestExecutionQuery,
  AutoInvestQuery,
  ContractListResponse,
  ContractSigning,
  InvestmentListResponse,
  InvestorSettlementDetail,
  InvestorSettlementRequestItem,
  OversightQuery,
  PaymentListResponse,
  RoleCatalogResponse,
} from "../types";

function buildSuffix(query: Record<string, string | number | undefined> = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return params.toString() ? `?${params.toString()}` : "";
}

export function getStaffInvestments(token: string, query: OversightQuery = {}) {
  return apiRequest<InvestmentListResponse>(
    `/api/v1/staff/investments${buildSuffix({ ...query })}`,
    { accessToken: token },
  );
}

export function getStaffAutoInvestConfigs(token: string, query: AutoInvestQuery = {}) {
  return apiRequest<AutoInvestConfigListResponse>(
    `/api/v1/staff/auto-invest${buildSuffix({ ...query })}`,
    { accessToken: token },
  );
}

export function getStaffAutoInvestExecutions(token: string, query: AutoInvestExecutionQuery = {}) {
  return apiRequest<AutoInvestExecutionListResponse>(
    `/api/v1/staff/auto-invest/executions${buildSuffix({ ...query })}`,
    { accessToken: token },
  );
}

export function getStaffInvestorSettlementRequests(token: string, status?: string) {
  return apiRequest<InvestorSettlementRequestItem[]>(
    `/api/v1/staff/investor-settlement-requests${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    { accessToken: token },
  );
}

export function getStaffInvestorSettlementDetail(token: string, requestId: string) {
  return apiRequest<InvestorSettlementDetail>(
    `/api/v1/staff/investor-settlement-requests/${encodeURIComponent(requestId)}`,
    { accessToken: token },
  );
}

export function reconcileStaffInvestorSettlement(token: string, requestId: string, reason: string) {
  return apiRequest<InvestorSettlementDetail>(
    `/api/v1/staff/investor-settlement-requests/${encodeURIComponent(requestId)}/reconcile`,
    { accessToken: token, method: "POST", body: JSON.stringify({ reason: reason.trim() }) },
  );
}

export function getStaffContracts(token: string, query: OversightQuery = {}) {
  return apiRequest<ContractListResponse>(
    `/api/v1/staff/contracts${buildSuffix({ ...query })}`,
    { accessToken: token },
  );
}

export function getStaffSigning(token: string, loanId: string) {
  return apiRequest<ContractSigning | null>(
    `/api/v1/staff/contracts/signing/${encodeURIComponent(loanId)}`,
    { accessToken: token, cache: "no-store" },
  );
}

export function remindStaffSigning(token: string, loanId: string) {
  return apiRequest<{ sent: number }>(
    `/api/v1/staff/contracts/signing/${encodeURIComponent(loanId)}/remind`,
    { accessToken: token, method: "POST" },
  );
}

export function getStaffContractPdf(token: string, id: string) {
  return apiRequest(
    `/api/v1/staff/contracts/${encodeURIComponent(id)}/content`,
    { accessToken: token, cache: "no-store" },
    async (response) => {
      if (response.headers.get("Content-Type")?.split(";")[0] !== "application/pdf") {
        throw new Error("Expected a contract PDF");
      }
      return response.blob();
    },
  );
}

export function getStaffPayments(token: string, query: OversightQuery = {}) {
  return apiRequest<PaymentListResponse>(
    `/api/v1/staff/payments${buildSuffix({ ...query })}`,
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
