import { apiRequest } from "@/services/api-client";
import type { AuthUser, LoginRequest, LoginResponse } from "@/types/auth";

export function loginAdmin(input: LoginRequest) {
  return apiRequest<LoginResponse>("/api/v1/auth/login", {
    body: JSON.stringify(input),
    method: "POST",
  });
}

export function refreshAdminSession(refreshToken: string) {
  return apiRequest<LoginResponse>("/api/v1/auth/refresh", {
    body: JSON.stringify({ refreshToken }),
    method: "POST",
  });
}

export function getCurrentUser(accessToken: string) {
  return apiRequest<AuthUser>("/api/v1/auth/me", {
    accessToken,
    method: "GET",
  });
}
