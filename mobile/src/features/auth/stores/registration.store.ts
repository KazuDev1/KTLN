import { create } from 'zustand';
import type { PhoneVerificationConfirmation } from '@/features/auth/services/firebase-phone-auth.types';
import type { RegisterInput } from '@/features/auth/types/auth.types';

export type RegistrationDraft = Omit<RegisterInput, 'otpCode'>;

export type PostRegistrationPrefill = {
  phoneNumber: string;
  password: string;
};

type RegistrationState = {
  phoneNumber: string | null;
  registrationDraft: RegistrationDraft | null;
  postRegistrationPrefill: PostRegistrationPrefill | null;
  verifiedOtpCode: string | null;
  pendingConfirmation: PhoneVerificationConfirmation | null;
  otpSent: boolean;
  verified: boolean;
  countdown: number;
  loading: boolean;
  error: string | null;
  setPhoneNumber: (phoneNumber: string) => void;
  setRegistrationDraft: (draft: RegistrationDraft) => void;
  markOtpSent: (resendAfter: number) => void;
  setCountdown: (countdown: number) => void;
  setOtpLoading: (loading: boolean) => void;
  setOtpError: (error: string | null) => void;
  markOtpVerified: (otpCode: string) => void;
  setPendingConfirmation: (confirmation: PhoneVerificationConfirmation | null) => void;
  completeRegistrationHandoff: (credentials: { phoneNumber: string; password: string }) => void;
  clearPostRegistrationPrefill: () => void;
  clear: () => void;
};

// This state is deliberately in-memory: verification tokens must not survive an app restart.
export const useRegistrationStore = create<RegistrationState>((set) => ({
  phoneNumber: null,
  registrationDraft: null,
  postRegistrationPrefill: null,
  verifiedOtpCode: null,
  pendingConfirmation: null,
  otpSent: false,
  verified: false,
  countdown: 0,
  loading: false,
  error: null,
  setPhoneNumber: (phoneNumber) => set({
    phoneNumber,
    verifiedOtpCode: null,
    pendingConfirmation: null,
    otpSent: false,
    verified: false,
    countdown: 0,
    error: null,
  }),
  setRegistrationDraft: (registrationDraft) => set({ registrationDraft }),
  markOtpSent: (resendAfter) => set({
    verifiedOtpCode: null,
    otpSent: true,
    verified: false,
    countdown: Math.max(0, resendAfter),
    loading: false,
    error: null,
  }),
  setCountdown: (countdown) => set({ countdown: Math.max(0, countdown) }),
  setOtpLoading: (loading) => set({ loading }),
  setOtpError: (error) => set({ error, loading: false }),
  markOtpVerified: (verifiedOtpCode) => set({
    verifiedOtpCode,
    verified: true,
    loading: false,
    error: null,
  }),
  setPendingConfirmation: (pendingConfirmation) => set({ pendingConfirmation }),
  completeRegistrationHandoff: (credentials) => set({
    phoneNumber: null,
    registrationDraft: null,
    verifiedOtpCode: null,
    pendingConfirmation: null,
    otpSent: false,
    verified: false,
    countdown: 0,
    loading: false,
    error: null,
    postRegistrationPrefill: {
      phoneNumber: credentials.phoneNumber,
      password: credentials.password,
    },
  }),
  clearPostRegistrationPrefill: () => set({ postRegistrationPrefill: null }),
  clear: () => set({
    phoneNumber: null,
    registrationDraft: null,
    postRegistrationPrefill: null,
    verifiedOtpCode: null,
    pendingConfirmation: null,
    otpSent: false,
    verified: false,
    countdown: 0,
    loading: false,
    error: null,
  }),
}));
