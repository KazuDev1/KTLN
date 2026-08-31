import { apiRequest } from "@/services/api-client";
import type { AuditLogListResponse, AuditLogQuery } from "../types/audit-logs-types";

export function getAuditLogs(token: string, query: AuditLogQuery = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== "") params.set(key, String(value));
  });
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return apiRequest<AuditLogListResponse>(`/api/v1/staff/audit-logs${suffix}`, {
    accessToken: token,
  });
}
