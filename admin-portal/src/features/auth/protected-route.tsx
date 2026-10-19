"use client";

import { usePathname, useRouter } from "next/navigation";
import { navigationGroups } from "@/config/navigation";
import { canAccessPath } from "./config/navigation-access";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { LoadingState } from "@/components/feedback/loading-state";
import { useAuth } from "./auth-context";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const router = useRouter();
  const t = useTranslations("common");
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/auth/login");
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated) {
    return <LoadingState label={t("loading.validatingSession")} />;
  }

  return children;
}

export function RoutePermissionGate({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (!canAccessPath(navigationGroups, user, pathname))
    return (
      <div
        role="alert"
        className="m-6 rounded-xl border border-border bg-card p-6"
      >
        Bạn không có quyền truy cập chức năng này.
      </div>
    );
  return children;
}
