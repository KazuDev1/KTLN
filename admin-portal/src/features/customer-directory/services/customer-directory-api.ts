import { apiRequest } from "@/services/api-client";
import type {
  BorrowerDetail,
  BorrowerListItem,
  BorrowerSummary,
  BlockchainEvent,
  BlockchainEventPageResponse,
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

export interface BlockchainTimelineQuery {
  pageSize?: number;
  bookmark?: string;
  eventType?: string;
}

function blockchainQueryString(query?: BlockchainTimelineQuery) {
  const params = new URLSearchParams({ paginated: "true" });
  if (query?.pageSize) params.set("pageSize", String(query.pageSize));
  if (query?.bookmark) params.set("bookmark", query.bookmark);
  if (query?.eventType && query.eventType !== "ALL") params.set("eventType", query.eventType);
  return params.toString();
}

export function getBorrowerBlockchainEvents(token: string, id: string, query?: BlockchainTimelineQuery) {
  const suffix = blockchainQueryString(query);
  return apiRequest<BlockchainEventPageResponse | BlockchainEvent[]>(
    `/api/v1/staff/borrowers/${encodeURIComponent(id)}/blockchain-events?${suffix}`,
    { accessToken: token },
  );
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

export function getInvestorBlockchainEvents(token: string, id: string, query?: BlockchainTimelineQuery) {
  const suffix = blockchainQueryString(query);
  return apiRequest<BlockchainEventPageResponse | BlockchainEvent[]>(
    `/api/v1/staff/investors/${encodeURIComponent(id)}/blockchain-events?${suffix}`,
    { accessToken: token },
  );
}
