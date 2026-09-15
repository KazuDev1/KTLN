import { secureTokenStorage } from '@/services/storage/secure-token-storage';
import {
  clearPendingVerification,
  confirmPhoneVerification,
  sendPhoneVerification,
} from '@/features/auth/services/firebase-phone-auth';
import type { PhoneVerificationConfirmation } from '@/features/auth/services/firebase-phone-auth.types';
import {
  AuthError,
  AuthErrorCode,
  AuthSession,
  AuthUser,
  LoginInput,
  PasswordResetInput,
  RegisterInput,
} from '@/features/auth/types/auth.types';
import { isVietnamMobileNumber, normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

const REQUEST_TIMEOUT_MS = 15_000;
const AUTH_API_LOG_PREFIX = '[auth.api]';

type ApiEnvelope<T> = { data?: T; error?: { code?: string } | string; message?: string; success?: boolean };

type ApiCustomerRole = 'BORROWER' | 'INVESTOR';

type ApiUser = {
  ekycStatus: string;
  fullName: string;
  id: string;
  nextAction?: AuthUser['nextAction'];
  permissions?: AuthUser['permissions'];
  phoneNumber: string;
  role?: ApiCustomerRole;
  roles: ApiCustomerRole[];
  status?: string;
};

type ApiSession = {
  accessToken: string;
  refreshToken: string;
  user: ApiUser;
};

type FirebaseLoginResponse = ApiSession | {
  phoneNumber: string;
  registrationRequired: true;
};

export type FirebaseAuthenticationResult =
  | { phoneNumber: string; registrationRequired: true }
  | { registrationRequired: false; session: AuthSession };

function getApiBaseUrl() {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (!value) throw new AuthError('NETWORK_ERROR');
  return value;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  console.log(`${AUTH_API_LOG_PREFIX} request`, {
    body: sanitizeForLog(body),
    method: 'POST',
    path,
  });

  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as ApiEnvelope<T>;

    console.log(`${AUTH_API_LOG_PREFIX} response`, {
      body: sanitizeForLog(payload),
      method: 'POST',
      ok: response.ok,
      path,
      status: response.status,
    });

    if (!response.ok || payload.success === false) {
      const code = typeof payload.error === 'string' ? payload.error : payload.error?.code ?? 'SERVER_ERROR';
      throw new AuthError(code as AuthErrorCode);
    }

    return payload.data ?? payload as T;
  } catch (error) {
    if (error instanceof AuthError) throw error;
    console.log(`${AUTH_API_LOG_PREFIX} network error`, {
      error: error instanceof Error ? error.name : 'UnknownError',
      method: 'POST',
      path,
    });
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AuthError('REQUEST_TIMEOUT');
    }
    throw new AuthError('NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
  }
}

function sanitizeForLog(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((entry) => sanitizeForLog(entry));

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]): [string, unknown] => {
    const normalizedKey = key.toLowerCase();
    if (typeof entry === 'string' && normalizedKey.includes('phone')) return [key, maskPhoneNumber(entry)];
    if (
      typeof entry === 'string' &&
      ['code', 'otp', 'password', 'secret', 'token'].some((secretKey) => normalizedKey.includes(secretKey))
    ) return [key, maskSecret(entry)];
    return [key, sanitizeForLog(entry)];
  }));
}

function maskPhoneNumber(phoneNumber: string) {
  if (phoneNumber.length <= 8) return phoneNumber;
  return `${phoneNumber.slice(0, 5)}****${phoneNumber.slice(-3)}`;
}

function maskSecret(value: string) {
  if (value.length <= 8) return '****';
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

function validatePhoneNumber(phoneNumber: string) {
  if (phoneNumber.includes('@')) return phoneNumber.trim();
  if (!isVietnamMobileNumber(phoneNumber)) throw new AuthError('INVALID_PHONE_NUMBER');
  return normalizePhoneNumber(phoneNumber);
}

function toAuthSession(response: ApiSession): AuthSession {
  const roles = response.user.roles;
  const role = response.user.role === 'INVESTOR'
    || (!response.user.role && roles.includes('INVESTOR'))
    ? 'investor'
    : 'borrower';

  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    user: {
      ekycStatus: response.user.ekycStatus.toLowerCase() as AuthUser['ekycStatus'],
      fullName: response.user.fullName,
      id: response.user.id,
      nextAction: response.user.nextAction,
      permissions: response.user.permissions,
      phoneNumber: response.user.phoneNumber,
      role,
      status: response.user.status,
      verificationStatus: 'verified',
    },
  };
}

function toSessionPayload(session: AuthSession) {
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    userJson: JSON.stringify(session.user),
  };
}

function parseSessionPayload(payload: Awaited<ReturnType<typeof secureTokenStorage.getSession>>): AuthSession | null {
  if (!payload) return null;

  try {
    const user = JSON.parse(payload.userJson) as AuthUser;
    if (!user.id || !user.phoneNumber || !user.fullName || !user.verificationStatus) return null;
    return { accessToken: payload.accessToken, refreshToken: payload.refreshToken, user };
  } catch {
    return null;
  }
}

async function savePersistentSession(session: AuthSession) {
  await secureTokenStorage.persistSession(toSessionPayload(session));
}

async function saveRuntimeSession(session: AuthSession) {
  await secureTokenStorage.saveRuntimeSession(toSessionPayload(session));
}

async function updateStoredSession(session: AuthSession) {
  await secureTokenStorage.updateSession(toSessionPayload(session));
}

