"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Bell, Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatDate } from "@/lib/business-format";
import { useAuth } from "@/features/auth/auth-context";
import { workspaceRequest } from "./workspace-api";
import { useMetadataWrites } from "./use-metadata-writes";

interface AdminNotification {
  id: string;
  title: string;
  entityId?: string;
  priority?: number;
  occurredAt?: string;
  href?: string;
  readAt?: string | null;
}

interface NotificationsResponse {
  items: AdminNotification[];
  unreadCount: number;
  truncated?: boolean;
}

function safeHref(href?: string) {
  return href && /^\/(?!\/)/.test(href) && !/[\\\u0000-\u0020]/.test(href)
    ? href
    : "/notifications";
}

export function NotificationBell() {
  const t = useTranslations("workspace");
  const pathname = usePathname();
  const { accessToken, hasPermission } = useAuth();
  const metadataWrites = useMetadataWrites();
  const [count, setCount] = useState<number | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState(false);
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

  useEffect(() => {
    if (!open || !allowed || !accessToken) return;
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      setLoading(true);
      setError(false);
      setActionError(false);
      void workspaceRequest<NotificationsResponse>(
        "notifications?page=1&limit=8&read=all",
      )
        .then((data) => {
          if (alive) {
            setItems(data.items);
            setCount(data.unreadCount);
            setTruncated(Boolean(data.truncated));
          }
        })
        .catch(() => {
          if (alive) setError(true);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    });
    return () => {
      alive = false;
    };
  }, [accessToken, allowed, open]);

  const markRead = async (notification: AdminNotification) => {
    if (!accessToken || !metadataWrites || notification.readAt || updatingId)
      return;
    setUpdatingId(notification.id);
    setActionError(false);
    try {
      await workspaceRequest(
        `notifications/${encodeURIComponent(notification.id)}/read`,
        "POST",
      );
      setItems((current) =>
        current.map((item) =>
          item.id === notification.id
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setCount((current) =>
        current == null ? current : Math.max(0, current - 1),
      );
      window.dispatchEvent(new Event("admin-notifications-change"));
    } catch {
      setActionError(true);
    } finally {
      setUpdatingId(null);
    }
  };

  if (!allowed) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          aria-label={`${t("notificationBell")}: ${count == null ? t("unavailable") : count}${truncated ? "+" : ""}`}
          className="relative"
          size="icon"
          title={t("bounded")}
          variant="ghost"
        >
          <Bell className="h-4 w-4" />
          {count != null && count > 0 && (
            <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">
              {count}
              {truncated ? "+" : ""}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        role="dialog"
        aria-label={t("titles.notifications")}
        className="w-[min(28rem,calc(100vw-1rem))] overflow-hidden p-0"
      >
        <div className="border-b border-border px-5 py-4 pr-12">
          <h2 className="text-base font-semibold">
            {t("titles.notifications")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("notificationDialogDescription")}
          </p>
        </div>
        <div className="max-h-[min(65vh,30rem)] overflow-y-auto p-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              {t("loadingNotifications")}
            </div>
          ) : error ? (
            <div
              className="py-8 text-center text-sm text-destructive"
              role="alert"
            >
              {t("error")}
            </div>
          ) : items.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {t("noNotifications")}
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  className="group rounded-xl border border-border/70 transition-colors hover:border-primary/30 hover:bg-primary/5"
                  key={item.id}
                >
                  <div className="flex items-start gap-3 p-3">
                    <Link
                      className="min-w-0 flex-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      href={safeHref(item.href)}
                      onClick={() => setOpen(false)}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span className="truncate text-sm font-medium text-foreground group-hover:text-primary">
                          {item.title}
                        </span>
                        <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                      </span>
                      <span className="mt-1 block truncate text-xs text-muted-foreground">
                        {[
                          item.entityId,
                          item.occurredAt ? formatDate(item.occurredAt) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </Link>
                    {item.readAt ? (
                      <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Check className="h-3.5 w-3.5" />
                        {t("readYes")}
                      </span>
                    ) : metadataWrites ? (
                      <Button
                        aria-label={t("markRead")}
                        className="h-8 shrink-0 px-2 text-xs opacity-80 transition-opacity hover:bg-primary/10 hover:text-primary group-hover:opacity-100"
                        disabled={updatingId !== null}
                        onClick={() => void markRead(item)}
                        size="sm"
                        variant="ghost"
                      >
                        {updatingId === item.id ? (
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                        ) : (
                          t("markRead")
                        )}
                      </Button>
                    ) : (
                      <span className="mt-0.5 shrink-0 text-xs text-muted-foreground">
                        {t("readNo")}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {actionError && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {t("notificationReadError")}
            </p>
          )}
        </div>
        <div className="border-t border-border px-4 py-3 text-right">
          <Button asChild size="sm" variant="outline">
            <Link href="/notifications" onClick={() => setOpen(false)}>
              {t("openAllNotifications")}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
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
