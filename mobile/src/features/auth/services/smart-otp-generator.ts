import * as OTPAuth from 'otpauth';
import type { SmartOtpCredentialLocalData } from './smart-otp-storage';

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
