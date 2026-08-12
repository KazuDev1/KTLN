import * as SecureStore from 'expo-secure-store';

const SMART_OTP_KEY_PREFIX = 'smart_otp_credential_';
const LEGACY_SMART_OTP_KEY = 'smart_otp_credential';

export interface SmartOtpCredentialLocalData {
  activationId: string;
  secret: string;
  algorithm: string;
  digits: number;
  period: number;
}

export const smartOtpStorage = {
  async saveSmartOtpSecret(userId: string, data: SmartOtpCredentialLocalData): Promise<void> {
    await SecureStore.deleteItemAsync(LEGACY_SMART_OTP_KEY);
    await SecureStore.setItemAsync(storageKey(userId), JSON.stringify(data), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async getSmartOtpSecret(userId: string): Promise<SmartOtpCredentialLocalData | null> {
    try {
      const data = await SecureStore.getItemAsync(storageKey(userId));
      if (!data) return null;
      const credential = JSON.parse(data) as unknown;
      if (!isValidCredential(credential)) {
        await SecureStore.deleteItemAsync(storageKey(userId));
        return null;
      }
      return credential;
    } catch {
      return null;
    }
  },

  async removeSmartOtpSecret(userId: string): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(storageKey(userId)),
      SecureStore.deleteItemAsync(LEGACY_SMART_OTP_KEY),
    ]);
  },
};

function storageKey(userId: string): string {
  return `${SMART_OTP_KEY_PREFIX}${userId}`;
}

function isValidCredential(value: unknown): value is SmartOtpCredentialLocalData {
  if (!value || typeof value !== 'object') return false;
  const credential = value as Record<string, unknown>;
  return (
    typeof credential.activationId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(credential.activationId) &&
    typeof credential.secret === 'string' &&
    /^[A-Z2-7]+=*$/.test(credential.secret) &&
    (credential.algorithm === 'SHA1' || credential.algorithm === 'SHA256' || credential.algorithm === 'SHA512') &&
    credential.digits === 6 &&
    credential.period === 30
  );
}
