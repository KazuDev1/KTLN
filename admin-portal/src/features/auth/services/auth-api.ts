import { apiRequest } from "@/services/api-client";
import type { AuthUser, LoginRequest, LoginResponse } from "@/types/auth";

type StaffAuthResponse = Omit<LoginResponse, "user"> & {
  user: Omit<AuthUser, "actorType">;
};

function toStaffUser(user: StaffAuthResponse["user"]): AuthUser {
  return {
    ...user,
    actorType: "STAFF",
  };
}

function toLoginResponse(response: StaffAuthResponse): LoginResponse {
  return {
    ...response,
    actorType: "STAFF",
    user: toStaffUser(response.user),
  };
}

export async function loginAdmin(input: LoginRequest) {
  const response = await apiRequest<StaffAuthResponse>("/api/v1/staff/auth/login", {
    body: JSON.stringify(input),
    method: "POST",
  });

  return toLoginResponse(response);
}

export async function refreshAdminSession(refreshToken: string) {
  const response = await apiRequest<StaffAuthResponse>("/api/v1/staff/auth/refresh", {
    body: JSON.stringify({ refreshToken }),
    method: "POST",
  });
  return toLoginResponse(response);
}

export async function getCurrentUser(accessToken: string) {
  const response = await apiRequest<Omit<AuthUser, "actorType">>("/api/v1/staff/auth/me", {
    accessToken,
    method: "GET",
  });
  return toStaffUser(response);
}