async function exchangeFirebaseIdToken(idToken: string): Promise<FirebaseAuthenticationResult> {
  const response = await post<FirebaseLoginResponse>('/api/v1/auth/firebase/login', { idToken });

  if ('registrationRequired' in response && response.registrationRequired) {
    return { phoneNumber: response.phoneNumber, registrationRequired: true };
  }

  const session = toAuthSession(response as ApiSession);
  await savePersistentSession(session);
  return { registrationRequired: false, session };
}

export const authService = {
  async sendPhoneVerification(phoneNumber: string): Promise<PhoneVerificationConfirmation> {
    const normalizedPhone = validatePhoneNumber(phoneNumber);
    console.log(`${AUTH_API_LOG_PREFIX} firebase phone verification requested`, { phoneNumber: maskPhoneNumber(normalizedPhone) });
    return sendPhoneVerification(normalizedPhone);
  },

  async resendPhoneVerification(phoneNumber: string): Promise<PhoneVerificationConfirmation> {
    return this.sendPhoneVerification(phoneNumber);
  },

  async sendRegistrationOtp(phoneNumber: string): Promise<void> {
    validatePhoneNumber(phoneNumber);
  },

  async confirmRegistrationOtp(code: string): Promise<void> {
    if (!/^\d{6}$/.test(code)) throw new AuthError('INVALID_OTP');
  },

  async confirmPhoneVerification(
    confirmation: PhoneVerificationConfirmation,
    code: string,
  ): Promise<{ idToken: string }> {
    if (!/^\d{6}$/.test(code)) throw new AuthError('INVALID_OTP');
    return { idToken: await confirmPhoneVerification(confirmation, code) };
  },

  async completeFirebaseAuthentication(idToken: string): Promise<FirebaseAuthenticationResult> {
    const result = await exchangeFirebaseIdToken(idToken);
    if (!result.registrationRequired) {
      await clearPendingVerification();
    }
    return result;
  },

  async completeRegistration(input: RegisterInput): Promise<void> {
    await post('/api/v1/auth/register', {
      acceptedPrivacyPolicy: input.acceptedTerms,
      acceptedTerms: input.acceptedTerms,
      confirmPassword: input.password,
      fullName: input.fullName,
      otpCode: input.otpCode,
      password: input.password,
      phoneNumber: input.phoneNumber,
      role: input.role,
    });
  },

  async login(input: LoginInput): Promise<AuthSession> {
    const response = await post<ApiSession>('/api/v1/auth/login', {
      password: input.password,
      phoneNumber: validatePhoneNumber(input.phoneNumber),
    });
    const session = toAuthSession(response);
    if (input.rememberMe) {
      await savePersistentSession(session);
    } else {
      await saveRuntimeSession(session);
    }
    return session;
  },

  async biometricLogin(input: { credential: string; deviceId: string }): Promise<AuthSession> {
    const response = await post<ApiSession>('/api/v1/auth/biometric/login', input);
    const session = toAuthSession(response);
    await savePersistentSession(session);
    return session;
  },

  async requestPasswordReset(phoneNumber: string): Promise<void> {
    await post('/api/v1/auth/password-reset/request', {
      phoneNumber: validatePhoneNumber(phoneNumber),
    });
  },

  async resetPassword(input: PasswordResetInput): Promise<void> {
    await post('/api/v1/auth/password-reset/confirm', {
      confirmPassword: input.password,
      otpCode: input.otpCode,
      password: input.password,
      phoneNumber: validatePhoneNumber(input.phoneNumber),
    });
  },

  async register(input: RegisterInput): Promise<void> {
    await this.completeRegistration(input);
  },

  async restoreSession() {
    const persistedPayload = await secureTokenStorage.loadPersistedSession();
    const storedSession = parseSessionPayload(persistedPayload);
    if (!storedSession) {
      await secureTokenStorage.clearSession();
      return null;
    }

    try {
      return await this.refreshStoredSession(storedSession);
    } catch (error) {
      if (
        error instanceof AuthError &&
        ['NETWORK_ERROR', 'REQUEST_TIMEOUT'].includes(error.code)
      ) {
        return storedSession;
      }
      await secureTokenStorage.clearSession();
      return null;
    }
  },

  async refreshStoredSession(storedSession?: AuthSession): Promise<AuthSession> {
    const currentSession = storedSession ?? parseSessionPayload(await secureTokenStorage.getSession());
    if (!currentSession) throw new AuthError('INVALID_CREDENTIALS');

    return this.refreshWithToken(currentSession.refreshToken);
  },

  async refreshWithToken(refreshToken: string): Promise<AuthSession> {
    const response = await post<ApiSession>('/api/v1/auth/refresh', { refreshToken });
    const session = toAuthSession(response);
    await updateStoredSession(session);
    return session;
  },

  async logout() {
    const refreshToken = await secureTokenStorage.getRefreshToken();
    try {
      if (refreshToken) {
        await post('/api/v1/auth/logout', { refreshToken });
      }
    } catch {
      // Local logout must still succeed if the backend is unavailable.
    } finally {
      await Promise.all([secureTokenStorage.clearSession(), clearPendingVerification()]);
    }
  },

  async updateEkycStatus(status: AuthUser['ekycStatus']) {
    const session = parseSessionPayload(await secureTokenStorage.getSession());
    if (!session) throw new AuthError('UNEXPECTED_ERROR');

    const nextSession = { ...session, user: { ...session.user, ekycStatus: status } };
    await updateStoredSession(nextSession);
    return nextSession;
  },
};
