import { apiRequest } from "@/services/api-client";

export interface LoanTrendPoint {
  date: string;
  count: number;
}

export interface AiRiskPoint {
  riskLevel: string;
  count: number;
}

export interface LoanStatusPoint {
  status: string;
  count: number;
}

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
  loanTrend?: LoanTrendPoint[];
  aiRiskDistribution?: AiRiskPoint[];
  loanStatusDistribution?: LoanStatusPoint[];
}

export function getDashboardSummary(token: string): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/api/v1/staff/dashboard/summary", {
    accessToken: token,
  });
}
