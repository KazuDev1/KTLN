import { apiRequest, getApiBaseUrl } from "@/services/api-client";
import { localizeCsv } from "./localize-csv";
import { getAuthSession } from "@/features/auth/services/auth-session";
import { refreshStaffSession } from "@/features/auth/services/refresh-manager";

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
export interface Overview {
  asOf: string;
  metrics: Metric[];
  operations: { id: string; count: number; href: string; source?: string; timeBasis?: string }[];
  applications: Point[];
  lifecycle: { _id: string; count: number }[];
  risk: {
    bucket: string;
    count: number;
    defaulted: number;
    storedPrincipal: string;
  }[];
  cashflow: Point[];
  fees: Point[];
  aiRisk: { _id: string; count: number }[];
  sections: Record<string, string>;
  activity: {
    id: string;
    action: string;
    actorUserId?: string;
    targetId?: string;
    targetType?: string;
    result: string;
    createdAt: string;
    href: string;
  }[];
  warnings: string[];
}
export type Point = Record<string, string | number>;
export interface Report {
  kind: string;
  items: Record<string, unknown>[];
  columns: string[];
  total: number;
  page: number;
  limit: number;
  source: string;
  asOf: string;
  timezone: string;
  timeBasis: string;
  warnings: string[];
}
export interface Jobs {
  acceptanceMode?: "off" | "read-only" | "test-metadata";
  workerStartupEnabled?: boolean;
  asOf: string;
  warnings: string[];
  jobs: {
    name: string;
    description: string;
    status: string;
    enabled: boolean | null;
    running: boolean | null;
    lastStarted: string | null;
    lastSuccess: string | null;
    lastFailure: string | null;
    recentHistory: {
      id: string;
      status: string;
      startedAt: string;
      durationMs: number;
      safeErrorCode: string | null;
    }[];
  }[];
}
const root = "/api/v1/staff/analytics";
export function params(values: Record<string, string | number | undefined>) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) result.set(key, String(value));
  return result.toString();
}
export const overview = (period: Period) =>
  apiRequest<Overview>(`${root}/overview?${params({ ...period })}`);
export const queue = (page: number, issueKind?: string) =>
  apiRequest<Queue>(`${root}/queue?${params({ page, limit: 10, issueKind })}`);
export const report = (kind: string, period: Period, page = 1, limit = 20) =>
  apiRequest<Report>(
    `${root}/reports/${encodeURIComponent(kind)}?${params({ ...period, page, limit })}`,
  );
export const jobs = () => apiRequest<Jobs>(`${root}/jobs`);
export const policies = () =>
  apiRequest<{
    asOf: string;
    versions: Record<string, unknown>[];
    snapshots: Record<string, unknown>[];
    warnings: string[];
  }>(`${root}/policies`);
export async function exportCsv(kind: string, period: Period) {
  const url = `${getApiBaseUrl()}${root}/reports/${encodeURIComponent(kind)}/export?${params({ ...period })}`;
  const request = (token?: string) =>
    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
      cache: "no-store",
    });
  let response = await request(getAuthSession()?.accessToken);
  if (response.status === 401) {
    const session = await refreshStaffSession();
    if (session) response = await request(session.accessToken);
  }
  if (!response.ok)
    throw new Error(
      `Xuất dữ liệu thất bại (${response.status}); thu hẹp khoảng ngày nếu vượt 50.000 dòng.`,
    );
  const text = await response.text();
  download(new Blob([localizeCsv(text, kind)], { type: "text/csv;charset=utf-8" }), `${kind}-${period.from}-${period.to}.csv`);
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
