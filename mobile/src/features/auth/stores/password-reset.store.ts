import { create } from 'zustand';

type PasswordResetState = {
  phoneNumber: string | null;
  otpCode: string | null;
  resetRequestId: string | null;
  setResetVerification: (phoneNumber: string, otpCode: string, resetRequestId: string) => void;
  clear: () => void;
};

// Reset verification is intentionally in-memory so the flow expires on app restart.
export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  phoneNumber: null,
  otpCode: null,
  resetRequestId: null,
  setResetVerification: (phoneNumber, otpCode, resetRequestId) => set({ phoneNumber, otpCode, resetRequestId }),
  clear: () => set({ phoneNumber: null, otpCode: null, resetRequestId: null }),
}));
