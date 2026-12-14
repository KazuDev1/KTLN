export type Permission =
  | "SUPPORT_MANAGE"
  | "SYSTEM_CONFIG_MANAGE"
  | "USER_CREATE"
  | "USER_MANAGE"
  | "USER_READ"
  | "EKYC_CITIZEN_ID_READ"
  | "EKYC_DECIDE"
  | "LOAN_DECIDE"
  | "USER_UPDATE"
  | "FINANCIAL_DATA_READ"
  | "DISBURSEMENT_APPROVE"
  | "DISBURSEMENT_RETRY"
  | "FINANCIAL_ORCHESTRATION"
  | "FUNDING_REFUND_RETRY"
  | "FUNDING_RETRY"
  | "INVESTMENT_REFUND"
  | "INVESTOR_RETURN_RECONCILE";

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
  user: AuthUser;
}

export interface LoginRequest {
  email: string;
  password: string;
  turnstileToken?: string;
}

export interface LoginResponse {
  accessToken: string;
  actorType: "STAFF";
  expiresIn: number;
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
