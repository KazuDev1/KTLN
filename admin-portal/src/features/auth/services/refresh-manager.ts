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

  const startedAtRevision = getAuthSessionRevision();
  const remembered = browserTokenStorage.isRemembered();
  refreshPromise = (async () => {
    try {
      const response = await refreshAdminSession();

      if (
        getAuthSessionRevision() !== startedAtRevision
      ) {
        return null;
      }

      const nextSession: AuthSession = {
        accessToken: response.accessToken,
        expiresIn: response.expiresIn,
        user: response.user,
      };

      setAuthSession(nextSession, remembered);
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
