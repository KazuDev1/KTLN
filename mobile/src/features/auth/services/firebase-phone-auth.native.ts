import type { PhoneVerificationConfirmation } from '@/features/auth/services/firebase-phone-auth.types';
import { AuthError } from '@/features/auth/types/auth.types';

function unavailableInExpoGo(): never {
  console.warn('[firebase.phone-auth]', {
    code: 'FIREBASE_NATIVE_MODULE_UNAVAILABLE',
    platform: 'expo-go',
  });
  throw new AuthError('FIREBASE_NATIVE_MODULE_UNAVAILABLE');
}

export async function sendPhoneVerification(
  _phoneNumber: string,
): Promise<PhoneVerificationConfirmation> {
  return unavailableInExpoGo();
}

export async function confirmPhoneVerification(
  _confirmation: PhoneVerificationConfirmation,
  _code: string,
): Promise<string> {
  return unavailableInExpoGo();
}

export async function getFirebaseIdToken(): Promise<string> {
  return unavailableInExpoGo();
}

export async function clearPendingVerification() {
  // Expo Go does not host the React Native Firebase native modules.
}
