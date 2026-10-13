import { apiRequest } from "@/services/api-client";
export type Row = Record<string, unknown>;
export interface WorkspaceList {
  items: Row[];
  total: number;
  page: number;
  limit: number;
  asOf?: string;
  status?: string;
  runtimeStatus?: string;
  reason?: string;
  unreadCount?: number;
  truncated?: boolean;
  warnings?: string[];
}
export const workspaceRequest = <T>(
  path: string,
  method = "GET",
  body?: unknown,
) =>
  apiRequest<T>(`/api/v1/staff/workspace/${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
export { displayValue, rowHref } from "./workspace-model";
