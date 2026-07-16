import { loginWithPassword, registerAccount } from '@/features/auth/api/auth.api';
import { AuthSession, AuthUser, LoginInput, RegisterInput } from '@/features/auth/types/auth.types';
import { secureTokenStorage } from '@/services/storage/secure-token-storage';

function serializeUser(user: AuthUser) {
  return JSON.stringify(user);
}

function parseUser(value: string | null): AuthUser | null {
  if (!value) {
    return null;
  }

  try {
    const parsed = JSON.parse(value) as Partial<AuthUser>;
    if (parsed.id && parsed.phoneNumber && parsed.displayName) {
      return {
        id: parsed.id,
        phoneNumber: parsed.phoneNumber,
        displayName: parsed.displayName,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function isDevelopmentSession(accessToken: string, refreshToken: string) {
  return accessToken.startsWith('dev-access-token-') && refreshToken.startsWith('dev-refresh-token-');
}

export const authService = {
  async login(input: LoginInput): Promise<AuthSession> {
    const session = await loginWithPassword(input);
    await secureTokenStorage.saveSession({
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      userJson: serializeUser(session.user),
    });

    return session;
  },
  async register(input: RegisterInput): Promise<void> {
    await registerAccount(input);
  },
  async restoreSession() {
    const [accessToken, refreshToken, userJson] = await Promise.all([
      secureTokenStorage.getAccessToken(),
      secureTokenStorage.getRefreshToken(),
      secureTokenStorage.getUserJson(),
    ]);
    const user = parseUser(userJson);

    if (
      !accessToken ||
      !refreshToken ||
      !user ||
      isDevelopmentSession(accessToken, refreshToken)
    ) {
      await secureTokenStorage.clearSession();
      return null;
    }

    return { accessToken, refreshToken, user };
  },
  async logout() {
    await secureTokenStorage.clearSession();
  },
};
