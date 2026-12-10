import { apiRequest } from "@/services/api-client";
import type { LoanStatusGroup } from "../loan-status-group";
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

export interface LoanApprovalBatchPreview {
  policy: {
    autoApprovalEnabled: boolean;
    autoApprovalThreshold: number;
    maxAutoApprovalAmount: number | null;
    policyVersion: string;
  };
  hasMore: boolean;
  loans: Array<{
    id: string;
    referenceCode: string | null;
    amount: number | null;
    probabilityOfDefault: number;
  }>;
}

export function previewLoanApprovalBatch(token: string) {
  return apiRequest<LoanApprovalBatchPreview>("/api/v1/staff/loans/auto-approval-batch", {
    accessToken: token,
  });
}

export function approveLoanBatch(token: string, input: { loanIds: string[]; policyVersion: string }) {
  return apiRequest<{ approvedIds: string[]; skippedIds: string[]; failedIds: string[] }>(
    "/api/v1/staff/loans/auto-approval-batch",
    { method: "POST", accessToken: token, body: JSON.stringify(input) },
  );
}

export interface LoanReviewQuery {
  lifecycle?: "APPLICATION" | "PORTFOLIO";
  page?: number;
  limit?: number;
  status?: string;
  statusGroup?: LoanStatusGroup;
  repaymentStatus?: string;
  reviewReadyOnly?: string;
  overdueOnly?: string;
  servicingOverdueOnly?: string;
  upcomingDueOnly?: string;
  exactStatusOnly?: string;
  fundingDeadlineDays?: string;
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

export function requestLoanRiskAssessment(token: string, id: string) {
  return apiRequest<LoanReviewDetail>(
    `/api/v1/staff/loans/${encodeURIComponent(id)}/risk-assessment`,
    {
      method: "POST",
      accessToken: token,
    },
  );
}

export function regenerateLoanAiRecommendation(token: string, id: string) {
  return apiRequest<{
    loanId: string;
    aiRecommendation: string | null;
    source: "ai" | "gemini" | "fallback";
    providerCode?: string | null;
    providerName?: string | null;
    model?: string | null;
    configured: boolean;
    reason: string | null;
  }>(`/api/v1/staff/loans/${encodeURIComponent(id)}/ai-recommendation`, {
    method: "POST",
    accessToken: token,
  });
}

export function refreshPendingLoanAiRecommendations(
  token: string,
  options?: { limit?: number; force?: boolean },
) {
  return apiRequest<{
    configured: boolean;
    processed: number;
    updated: number;
    skipped: number;
    failed: number;
    quotaExceeded: boolean;
  }>("/api/v1/staff/loans/ai-recommendation/refresh-pending", {
    method: "POST",
    accessToken: token,
    body: JSON.stringify(options ?? {}),
  });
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
