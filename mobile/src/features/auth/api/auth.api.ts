import { AuthError, AuthSession, LoginInput, RegisterInput } from '@/features/auth/types/auth.types';
import { normalizePhoneNumber } from '@/features/auth/utils/normalize-phone-number';

const DEV_PHONE = '0399614016';
const DEV_PASSWORD = 'TestClient123@';

function wait(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function loginWithPassword(input: LoginInput): Promise<AuthSession> {
  await wait(550);

  const phoneNumber = normalizePhoneNumber(input.phoneNumber);

  if (phoneNumber === '0999999999') {
    throw new AuthError('NETWORK_ERROR');
  }

  if (phoneNumber === '0888888888') {
    throw new AuthError('INACTIVE_USER');
  }

  if (__DEV__ && phoneNumber === DEV_PHONE && input.password === DEV_PASSWORD) {
    return {
      accessToken: `dev-access-token-${Date.now()}`,
      refreshToken: `dev-refresh-token-${Date.now()}`,
      user: {
        id: 'dev-client-user',
        phoneNumber,
        displayName: 'Client Demo',
      },
    };
  }

  throw new AuthError('INVALID_CREDENTIALS');
}

export async function registerAccount(input: RegisterInput): Promise<void> {
  await wait(650);

  void normalizePhoneNumber(input.phoneNumber);
}
