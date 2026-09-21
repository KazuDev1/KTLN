import * as OTPAuth from 'otpauth';

import { smartOtpStorage } from './smart-otp-storage';

export async function generateCurrentSmartOtp(userId: string): Promise<string | null> {
  const credential = await smartOtpStorage.getSmartOtpSecret(userId);
  if (!credential) return null;

  return new OTPAuth.TOTP({
    algorithm: credential.algorithm,
    digits: credential.digits,
    period: credential.period,
    secret: OTPAuth.Secret.fromBase32(credential.secret),
  }).generate();
}
