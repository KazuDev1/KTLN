import { secureTokenStorage } from '@/services/storage/secure-token-storage';

import {
  MOCK_AUTH_PASSWORD,
  MOCK_AUTH_PHONE_E164,
  MOCK_AUTH_USER,
  MOCK_OTP,
} from '@/features/auth/constants/mock-auth';
import { AuthError, AuthSession, AuthUser, LoginInput, RegisterInput } from '@/features/auth/types/auth.types';
import { normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

const OTP_TTL_MS = 5 * 60 * 1000;

type OtpPurpose = 'register' | 'reset';

type PendingOtp = {
  purpose: OtpPurpose;
  phoneNumber: string;
  expiresAt: number;
};

let loginPassword = MOCK_AUTH_PASSWORD;
let pendingRegistration: RegisterInput | null = null;
let pendingOtp: PendingOtp | null = null;
let verifiedResetPhone: string | null = null;

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createSession(user: AuthUser): AuthSession {
  const stamp = Date.now();

  return {
    accessToken: `dev-access-token-${stamp}`,
    refreshToken: `dev-refresh-token-${stamp}`,
    user,
  };
}

async function persistSession(session: AuthSession) {
  await secureTokenStorage.saveSession({
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    userJson: JSON.stringify(session.user),
  });
}

function makePendingOtp(phoneNumber: string, purpose: OtpPurpose) {
  pendingOtp = {
    purpose,
    phoneNumber,
    expiresAt: Date.now() + OTP_TTL_MS,
  };
}

export const authService = {
  async login(input: LoginInput): Promise<AuthSession> {
    await wait(550);

    const phoneNumber = normalizePhoneNumber(input.phoneNumber);

    if (phoneNumber === '+8499999999') {
      throw new AuthError('NETWORK_ERROR');
    }

    if (phoneNumber === '+8488888888') {
      throw new AuthError('INACTIVE_USER');
    }

    if (phoneNumber === MOCK_AUTH_PHONE_E164 && input.password === loginPassword) {
      const session = createSession(MOCK_AUTH_USER);
      await persistSession(session);
      return session;
    }

    throw new AuthError('INVALID_CREDENTIALS');
  },

  async register(input: RegisterInput): Promise<void> {
    await wait(650);

    const phoneNumber = normalizePhoneNumber(input.phoneNumber);

    pendingRegistration = {
      ...input,
      phoneNumber,
    };

    makePendingOtp(phoneNumber, 'register');
  },

  async requestPasswordReset(phoneNumber: string) {
    await wait(450);

    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    if (normalizedPhone !== MOCK_AUTH_PHONE_E164) {
      throw new AuthError('INVALID_CREDENTIALS');
    }

    verifiedResetPhone = null;
    makePendingOtp(normalizedPhone, 'reset');
  },

  async verifyOtp(phoneNumber: string, otp: string): Promise<AuthSession | null> {
    await wait(500);

    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    if (otp !== MOCK_OTP) {
      throw new AuthError('INVALID_OTP');
    }

    if (!pendingOtp) {
      throw new AuthError('INVALID_OTP');
    }

    if (pendingOtp.phoneNumber !== normalizedPhone) {
      throw new AuthError('INVALID_OTP');
    }

    if (Date.now() > pendingOtp.expiresAt) {
      pendingOtp = null;
      throw new AuthError('OTP_EXPIRED');
    }

    if (pendingOtp.purpose === 'register') {
      const registration = pendingRegistration;
      pendingRegistration = null;
      pendingOtp = null;

      const session = createSession({
        id: 'user-demo-001',
        fullName: registration?.fullName ?? MOCK_AUTH_USER.fullName,
        phoneNumber: registration?.phoneNumber ?? normalizedPhone,
        verificationStatus: 'verified',
        role: 'both',
        ekycStatus: 'not_started',
      });

      await persistSession(session);
      return session;
    }

    verifiedResetPhone = normalizedPhone;
    pendingOtp = null;
    return null;
  },

  async resetPassword(phoneNumber: string, newPassword: string) {
    await wait(500);

    const normalizedPhone = normalizePhoneNumber(phoneNumber);

    if (verifiedResetPhone !== normalizedPhone) {
      throw new AuthError('RESET_NOT_VERIFIED');
    }

    loginPassword = newPassword;
    verifiedResetPhone = null;
  },

  async restoreSession() {
    const [accessToken, refreshToken, userJson] = await Promise.all([
      secureTokenStorage.getAccessToken(),
      secureTokenStorage.getRefreshToken(),
      secureTokenStorage.getUserJson(),
    ]);

    if (!accessToken || !refreshToken || !userJson) {
      await secureTokenStorage.clearSession();
      return null;
    }

    try {
      const parsed = JSON.parse(userJson) as Partial<AuthUser>;

      if (!parsed.id || !parsed.phoneNumber || !parsed.fullName || !parsed.verificationStatus) {
        await secureTokenStorage.clearSession();
        return null;
      }

      if (accessToken.startsWith('dev-access-token-') && refreshToken.startsWith('dev-refresh-token-')) {
        return {
          accessToken,
          refreshToken,
          user: {
            id: parsed.id,
            phoneNumber: parsed.phoneNumber,
            fullName: parsed.fullName,
            verificationStatus: parsed.verificationStatus,
            role: parsed.role ?? 'both',
            ekycStatus: parsed.ekycStatus ?? 'not_started',
          },
        };
      }
    } catch {
      await secureTokenStorage.clearSession();
      return null;
    }

    return {
      accessToken,
      refreshToken,
      user: JSON.parse(userJson) as AuthUser,
    };
  },

  async logout() {
    await secureTokenStorage.clearSession();
  },

  async updateEkycStatus(status: AuthUser['ekycStatus']) {
    const session = await this.restoreSession();
    if (!session) {
      throw new AuthError('UNEXPECTED_ERROR');
    }

    const nextSession = {
      ...session,
      user: { ...session.user, ekycStatus: status },
    };

    await persistSession(nextSession);
    return nextSession;
  },
};
