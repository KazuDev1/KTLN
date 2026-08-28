export type Permission =
  | "SYSTEM_CONFIG_MANAGE"
  | "USER_CREATE"
  | "USER_MANAGE"
  | "USER_READ"
  | "USER_UPDATE"
  | "FINANCIAL_DATA_READ";

export type UserRole =
  | "ADMIN"
  | "EMPLOYEE";

export interface AuthUser {
  actorType: "STAFF";
  email: string;
  fullName: string;
  id: string;
  name?: string;
  permissions: Permission[];
  roles: UserRole[];
  status: "ACTIVE" | "DISABLED";
}

export interface AuthSession {
  accessToken: string;
  expiresIn?: number;
  refreshToken: string;
  user: AuthUser;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  actorType: "STAFF";
  expiresIn: number;
  refreshToken: string;
  user: AuthUser;
}

export interface ApiEnvelope<T> {
  data: T;
  success: true;
  timestamp: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string | string[];
    statusCode: number;
  };
  path?: string;
  success: false;
  timestamp: string;
}
