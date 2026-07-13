import { BusinessStatus } from "@/config/status";

export type AuditSeverity = "low" | "medium" | "high" | "critical";

export type AuditActionType =
  | "create"
  | "update"
  | "delete"
  | "approve"
  | "reject"
  | "login"
  | "logout"
  | "assign"
  | "export"
  | "import"
  | "reset"
  | "unlock"
  | "lock"
  | "enable"
  | "disable";

export interface AuditChange {
  field: string;
  oldValue: string;
  newValue: string;
}

export interface RelatedResource {
  type: "user" | "loan" | "transaction" | "ekyc";
  id: string;
  name: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  administrator: string;
  userId: string;
  sessionId: string;
  module: string;
  action: string;
  actionType: AuditActionType;
  resource: string;
  severity: AuditSeverity;
  status: BusinessStatus;
  ipAddress: string;
  device: string;
  browser: string;
  os: string;
  location: string;
  duration: number;
  changes?: AuditChange[];
  requestPayload?: Record<string, unknown>;
  responsePayload?: Record<string, unknown>;
  timeline?: {
    requested: string;
    validated: string;
    executed: string;
    completed: string;
  };
  related?: RelatedResource[];
}
