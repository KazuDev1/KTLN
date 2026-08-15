import { apiRequest } from "@/services/api-client";
import type {
  BorrowerDetail,
  BorrowerListItem,
  BorrowerSummary,
  CustomerListResponse,
  CustomerQuery,
  InvestorDetail,
  InvestorListItem,
  InvestorSummary,
} from "../types";

function queryString(query: CustomerQuery) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  return params.toString();
}

export function getBorrowers(token: string, query: CustomerQuery) {
  const suffix = queryString(query);
  return apiRequest<CustomerListResponse<BorrowerListItem, BorrowerSummary>>(
    `/api/v1/staff/borrowers?${suffix}`,
    { accessToken: token },
  );
}

export function getBorrowerDetail(token: string, id: string) {
  return apiRequest<BorrowerDetail>(`/api/v1/staff/borrowers/${encodeURIComponent(id)}`, {
    accessToken: token,
  });
}

export function getInvestors(token: string, query: CustomerQuery) {
  const suffix = queryString(query);
  return apiRequest<CustomerListResponse<InvestorListItem, InvestorSummary>>(
    `/api/v1/staff/investors?${suffix}`,
    { accessToken: token },
  );
}

export function getInvestorDetail(token: string, id: string) {
  return apiRequest<InvestorDetail>(`/api/v1/staff/investors/${encodeURIComponent(id)}`, {
    accessToken: token,
  });
}
