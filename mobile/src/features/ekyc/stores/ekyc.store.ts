import { create } from 'zustand';

import { EkycProfile } from '@/features/ekyc/types/ekyc.types';

type EkycState = {
  profile: EkycProfile | null;
  isHydrated: boolean;
  setProfile: (profile: EkycProfile) => void;
  setHydratedProfile: (profile: EkycProfile | null) => void;
  clear: () => void;
};

export const useEkycStore = create<EkycState>((set) => ({
  profile: null,
  isHydrated: false,
  setProfile: (profile) => set({ profile, isHydrated: true }),
  setHydratedProfile: (profile) => set({ profile, isHydrated: true }),
  clear: () => set({ profile: null, isHydrated: false }),
}));
