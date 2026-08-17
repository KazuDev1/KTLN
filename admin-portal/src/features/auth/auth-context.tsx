"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useTranslations } from "next-intl";
import { appToast } from "@/lib/toast";
import type { AuthSession, AuthUser, LoginRequest, Permission } from "@/types/auth";
import { canAccessAdminPortal, hasPermission } from "./config/admin-access";
import { getCurrentUser, loginAdmin, logoutAdmin } from "./services/auth-api";
import { mapAuthError } from "./services/auth-error-mapper";
import {
  clearAuthSession,
  getAuthSession,
  isAccessTokenExpired,
  publishAuthSession,
  setAuthSession,
  subscribeAuthSession,
} from "./services/auth-session";
import { refreshStaffSession } from "./services/refresh-manager";
import { browserTokenStorage } from "./services/token-storage";

interface LoginOptions {
  remember?: boolean;
}

interface AuthContextValue {
  accessToken: string | null;
  error: string | null;
  hasPermission: (permission?: Permission) => boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginRequest, options?: LoginOptions) => Promise<void>;
  logout: () => void;
  refreshSession: () => Promise<boolean>;
  user: AuthUser | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function translateAuthErrorCode(
  code: ReturnType<typeof mapAuthError>["code"],
  t: ReturnType<typeof useTranslations>,
) {
  if (code === "forbidden") {
    return t("forbiddenDescription");
  }

  if (code === "network" || code === "api_unavailable" || code === "server") {
    return t("networkDescription");
  }

  if (code === "session_expired") {
    return t("sessionExpiredDescription");
  }

  return t("invalidDescription");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const tToast = useTranslations("auth.toast");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = subscribeAuthSession((nextSession) => {
      if (!cancelled) {
        setSession(nextSession?.user.actorType === "STAFF" ? nextSession : null);
      }
    });

    const syncStoredSession = async () => {
      const storedSession = browserTokenStorage.get();

      if (!storedSession || storedSession.user.actorType !== "STAFF") {
        if (storedSession) clearAuthSession();
      } else if (isAccessTokenExpired(storedSession.accessToken)) {
        await refreshStaffSession();
      } else {
        try {
          const profile = await getCurrentUser(storedSession.accessToken);
          const currentStoredSession = browserTokenStorage.get();
          if (
            !cancelled &&
            currentStoredSession?.accessToken === storedSession.accessToken
          ) {
            publishAuthSession({ ...storedSession, user: profile });
          }
        } catch (caughtError) {
          const status =
            typeof caughtError === "object" && caughtError !== null &&
            "status" in caughtError && typeof caughtError.status === "number"
              ? caughtError.status
              : 0;

          if (status === 401) {
            await refreshStaffSession();
          } else if (!cancelled) {
            // Keep a valid stored session during temporary network/server
            // failures; the shared client will handle later auth responses.
            setSession(storedSession);
          }
        }
      }

      if (!cancelled) setIsLoading(false);
    };

    const timeoutId = window.setTimeout(() => void syncStoredSession(), 0);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== "admin_portal_session") return;
      const nextSession = browserTokenStorage.get();
      publishAuthSession(
        nextSession?.user.actorType === "STAFF" ? nextSession : null,
      );
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener("storage", handleStorage);
      unsubscribe();
    };
  }, []);

  const logout = useCallback(() => {
    const currentSession = getAuthSession();
    clearAuthSession();
    if (currentSession?.refreshToken) {
      void logoutAdmin(currentSession.refreshToken).catch(() => undefined);
    }
  }, []);

  const login = useCallback(
    async (input: LoginRequest, options?: LoginOptions) => {
      setError(null);
      setIsLoading(true);

      try {
        const response = await loginAdmin(input);
        const profile = await getCurrentUser(response.accessToken).catch(
          () => response.user,
        );
        const nextSession: AuthSession = {
          accessToken: response.accessToken,
          expiresIn: response.expiresIn,
          refreshToken: response.refreshToken,
          user: {
            ...response.user,
            actorType: profile.actorType,
            fullName: profile.fullName,
            name: profile.name,
            permissions: profile.permissions,
            roles: profile.roles,
            status: profile.status,
          },
        };

        if (!canAccessAdminPortal(nextSession.user)) {
          clearAuthSession();
          throw new Error(tToast("forbiddenDescription"));
        }

        setAuthSession(nextSession, Boolean(options?.remember));
      } catch (caughtError) {
        const mappedError =
          caughtError instanceof Error
            ? { message: caughtError.message }
            : {
                message: translateAuthErrorCode(
                  mapAuthError(caughtError).code,
                  tToast,
                ),
              };

        setError(mappedError.message);
        throw new Error(mappedError.message);
      } finally {
        setIsLoading(false);
      }
    },
    [tToast],
  );

  const refreshSession = useCallback(async () => {
    const nextSession = await refreshStaffSession();
    if (!nextSession) {
      setError(tToast("sessionExpiredDescription"));
      appToast.sessionExpired({
        description: tToast("sessionExpiredDescription"),
        title: tToast("sessionExpiredTitle"),
      });
      return false;
    }
    return true;
  }, [tToast]);

  const value = useMemo<AuthContextValue>(
    () => ({
      accessToken: session?.accessToken ?? null,
      error,
      hasPermission: (permission) => hasPermission(session?.user ?? null, permission),
      isAuthenticated: Boolean(session),
      isLoading,
      login,
      logout,
      refreshSession,
      user: session?.user ?? null,
    }),
    [error, isLoading, login, logout, refreshSession, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
