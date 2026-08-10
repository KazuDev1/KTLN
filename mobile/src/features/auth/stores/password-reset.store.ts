import { create } from 'zustand';

type PasswordResetState = {
  phoneNumber: string | null;
  setPhoneNumber: (phoneNumber: string) => void;
  clear: () => void;
};

// Reset verification is intentionally in-memory so the flow expires on app restart.
export const usePasswordResetStore = create<PasswordResetState>((set) => ({
  phoneNumber: null,
  setPhoneNumber: (phoneNumber) => set({ phoneNumber }),
  clear: () => set({ phoneNumber: null }),
}));
