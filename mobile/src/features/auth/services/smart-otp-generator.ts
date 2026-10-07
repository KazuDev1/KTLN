import * as OTPAuth from 'otpauth';
import {
  smartOtpStorage,
  type SmartOtpCredentialLocalData,
} from './smart-otp-storage';

/** Generates the current Smart OTP from the device-only credential. */
export function generateSmartOtp(credential: SmartOtpCredentialLocalData): string {
  const totp = new OTPAuth.TOTP({
    algorithm: credential.algorithm || 'SHA1',
    digits: credential.digits || 6,
    period: credential.period || 30,
    secret: OTPAuth.Secret.fromBase32(credential.secret),
  });

  return totp.generate();
}

/** Loads the device-only credential and generates its current Smart OTP. */
export async function generateCurrentSmartOtp(userId: string): Promise<string | null> {
  const credential = await smartOtpStorage.getSmartOtpSecret(userId);
  return credential ? generateSmartOtp(credential) : null;
}

/** Local preflight only; the action API remains authoritative and consumes the OTP. */
export async function validateDeviceSmartOtp(userId: string, token: string): Promise<boolean> {
  const credential = await smartOtpStorage.getSmartOtpSecret(userId);
  if (!credential) throw new Error('Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.');
  const totp = new OTPAuth.TOTP({
    algorithm: credential.algorithm || 'SHA1',
    digits: credential.digits || 6,
    period: credential.period || 30,
    secret: OTPAuth.Secret.fromBase32(credential.secret),
  });
  return /^\d{6}$/.test(token) && totp.validate({ token, window: 1 }) !== null;
}
