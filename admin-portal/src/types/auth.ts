export type Permission =
  | "SYSTEM_CONFIG_MANAGE"
  | "USER_CREATE"
  | "USER_MANAGE"
  | "USER_READ"
  | "USER_UPDATE";

export type UserRole =
  | "ACCOUNTANT"
  | "ADMIN"
  | "COMPLIANCE_OFFICER"
  | "CUSTOMER_SUPPORT"
  | "EMPLOYEE"
  | "FINANCE_OFFICER"
  | "HR"
  | "LOAN_OFFICER"
  | "MANAGER"
  | "RISK_OFFICER"
  | "SUPER_ADMIN";

export interface AuthUser {
  email: string;
  id: string;
  name?: string;
  permissions: Permission[];
  roles: UserRole[];
  status?: "ACTIVE" | "INACTIVE" | "LOCKED";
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
