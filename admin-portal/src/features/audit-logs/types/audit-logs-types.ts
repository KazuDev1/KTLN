export type AuditActorKind = "STAFF" | "USER" | "SYSTEM" | "UNKNOWN";

export interface AuditLogEntry {
  id: string;
  action: string;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  actorKind: AuditActorKind;
  targetType: string;
  targetId: string;
  result: string;
  correlationId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogSummary {
  totalEvents: number;
  successCount: number;
  failureCount: number;
  activeActors: number;
  todayCount: number;
}

export interface AuditLogListResponse {
  items: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: AuditLogSummary;
}

export interface AuditLogQuery {
  page?: number;
  limit?: number;
  search?: string;
  action?: string;
  targetType?: string;
  result?: string;
  fromDate?: string;
  toDate?: string;
  sortBy?: string;
  sortOrder?: string;
}
