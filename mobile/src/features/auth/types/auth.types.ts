export type AuthUser = {
  id: string;
  phoneNumber: string;
  fullName: string;
  verificationStatus: 'pending' | 'verified';
};

export type LoginInput = {
  phoneNumber: string;
  password: string;
};

export type RegisterInput = {
  fullName: string;
  phoneNumber: string;
  password: string;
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
  | 'OTP_EXPIRED'
  | 'RESET_NOT_VERIFIED'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR'
  | 'UNEXPECTED_ERROR';

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode) {
    super(code);
    this.code = code;
  }
}
