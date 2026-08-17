import type { AuthSession } from "@/types/auth";
import { refreshAdminSession } from "./auth-api";
import {
  clearAuthSession,
  getAuthSession,
  getAuthSessionRevision,
  setAuthSession,
} from "./auth-session";
import { browserTokenStorage } from "./token-storage";

let refreshPromise: Promise<AuthSession | null> | null = null;

/**
 * Refreshes the staff session once for all concurrent 401 responses.
 * The revision check prevents a late refresh response from resurrecting a
 * session after logout or another tab has replaced it.
 */
export function refreshStaffSession(): Promise<AuthSession | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  const currentSession = getAuthSession();
  if (!currentSession?.refreshToken) {
    clearAuthSession();
    return Promise.resolve(null);
  }

  const startedAtRevision = getAuthSessionRevision();
  refreshPromise = (async () => {
    try {
      const response = await refreshAdminSession(currentSession.refreshToken);

      if (
        getAuthSessionRevision() !== startedAtRevision ||
        !getAuthSession()
      ) {
        return null;
      }

      const nextSession: AuthSession = {
        accessToken: response.accessToken,
        expiresIn: response.expiresIn,
        refreshToken: response.refreshToken,
        user: response.user,
      };

      setAuthSession(nextSession, browserTokenStorage.isRemembered());
      return nextSession;
    } catch {
      if (getAuthSessionRevision() === startedAtRevision) {
        clearAuthSession();
      }
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}
