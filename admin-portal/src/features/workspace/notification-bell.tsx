"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { workspaceRequest } from "./workspace-api";

export function NotificationBell() {
  const t = useTranslations("workspace");
  const pathname = usePathname();
  const { accessToken, hasPermission } = useAuth();
  const [count, setCount] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const allowed = hasPermission("FINANCIAL_DATA_READ");
  useEffect(() => {
    if (!allowed || !accessToken) return;
    let alive = true;
    const refresh = () =>
      workspaceRequest<{ unreadCount: number; truncated: boolean }>(
        "notifications?limit=1",
      )
        .then((data) => {
          if (alive) {
            setCount(data.unreadCount);
            setTruncated(data.truncated);
          }
        })
        .catch(() => {
          if (alive) setCount(null);
        });
    void refresh();
    window.addEventListener("admin-notifications-change", refresh);
    return () => {
      alive = false;
      window.removeEventListener("admin-notifications-change", refresh);
    };
  }, [allowed, accessToken, pathname]);
  if (!allowed) return null;
  return (
    <Button asChild size="icon" variant="ghost">
      <Link
        href="/notifications"
        aria-label={`${t("notificationBell")}: ${count == null ? t("unavailable") : count}${truncated ? "+" : ""}`}
        title={t("bounded")}
        className="relative"
      >
        <Bell className="h-4 w-4" />
        {count != null && count > 0 && (
          <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
            {count}
            {truncated ? "+" : ""}
          </span>
        )}
      </Link>
    </Button>
  );
}

export function WorkspaceOverview() {
  const t = useTranslations("workspace");
  const { accessToken, hasPermission } = useAuth();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!accessToken || !hasPermission("FINANCIAL_DATA_READ")) return;
    let alive = true;
    workspaceRequest<{ total: number }>("support?status=OPEN&limit=1")
      .then((data) => {
        if (alive) setCount(data.total);
      })
      .catch(() => {
        if (alive) setCount(null);
      });
    return () => {
      alive = false;
    };
  }, [accessToken, hasPermission]);
  if (!hasPermission("FINANCIAL_DATA_READ")) return null;
  return (
    <section className="flex flex-wrap gap-3 rounded border bg-card p-4">
      <Link className="text-primary underline" href="/support">
        {t("titles.support")} · OPEN: {count ?? t("unavailable")}
      </Link>
      <Link className="text-primary underline" href="/notifications">
        {t("titles.notifications")}
      </Link>
      {hasPermission("SYSTEM_CONFIG_MANAGE") && (
        <Link className="text-primary underline" href="/sync-drift">
          {t("titles.sync-drift")}
        </Link>
      )}
    </section>
  );
}
