import type { AuthSession } from "@/types/auth";

const sessionKey = "admin_portal_session";

export interface TokenStorage {
  clear: () => void;
  get: () => AuthSession | null;
  isRemembered: () => boolean;
  set: (session: AuthSession, remember: boolean) => void;
}

function readStorage(storage: Storage): AuthSession | null {
  const raw = storage.getItem(sessionKey);

  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthSession;
  } catch {
    storage.removeItem(sessionKey);
    return null;
  }
}

export const browserTokenStorage: TokenStorage = {
  clear: () => {
    window.localStorage.removeItem(sessionKey);
    window.sessionStorage.removeItem(sessionKey);
  },
  get: () =>
    readStorage(window.sessionStorage) ?? readStorage(window.localStorage),
  isRemembered: () => Boolean(window.localStorage.getItem(sessionKey)),
  set: (session, remember) => {
    const target = remember ? window.localStorage : window.sessionStorage;
    const other = remember ? window.sessionStorage : window.localStorage;

    other.removeItem(sessionKey);
    target.setItem(sessionKey, JSON.stringify(session));
  },
};
