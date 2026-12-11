"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Bell, Check, CheckCheck, LoaderCircle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
  total?: number;
  unreadCount: number;
  truncated?: boolean;
}

type NotificationTone = "danger" | "warning" | "info";

const NOTIFICATION_META: Record<
  string,
  { label: string; subtitle: string; tone: NotificationTone }
> = {
  DISBURSEMENT: {
    label: "Giải ngân thất bại / cần đối soát",
    subtitle: "Kiểm tra lệnh giải ngân khoản vay",
    tone: "danger",
  },
  MOVEMENT: {
    label: "Giao dịch dòng tiền lỗi",
    subtitle: "Cần xử lý hoặc bồi hoàn dòng tiền",
    tone: "danger",
  },
  REFUND: {
    label: "Hoàn tiền nhà đầu tư",
    subtitle: "Theo dõi giao dịch hoàn tiền đang chờ",
    tone: "danger",
  },
  PAYOUT: {
    label: "Chi trả nhà đầu tư",
    subtitle: "Kiểm tra lệnh chi trả gốc/lãi cho NĐT",
    tone: "warning",
  },
  DEFAULTED: {
    label: "Khoản vay nợ xấu",
    subtitle: "Khoản vay quá hạn nghiêm trọng, cần xử lý",
    tone: "danger",
  },
  OVERDUE: {
    label: "Khoản vay quá hạn",
    subtitle: "Theo dõi nhắc nợ và thu hồi quá hạn",
    tone: "warning",
  },
  FUNDING_DEADLINE: {
    label: "Sắp hết hạn gọi vốn",
    subtitle: "Khoản vay sắp đóng phiên gọi vốn",
    tone: "warning",
  },
  INVESTOR_EXIT: {
    label: "Chuyển nhượng khoản đầu tư",
    subtitle: "Kiểm tra yêu cầu rút vốn / chuyển nhượng",
    tone: "info",
  },
  INVESTOR_SETTLEMENT: {
    label: "Đề nghị tất toán sớm từ NĐT",
    subtitle: "Kiểm tra trạng thái đối soát tất toán",
    tone: "warning",
  },
  LOAN_REVIEW: {
    label: "Hồ sơ vay chờ duyệt",
    subtitle: "Hồ sơ đã ký, cần nhân sự thẩm định",
    tone: "info",
  },
  EKYC_REVIEW: {
    label: "Hồ sơ eKYC chờ duyệt",
    subtitle: "Kiểm tra và phê duyệt định danh khách hàng",
    tone: "info",
  },
  SUPPORT_REQUEST: {
    label: "Yêu cầu hỗ trợ khách hàng",
    subtitle: "Phiếu hỗ trợ mới cần phản hồi",
    tone: "info",
  },
};

const TONE_DOT: Record<NotificationTone, string> = {
  danger: "bg-red-500",
  warning: "bg-amber-500",
  info: "bg-blue-500",
};

function getNotificationMeta(kind: string) {
  return (
    NOTIFICATION_META[kind] ?? {
      label: kind,
      subtitle: "Mở trang chi tiết để xử lý",
      tone: "info" as NotificationTone,
    }
  );
}

function shortenId(id?: string) {
  if (!id) return null;
  if (id.length <= 18) return id;
  return `${id.slice(0, 9)}...${id.slice(-5)}`;
}

