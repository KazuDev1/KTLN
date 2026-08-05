import * as Device from 'expo-device';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { authService } from '@/features/auth/api/auth.api';
import { AuthSession } from '@/features/auth/types/auth.types';

const BIOMETRIC_ENABLED_KEY = 'p2p_biometric_enabled';
const BIOMETRIC_CREDENTIAL_KEY = 'p2p_biometric_credential';
const BIOMETRIC_DEVICE_ID_KEY = 'p2p_biometric_device_id';

export type BiometricLoginStatus = {
  available: boolean;
  enabled: boolean;
};

export const biometricAuth = {
  async getStatus(): Promise<BiometricLoginStatus> {
    const [enabled, hasHardware, enrolled, credential] = await Promise.all([
      SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY),
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      SecureStore.getItemAsync(BIOMETRIC_CREDENTIAL_KEY),
    ]);
    return {
      available: hasHardware && enrolled,
      enabled: enabled === 'true' && hasHardware && enrolled && !!credential,
    };
  },

  async authenticate(promptMessage = 'Xác thực sinh trắc học'): Promise<boolean> {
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

  async getOrCreateDeviceId(): Promise<string> {
    const existing = await SecureStore.getItemAsync(BIOMETRIC_DEVICE_ID_KEY);
    if (existing) return existing;
    
    const newDeviceId = Date.now().toString(36) + Math.random().toString(36).substring(2);
    await SecureStore.setItemAsync(BIOMETRIC_DEVICE_ID_KEY, newDeviceId, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    });
    return newDeviceId;
  },

  async enroll(): Promise<boolean> {
    const authenticated = await this.authenticate('Xác thực để bật đăng nhập sinh trắc học');
    if (!authenticated) return false;

    try {
      const deviceId = await this.getOrCreateDeviceId();
      const deviceName = Device.modelName ?? undefined;
      const platform = Platform.OS;

      const { biometricCredential } = await accountSecurityApi.enrollBiometric({
        deviceId,
        deviceName,
        platform,
      });

      await Promise.all([
        SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'true', {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
        SecureStore.setItemAsync(BIOMETRIC_CREDENTIAL_KEY, biometricCredential, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        }),
      ]);
      return true;
    } catch (error) {
      console.error('Failed to enroll biometric', error);
      return false;
    }
  },

  async login(): Promise<AuthSession | null> {
    const authenticated = await this.authenticate('Xác thực để đăng nhập P2P Lending');
    if (!authenticated) return null;

    const [credential, deviceId] = await Promise.all([
      SecureStore.getItemAsync(BIOMETRIC_CREDENTIAL_KEY),
      SecureStore.getItemAsync(BIOMETRIC_DEVICE_ID_KEY),
    ]);

    if (!credential || !deviceId) {
      await this.disable();
      return null;
    }

    try {
      return await authService.biometricLogin({ credential, deviceId });
    } catch (error) {
      // If server rejects (401), we assume credential revoked or expired. Disable locally.
      await this.disable();
      return null;
    }
  },

  async revoke(): Promise<void> {
    try {
      const deviceId = await SecureStore.getItemAsync(BIOMETRIC_DEVICE_ID_KEY);
      if (deviceId) {
        await accountSecurityApi.revokeBiometric({ deviceId });
      }
    } catch (error) {
      console.error('Failed to revoke biometric on server', error);
      // Proceed to disable locally even if server call fails
    } finally {
      await this.disable();
    }
  },

  async disable(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(BIOMETRIC_ENABLED_KEY),
      SecureStore.deleteItemAsync(BIOMETRIC_CREDENTIAL_KEY),
    ]);
  },
};
