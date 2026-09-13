import { create } from 'zustand';

type PasswordResetState = {
  phoneNumber: string | null;
  otpCode: string | null;
  setPhoneNumber: (phoneNumber: string) => void;
  setOtpCode: (otpCode: string) => void;
  setResetVerification: (phoneNumber: string, otpCode: string) => void;
  clear: () => void;
};

// Reset verification is intentionally in-memory so the flow expires on app restart.
export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  phoneNumber: null,
  otpCode: null,
  setPhoneNumber: (phoneNumber) => set({ phoneNumber }),
  setOtpCode: (otpCode) => set({ otpCode }),
  setResetVerification: (phoneNumber, otpCode) => set({ phoneNumber, otpCode }),
  clear: () => set({ phoneNumber: null, otpCode: null }),
}));
