import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

import { authService } from '@/features/auth/services/auth.service';
import { AuthSession } from '@/features/auth/types/auth.types';

const BIOMETRIC_LOGIN_ENABLED_KEY = 'p2p_biometric_login_enabled';
const BIOMETRIC_REFRESH_TOKEN_KEY = 'p2p_biometric_refresh_token';

export type BiometricLoginStatus = {
  available: boolean;
  enabled: boolean;
};

export const biometricAuth = {
  async getStatus(): Promise<BiometricLoginStatus> {
    const [enabled, hasHardware, enrolled] = await Promise.all([
      SecureStore.getItemAsync(BIOMETRIC_LOGIN_ENABLED_KEY),
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return {
      available: hasHardware && enrolled,
      enabled: enabled === 'true' && hasHardware && enrolled,
    };
  },

  async authenticate(promptMessage = 'Xác thực để đăng nhập P2P Lending'): Promise<boolean> {
    const status = await this.getStatus();
    if (!status.available) return false;
    const result = await LocalAuthentication.authenticateAsync({
      biometricsSecurityLevel: 'strong',
      cancelLabel: 'Hủy',
      disableDeviceFallback: true,
      promptMessage,
    });
    return result.success;
  },

  async enable(session: AuthSession): Promise<boolean> {
    const authenticated = await this.authenticate('Xác thực để bật đăng nhập sinh trắc học');
    if (!authenticated) return false;
    await Promise.all([
      SecureStore.setItemAsync(BIOMETRIC_LOGIN_ENABLED_KEY, 'true', {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
      SecureStore.setItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY, session.refreshToken, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      }),
    ]);
    return true;
  },

  async login(): Promise<AuthSession | null> {
    if (!(await this.authenticate())) return null;
    const refreshToken = await SecureStore.getItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      await this.disable();
      return null;
    }
    try {
      const session = await authService.refreshWithToken(refreshToken);
      await SecureStore.setItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY, session.refreshToken, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      return session;
    } catch {
      await this.disable();
      return null;
    }
  },

  async disable(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(BIOMETRIC_LOGIN_ENABLED_KEY),
      SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY),
    ]);
  },
};
