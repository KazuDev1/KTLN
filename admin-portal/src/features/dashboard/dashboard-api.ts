import { apiRequest } from "@/services/api-client";

export interface DashboardAttention {
  pendingReview: number;
  pendingEkyc: number;
  highRisk: number;
}

export interface DashboardSummary {
  totalBorrowers: number;
  totalInvestors: number;
  pendingReviewLoans: number;
  activeLoans: number;
  attention: DashboardAttention;
}

export function getDashboardSummary(token: string): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/api/v1/staff/dashboard/summary", {
    accessToken: token,
  });
}
