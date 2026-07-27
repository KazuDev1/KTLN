import type { PhoneVerificationConfirmation } from '@/features/auth/services/firebase-phone-auth.types';
import { AuthError } from '@/features/auth/types/auth.types';

function unsupported(): never {
  console.warn('[firebase.phone-auth]', {
    code: 'FIREBASE_WEB_UNSUPPORTED',
    platform: 'web',
  });
  throw new AuthError('FIREBASE_WEB_UNSUPPORTED');
}

export async function sendPhoneVerification(_phoneNumber: string): Promise<PhoneVerificationConfirmation> {
  return unsupported();
}

export async function confirmPhoneVerification(
  _confirmation: PhoneVerificationConfirmation,
  _code: string,
): Promise<string> {
  return unsupported();
}

export async function getFirebaseIdToken(): Promise<string> {
  return unsupported();
}

export async function clearPendingVerification() {
  // There is no native Firebase session on web to clear.
}
