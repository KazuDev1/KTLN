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
import { getCurrentUser, loginAdmin, refreshAdminSession } from "./services/auth-api";
import { mapAuthError } from "./services/auth-error-mapper";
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
    const timeoutId = window.setTimeout(() => {
      const storedSession = browserTokenStorage.get();

      setSession(storedSession);
      setIsLoading(false);
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const logout = useCallback(() => {
    browserTokenStorage.clear();
    setSession(null);
  }, []);

  const login = useCallback(
    async (input: LoginRequest, options?: LoginOptions) => {
      setError(null);
      setIsLoading(true);

      // Temporary local mock login for development testing
      if (input.email === "admin@gmail.com" && input.password === "admin") {
        const nextSession: AuthSession = {
          accessToken: "mock-access-token",
          expiresIn: 3600,
          refreshToken: "mock-refresh-token",
          user: {
            id: "admin-id",
            email: "admin@gmail.com",
            permissions: [
              "SYSTEM_CONFIG_MANAGE",
              "USER_CREATE",
              "USER_MANAGE",
              "USER_READ",
              "USER_UPDATE",
            ],
            roles: ["ADMIN", "SUPER_ADMIN"],
          },
        };
        browserTokenStorage.set(nextSession, Boolean(options?.remember));
        setSession(nextSession);
        setIsLoading(false);
        return;
      }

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
            permissions: profile.permissions,
            roles: profile.roles,
          },
        };

        if (!canAccessAdminPortal(nextSession.user)) {
          browserTokenStorage.clear();
          setSession(null);
          throw new Error(tToast("forbiddenDescription"));
        }

        browserTokenStorage.set(nextSession, Boolean(options?.remember));
        setSession(nextSession);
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
    const currentSession = browserTokenStorage.get();

    if (!currentSession?.refreshToken) {
      logout();
      return false;
    }

    try {
      const response = await refreshAdminSession(currentSession.refreshToken);
      const nextSession: AuthSession = {
        accessToken: response.accessToken,
        expiresIn: response.expiresIn,
        refreshToken: response.refreshToken,
        user: response.user,
      };

      browserTokenStorage.set(nextSession, true);
      setSession(nextSession);
      return true;
    } catch {
      logout();
      setError(tToast("sessionExpiredDescription"));
      appToast.sessionExpired({
        description: tToast("sessionExpiredDescription"),
        title: tToast("sessionExpiredTitle"),
      });
      return false;
    }
  }, [logout, tToast]);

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
