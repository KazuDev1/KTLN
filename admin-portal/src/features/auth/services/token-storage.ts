import type { AuthSession } from "@/types/auth";

export interface TokenStorage {
  clear: () => void;
  get: () => AuthSession | null;
  isRemembered: () => boolean;
  set: (session: AuthSession, remember: boolean) => void;
}

let memorySession: AuthSession | null = null;
let remembered = false;

export const browserTokenStorage: TokenStorage = {
  clear: () => {
    memorySession = null;
    remembered = false;
  },
  get: () => memorySession,
  isRemembered: () => remembered,
  set: (session, remember) => {
    memorySession = session;
    remembered = remember;
  },
};
