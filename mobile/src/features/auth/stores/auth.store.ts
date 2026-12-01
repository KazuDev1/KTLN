import { create } from 'zustand';

import { AuthSession, AuthUser } from '@/features/auth/types/auth.types';

type AuthState = {
  currentUser: AuthUser | null;
  isAuthenticated: boolean;
  isHydrated: boolean;
  /** In-memory generation; invalidates async work across hydration, login and logout. */
  sessionRevision: number;
  setHydratedSession: (session: AuthSession | null) => void;
  setAuthenticatedSession: (session: AuthSession) => void;
  setCurrentUser: (user: AuthUser) => void;
  clearSession: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  currentUser: null,
  isAuthenticated: false,
  isHydrated: false,
  sessionRevision: 0,
  setHydratedSession: (session) =>
    set((state) => ({
      currentUser: session?.user ?? null,
      isAuthenticated: Boolean(session),
      isHydrated: true,
      sessionRevision: state.sessionRevision + 1,
    })),
  setAuthenticatedSession: (session) =>
    set((state) => ({
      currentUser: session.user,
      isAuthenticated: true,
      isHydrated: true,
      sessionRevision: state.sessionRevision + 1,
    })),
  setCurrentUser: (user) =>
    set({
      currentUser: user,
      isAuthenticated: true,
      isHydrated: true,
    }),
  clearSession: () =>
    set((state) => ({
      currentUser: null,
      isAuthenticated: false,
      isHydrated: true,
      sessionRevision: state.sessionRevision + 1,
    })),
}));
