import { EkycStatus } from '@/features/ekyc/types/ekyc.types';
import { FeaturePermissions, NextAction } from '@/features/auth/utils/access-policy';

export type RegistrationRole = 'BORROWER' | 'INVESTOR';
export type UserRole = 'borrower' | 'investor';

export type AuthUser = {
  id: string;
  phoneNumber: string;
  fullName: string;
  verificationStatus: 'pending' | 'verified';
  role: UserRole;
  ekycStatus: EkycStatus;
  nextAction?: NextAction;
  permissions?: FeaturePermissions;
  status?: string;
};

export type LoginInput = {
  phoneNumber: string;
  password: string;
  rememberMe: boolean;
};

export type PasswordResetInput = {
  otpCode: string;
  password: string;
  phoneNumber: string;
  resetRequestId: string;
};

export type RegisterInput = {
  acceptedTerms: boolean;
  fullName: string;
  otpCode: string;
  password: string;
  phoneNumber: string;
  role: RegistrationRole;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'INACTIVE_USER'
  | 'INVALID_OTP'
  | 'INVALID_PHONE_NUMBER'
  | 'VALIDATION_ERROR'
  | 'PASSWORD_RESET_UNAVAILABLE'
  | 'TEST_OTP_DISABLED'
  | 'PHONE_ALREADY_REGISTERED'
  | 'REGISTRATION_ALREADY_IN_PROGRESS'
  | 'OTP_EXPIRED'
  | 'OTP_RESEND_TOO_SOON'
  | 'OTP_SEND_RATE_LIMITED'
  | 'OTP_TOO_MANY_ATTEMPTS'
  | 'FIREBASE_AUTH_ERROR'
  | 'FIREBASE_CONFIGURATION_ERROR'
  | 'FIREBASE_NATIVE_MODULE_UNAVAILABLE'
  | 'FIREBASE_RECAPTCHA_ERROR'
  | 'FIREBASE_TOKEN_INVALID'
  | 'FIREBASE_UNAVAILABLE'
  | 'FIREBASE_VERIFICATION_REQUIRED'
  | 'FIREBASE_WEB_UNSUPPORTED'
  | 'NETWORK_ERROR'
  | 'REQUEST_TIMEOUT'
  | 'SERVER_ERROR'
  | 'UNEXPECTED_ERROR';

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode) {
    super(code);
    this.code = code;
  }
}
