import { apiRequest } from "@/services/api-client";
import type { AuthUser, LoginRequest, LoginResponse } from "@/types/auth";

export async function loginAdmin(input: LoginRequest) {
  // Extract 'admin' from 'admin@gmail.com' for the development admin login endpoint
  const username = input.email.split("@")[0];
  const response = await apiRequest<Partial<LoginResponse>>("/api/v1/admin/auth/login", {
    body: JSON.stringify({ username, password: input.password }),
    method: "POST",
  });
  
  return {
    ...response,
    refreshToken: response.refreshToken || "dummy-dev-refresh-token",
    user: {
      ...response.user,
      email: response.user?.email || input.email,
    }
  } as LoginResponse;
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
