import { apiRequest } from "@/services/api-client";

export interface Period {
  from: string;
  to: string;
  bucket: "day" | "week" | "month";
}
export interface Metric {
  id: string;
  label: string;
  value: string | null;
  unit: string;
  source: string;
  calculation: string;
  timeBasis: string;
  status: string;
  asOf: string;
  lastSyncedAt: string | null;
  lastEventAt: string | null;
  href?: string;
  population?: string;
  timestampField?: string | null;
  deduplication?: string;
  reversalTreatment?: string;
}
export interface Queue {
  items: {
    id: string;
    kind: string;
    targetId: string;
    amount: string | null;
    amountCurrency: string | null;
    amountBasis: string;
    status: string;
    occurredAt: string | null;
    ageHours: number | null;
    priority: number;
    href: string;
  }[];
  total: number;
  page: number;
  limit: number;
  aging: { _id: string; count: number }[];
  warnings: string[];
}
export interface LoanWatch {
  dueSoonCount: number | null;
  overdueCount: number | null;
  needsReviewCount: number;
  servicingAvailable: boolean;
  servicingLoanCount: number;
  freshServicingLoanCount: number;
  servicingAsOf: string | null;
  dueSoonWindowDays: number;
}
export interface Overview {
  asOf: string;
  metrics: Metric[];
  operations: { id: string; count: number; href: string; source?: string; timeBasis?: string }[];
  applications: Point[];
  userGrowth: Point[];
  lifecycle: { _id: string; count: number }[];
  risk: {
    bucket: string;
    count: number;
    defaulted: number;
    storedPrincipal: string | null;
    status: string;
    penaltyOutstanding: null;
  }[];
  loanWatch: LoanWatch | null;
  cashflow: Point[];
  fees: Point[];
  aiRisk: { _id: string; count: number }[];
  sections: Record<string, string>;
  warnings: string[];
}
export type Point = Record<string, string | number>;
const root = "/api/v1/staff/analytics";
export function params(values: Record<string, string | number | undefined>) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") result.set(key, String(value));
  return result.toString();
}
export const overview = (period: Period) =>
  apiRequest<Overview>(`${root}/overview?${params({ ...period })}`);
export const queue = (page: number, issueKind?: string) =>
  apiRequest<Queue>(`${root}/queue?${params({ page, limit: 10, issueKind })}`);
export const policies = () =>
  apiRequest<{
    asOf: string;
    versions: Record<string, unknown>[];
    snapshots: Record<string, unknown>[];
    warnings: string[];
  }>(`${root}/policies`);
