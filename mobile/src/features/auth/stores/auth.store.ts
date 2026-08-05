import { create } from 'zustand';

import { AuthSession, AuthUser } from '@/features/auth/types/auth.types';

type AuthState = {
  currentUser: AuthUser | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  setHydratedSession: (session: AuthSession | null) => void;
  setAuthenticatedSession: (session: AuthSession) => void;
  setCurrentUser: (user: AuthUser) => void;
  clearSession: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  currentUser: null,
  isAuthenticated: false,
  isHydrated: false,
  setHydratedSession: (session) =>
    set({
      currentUser: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isHydrated: true,
    }),
  setAuthenticatedSession: (session) =>
    set({
      currentUser: session.user,
      isAuthenticated: true,
      isHydrated: true,
    }),
  setCurrentUser: (user) =>
    set({
      currentUser: user,
      isAuthenticated: true,
      isHydrated: true,
    }),
  clearSession: () =>
    set({
      currentUser: null,
      isAuthenticated: false,
      isHydrated: true,
    }),
}));
