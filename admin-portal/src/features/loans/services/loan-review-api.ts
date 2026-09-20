import { apiRequest } from "@/services/api-client";
import type {
  LoanReviewDetail,
  LoanReviewItem,
  LoanReviewListResponse,
  LoanReviewSummary,
} from "../types";

export interface LoanRiskSettings {
  autoApprovalThreshold: number;
  autoApprovalEnabled?: boolean;
  assistedReviewThreshold?: number | null;
  maxAutoApprovalAmount?: number | null;
}

export interface LoanDisbursementSettings {
  autoDisbursementEnabled: boolean;
  autoDisbursementThreshold: number;
}

export interface LoanReviewQuery {
  page?: number;
  limit?: number;
  status?: string;
  reviewScope?: "ALL" | "NEEDS_REVIEW" | "AUTO" | "ASSISTED" | "MANUAL";
  search?: string;
  aiRiskLevel?: string;
  creditRating?: string;
  loanProductId?: number;
  fromDate?: string;
  toDate?: string;
  sortBy?: string;
  sortOrder?: string;
}

export function getLoanReviews(token: string, query: LoanReviewQuery = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return apiRequest<LoanReviewListResponse>(`/api/v1/staff/loans/review${suffix}`, {
    accessToken: token,
  });
}

export function getLoanReviewDetail(token: string, id: string) {
  return apiRequest<LoanReviewDetail>(`/api/v1/staff/loans/${encodeURIComponent(id)}/review`, {
    accessToken: token,
  });
}

export function getLoanReviewSummary(token: string) {
  return apiRequest<LoanReviewSummary>("/api/v1/staff/loans/review/summary", {
    accessToken: token,
  });
}

export function getLoanRiskSettings(token: string) {
  return apiRequest<{ value: LoanRiskSettings }>(
    "/api/v1/staff/settings/loan-risk",
    { accessToken: token },
  );
}

export function saveLoanRiskSettings(
  token: string,
  value: LoanRiskSettings,
) {
  return apiRequest<{ value: LoanRiskSettings; autoApprovedCount: number }>(
    "/api/v1/staff/loans/auto-approval-settings",
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify({ value }),
    },
  );
}

export function getLoanDisbursementSettings(token: string) {
  return apiRequest<{ value: LoanDisbursementSettings }>(
    "/api/v1/staff/settings/disbursement",
    { accessToken: token },
  );
}

export function saveLoanDisbursementSettings(
  token: string,
  value: LoanDisbursementSettings,
) {
  return apiRequest<{ value: LoanDisbursementSettings }>(
    "/api/v1/staff/settings/disbursement",
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify({ value }),
    },
  );
}

export function requestLoanRiskAssessment(token: string, id: string) {
  return apiRequest<LoanReviewDetail>(
    `/api/v1/staff/loans/${encodeURIComponent(id)}/risk-assessment`,
    {
      method: "POST",
      accessToken: token,
    },
  );
}

export function approveLoanReview(token: string, id: string) {
  return apiRequest<LoanReviewItem>(`/api/v1/staff/loans/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    accessToken: token,
  });
}

export function rejectLoanReview(token: string, id: string, reason: string) {
  return apiRequest<LoanReviewItem>(`/api/v1/staff/loans/${encodeURIComponent(id)}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
    accessToken: token,
  });
}

export function openLoanFunding(token: string, id: string) {
  return apiRequest<LoanReviewItem>(`/api/v1/staff/loans/${encodeURIComponent(id)}/open-funding`, {
    method: "POST",
    accessToken: token,
  });
}

export function approveLoanDisbursement(token: string, id: string, reason: string) {
  return apiRequest<LoanReviewItem>(
    `/api/v1/staff/loans/${encodeURIComponent(id)}/approve-disbursement`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
}

export function retryLoanDisbursement(token: string, id: string, reason: string) {
  return apiRequest<LoanReviewItem>(
    `/api/v1/staff/loans/${encodeURIComponent(id)}/retry-disbursement`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
}

export function orchestrateFundedLoan(token: string, id: string, reason: string) {
  return apiRequest<LoanReviewItem>(
    `/api/v1/staff/investments/loans/${encodeURIComponent(id)}/financial-orchestration`,
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ reason: reason.trim() }),
    },
  );
}
