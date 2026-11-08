import { apiRequest } from "@/services/api-client";
export const workspaceRequest = <T>(
  path: string,
  method = "GET",
  body?: unknown,
) =>
  apiRequest<T>(`/api/v1/staff/workspace/${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