function safeHref(href?: string) {
  return href && /^\/(?!\/)/.test(href) && !/[\\\u0000-\u0020]/.test(href)
    ? href
    : "/dashboard";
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
  const [total, setTotal] = useState<number>(0);
  const [readFilter, setReadFilter] = useState<"unread" | "all">("unread");
  const [kindFilter, setKindFilter] = useState<string>("ALL");
  const [limit, setLimit] = useState<number>(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState<"page" | "all" | null>(null);
  const [actionError, setActionError] = useState(false);

  const allowed = hasPermission("FINANCIAL_DATA_READ");

  useEffect(() => {
    if (!allowed || !accessToken) return;
    let alive = true;
    const refreshCount = () =>
      workspaceRequest<{ unreadCount: number; truncated: boolean }>(
        "notifications?limit=1",
      )
        .then((data) => {
          if (alive) {
            setCount(data.unreadCount);
            setTruncated(Boolean(data.truncated));
          }
        })
        .catch(() => {
          if (alive) setCount(null);
        });
    void refreshCount();
    window.addEventListener("admin-notifications-change", refreshCount);
    return () => {
      alive = false;
      window.removeEventListener("admin-notifications-change", refreshCount);
    };
  }, [allowed, accessToken, pathname]);

  const fetchNotifications = useCallback(
    async (nextLimit: number, nextRead: "unread" | "all") => {
      setLoading(true);
      setError(false);
      setActionError(false);
      try {
        const data = await workspaceRequest<NotificationsResponse>(
          `notifications?page=1&limit=${nextLimit}&read=${nextRead}`,
        );
        setItems(data.items);
        setTotal(typeof data.total === "number" ? data.total : data.items.length);
        setCount(data.unreadCount);
        setTruncated(Boolean(data.truncated));
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open || !allowed || !accessToken) return;
    let alive = true;
    queueMicrotask(() => {
      if (alive) void fetchNotifications(limit, readFilter);
    });
    return () => {
      alive = false;
    };
  }, [accessToken, allowed, fetchNotifications, limit, open, readFilter]);

  const kindSummaries = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.title, (counts.get(item.title) ?? 0) + 1);
    }
    return [...counts.entries()].map(([kind, num]) => ({
      kind,
      label: getNotificationMeta(kind).label,
      count: num,
    }));
  }, [items]);

  const visibleItems = useMemo(
    () =>
      kindFilter === "ALL"
        ? items
        : items.filter((item) => item.title === kindFilter),
    [items, kindFilter],
  );

  const unreadVisible = useMemo(
    () => visibleItems.filter((item) => !item.readAt),
    [visibleItems],
  );

  const markRead = async (notification: AdminNotification) => {
    if (!accessToken || !metadataWrites || notification.readAt || updatingId || bulkUpdating) {
      return;
    }
    setUpdatingId(notification.id);
    setActionError(false);
    try {
      await workspaceRequest(
        `notifications/${encodeURIComponent(notification.id)}/read`,
        "POST",
      );
      const nowIso = new Date().toISOString();
      setItems((current) =>
        readFilter === "unread"
          ? current.filter((item) => item.id !== notification.id)
          : current.map((item) =>
              item.id === notification.id ? { ...item, readAt: nowIso } : item,
            ),
      );
      if (readFilter === "unread") {
        setTotal((prev) => Math.max(0, prev - 1));
      }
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

  const markAllVisibleRead = async () => {
    if (!accessToken || !metadataWrites || !unreadVisible.length || bulkUpdating) {
      return;
    }
    setBulkUpdating("page");
    setActionError(false);
    try {
      const targetIds = unreadVisible.map((item) => item.id);
      await Promise.allSettled(
        targetIds.map((id) =>
          workspaceRequest(`notifications/${encodeURIComponent(id)}/read`, "POST"),
        ),
      );
      const markedSet = new Set(targetIds);
      const nowIso = new Date().toISOString();
      setItems((current) =>
        readFilter === "unread"
          ? current.filter((item) => !markedSet.has(item.id))
          : current.map((item) =>
              markedSet.has(item.id) ? { ...item, readAt: nowIso } : item,
            ),
      );
      window.dispatchEvent(new Event("admin-notifications-change"));
      await fetchNotifications(limit, readFilter);
    } catch {
      setActionError(true);
    } finally {
      setBulkUpdating(null);
    }
  };

  const markAllRead = async () => {
    if (!accessToken || !metadataWrites || bulkUpdating || updatingId) return;
    setBulkUpdating("all");
    setActionError(false);
    try {
      await workspaceRequest("notifications/read-all", "POST");
      await fetchNotifications(limit, readFilter);
      window.dispatchEvent(new Event("admin-notifications-change"));
    } catch {
      setActionError(true);
    } finally {
      setBulkUpdating(null);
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
            <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] font-medium text-primary-foreground">
              {count > 99 ? "99+" : `${count}${truncated ? "+" : ""}`}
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
        className="w-[min(29rem,calc(100vw-1rem))] overflow-hidden p-0"
      >
        {/* Header */}
        <div className="border-b border-border px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold">{t("titles.notifications")}</h2>
                {count != null && count > 0 ? (
                  <Badge variant="secondary" className="h-5 px-1.5 text-[11px] font-medium tabular-nums">
                    {count}{truncated ? "+" : ""} chưa đọc
                  </Badge>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Cảnh báo nghiệp vụ cần ưu tiên theo dõi và xử lý.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {metadataWrites && unreadVisible.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(bulkUpdating) || loading || updatingId !== null}
                  onClick={() => void markAllVisibleRead()}
                  className="h-7 gap-1 px-2 text-xs text-primary hover:bg-primary/10"
                  title="Đánh dấu đã đọc tất cả mục đang hiển thị"
                >
                  {bulkUpdating === "page" ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCheck className="h-3.5 w-3.5" />
                  )}
                  Đọc trang này
                </Button>
              ) : null}
              {metadataWrites && ((count ?? 0) > 0 || unreadVisible.length > 0) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(bulkUpdating) || loading || updatingId !== null}
                  onClick={() => void markAllRead()}
                  className="h-7 gap-1 whitespace-nowrap px-2 text-xs text-primary hover:bg-primary/10"
                >
                  {bulkUpdating === "all" ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                  {t("markAllRead")}
                </Button>
              ) : null}
              <Button
                size="icon"
                variant="ghost"
                disabled={loading}
                onClick={() => void fetchNotifications(limit, readFilter)}
                className="h-7 w-7"
                title="Làm mới thông báo"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Read status tabs */}
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={readFilter === "unread" ? "default" : "ghost"}
              onClick={() => {
                setReadFilter("unread");
                setKindFilter("ALL");
                setLimit(20);
              }}
              className="h-7 px-2.5 text-xs"
            >
              Chưa đọc
            </Button>
            <Button
              size="sm"
              variant={readFilter === "all" ? "default" : "ghost"}
              onClick={() => {
                setReadFilter("all");
                setKindFilter("ALL");
                setLimit(20);
              }}
              className="h-7 px-2.5 text-xs"
            >
              Tất cả
            </Button>
          </div>

          {/* Category filter pills */}
          {kindSummaries.length > 1 ? (
            <div className="flex flex-wrap gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => setKindFilter("ALL")}
                className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                  kindFilter === "ALL"
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Tất cả ({items.length})
              </button>
              {kindSummaries.map((group) => (
                <button
                  key={group.kind}
                  type="button"
                  onClick={() => setKindFilter(group.kind)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                    kindFilter === group.kind
                      ? "border-primary bg-primary/10 font-medium text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {group.label} ({group.count})
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Notification List */}
        <div className="max-h-[min(58vh,26rem)] overflow-y-auto p-2.5">
          {loading && !items.length ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              {t("loadingNotifications")}
            </div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-destructive" role="alert">
              {t("error")}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              {readFilter === "unread"
                ? "Không còn thông báo chưa đọc."
                : t("noNotifications")}
            </div>
          ) : (
            <ul className="space-y-1.5">
              {visibleItems.map((item) => {
                const meta = getNotificationMeta(item.title);
                const isRead = Boolean(item.readAt);
                const shortEntity = shortenId(item.entityId);
                return (
                  <li
                    key={item.id}
                    className={`group rounded-lg border transition-colors ${
                      isRead
                        ? "border-border/50 bg-muted/20 hover:bg-muted/40"
                        : "border-border bg-card hover:border-primary/40 hover:bg-primary/5"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 p-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          isRead ? "bg-muted-foreground/30" : TONE_DOT[meta.tone]
                        }`}
                      />
                      <Link
                        className="min-w-0 flex-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        href={safeHref(item.href)}
                        onClick={() => {
                          if (!isRead) void markRead(item);
                          setOpen(false);
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`truncate text-xs ${
                              isRead ? "font-normal text-muted-foreground" : "font-semibold text-foreground group-hover:text-primary"
                            }`}
                          >
                            {meta.label}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {meta.subtitle}
                        </p>
                        {(shortEntity || item.occurredAt) ? (
                          <p className="mt-1 truncate text-[11px] tabular-nums text-muted-foreground/80">
                            {[
                              shortEntity,
                              item.occurredAt ? formatDate(item.occurredAt) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ) : null}
                      </Link>
                      {!isRead && metadataWrites ? (
                        <Button
                          aria-label={t("markRead")}
                          title={t("markRead")}
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                          disabled={updatingId !== null || Boolean(bulkUpdating)}
                          onClick={() => void markRead(item)}
                          size="icon"
                          variant="ghost"
                        >
                          {updatingId === item.id ? (
                            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {actionError && (
            <p className="mt-2 px-1 text-xs text-destructive" role="alert">
              {t("notificationReadError")}
            </p>
          )}
        </div>

        {/* Footer */}
        {items.length > 0 ? (
          <div className="flex items-center justify-between border-t border-border bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
            <span>
              Đang hiển thị {visibleItems.length}
              {total > visibleItems.length ? ` / ${total}` : ""} thông báo
            </span>
            {items.length < total && limit < 100 ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={loading}
                onClick={() => setLimit((prev) => Math.min(100, prev + 20))}
                className="h-auto px-1.5 py-0.5 text-[11px] text-primary hover:underline"
              >
                Tải thêm
              </Button>
            ) : null}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
