import { apiRequest } from "@/services/api-client";
import type {
  CreateStaffUserInput,
  StaffListResponse,
  StaffRole,
  StaffStatus,
  StaffUser,
} from "../types";

export function getStaffUsers(
  accessToken: string,
  query: { limit?: number; page?: number; search?: string } = {},
) {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(query.limit));
  if (query.search?.trim()) params.set("search", query.search.trim());
  const suffix = params.size ? `?${params.toString()}` : "";

  return apiRequest<StaffListResponse>(`/api/v1/staff/users${suffix}`, {
    accessToken,
    method: "GET",
  });
}

export function createStaffUser(accessToken: string, input: CreateStaffUserInput) {
  return apiRequest<StaffUser>("/api/v1/staff/users", {
    accessToken,
    body: JSON.stringify(input),
    method: "POST",
  });
}

export function updateStaffRole(accessToken: string, staffUserId: string, role: StaffRole) {
  return apiRequest<StaffUser>(`/api/v1/staff/users/${encodeURIComponent(staffUserId)}/role`, {
    accessToken,
    body: JSON.stringify({ role }),
    method: "PATCH",
  });
}

export function updateStaffStatus(
  accessToken: string,
  staffUserId: string,
  status: StaffStatus,
) {
  return apiRequest<StaffUser>(`/api/v1/staff/users/${encodeURIComponent(staffUserId)}/status`, {
    accessToken,
    body: JSON.stringify({ status }),
    method: "PATCH",
  });
}
