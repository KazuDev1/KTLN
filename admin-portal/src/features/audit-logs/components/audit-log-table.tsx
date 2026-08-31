"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import { SummaryCard } from "@/components/cards/summary-card";
import { PageContainer } from "@/components/layout/page-container";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { AdminDatePicker } from "@/components/ui/date-picker";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  ImportExcelButton,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import { getAuditLogs } from "../services/audit-logs-api";
import type { AuditLogEntry, AuditLogListResponse } from "../types/audit-logs-types";
import { AuditLogDrawer } from "./audit-log-drawer";

const PAGE_SIZE = 20;

function resultBadgeClass(result: string) {
  if (result === "SUCCESS") return "border-success/30 bg-success/10 text-success";
  if (result === "FAILED") return "border-destructive/30 bg-destructive/10 text-destructive";
  if (result === "SKIPPED") return "border-warning/30 bg-warning/10 text-warning";
  return "border-border bg-muted text-muted-foreground";
}

function actorKindBadgeClass(kind: string) {
  if (kind === "STAFF") return "border-primary/30 bg-primary/10 text-primary";
  if (kind === "USER") return "border-info/30 bg-info/10 text-info";
  return "border-border bg-muted text-muted-foreground";
}

/** Known results are translated; future backend results fall back to raw text. */
function resultLabel(result: string, t: ReturnType<typeof useTranslations>) {
  if (["SUCCESS", "FAILED", "SKIPPED"].includes(result)) return t(`result.${result}`);
  return result;
}

export function AuditLogTable() {
  const t = useTranslations("audit-logs");
  const { accessToken } = useAuth();

  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const [result, setResult] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AuditLogListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      setData(
        await getAuditLogs(accessToken, {
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
          action: action || undefined,
          targetType: targetType || undefined,
          result: result || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        }),
      );
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, action, targetType, result, fromDate, toDate, t]);

  useEffect(() => {
    // The request synchronizes this page with the current data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const hasActiveFilters = Boolean(search || action || targetType || result || fromDate || toDate);

  const handleClearFilters = () => {
    setSearch("");
    setAction("");
    setTargetType("");
    setResult("");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const exportHeaders = useMemo(
    () => [
      t("columns.timestamp"),
      t("columns.actor"),
      t("drawer.actorId"),
      t("columns.targetType"),
      t("drawer.targetId"),
      t("columns.action"),
      t("columns.result"),
      t("drawer.correlationId"),
    ],
    [t],
  );

  const handleExport = () => {
    if (!data?.items.length) return;
    exportToExcel(
      `nhat_ky_he_thong_trang_${data.page}`,
      exportHeaders,
      data.items.map((log) => [
        log.createdAt,
        log.actorName ?? log.actorKind,
        log.actorUserId ?? "",
        log.targetType,
        log.targetId,
        log.action,
        log.result,
        log.correlationId ?? "",
      ]),
    );
  };

  const columns = useMemo(
    () => [
      t("columns.timestamp"),
      t("columns.actor"),
      t("columns.targetType"),
      t("columns.action"),
      t("columns.target"),
      t("columns.result"),
      t("columns.actions"),
    ],
    [t],
  );

  const totalPages = Math.max(1, data?.totalPages ?? 1);

  const summaryCards = [
    {
      key: "todayCount",
      label: t("kpis.todayCount"),
      value: String(data?.summary.todayCount ?? 0),
      icon: Activity,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
    },
    {
      key: "totalEvents",
      label: t("kpis.totalEvents"),
      value: String(data?.summary.totalEvents ?? 0),
      icon: CalendarClock,
      cardClass: "border-l-4 border-l-primary bg-primary/5",
      iconClass: "text-primary",
      iconBgClass: "rounded-[var(--radius-sm)] bg-primary/10 p-2",
    },
    {
      key: "failureCount",
      label: t("kpis.failureCount"),
      value: String(data?.summary.failureCount ?? 0),
      icon: ShieldCheck,
      cardClass: "border-l-4 border-l-destructive bg-destructive/5",
      iconClass: "text-destructive",
      iconBgClass: "rounded-[var(--radius-sm)] bg-destructive/10 p-2",
    },
    {
      key: "activeActors",
      label: t("kpis.activeActors"),
      value: String(data?.summary.activeActors ?? 0),
      icon: UsersRound,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <section
        aria-label={t("table.title")}
        className="grid shrink-0 grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summaryCards.map(({ key, label, value, icon: Icon, cardClass, iconClass, iconBgClass }) => (
          <SummaryCard className={cardClass} key={key} label={label}>
            <div className="flex items-center justify-between">
              <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {loading ? "—" : value}
              </strong>
              <div className={iconBgClass}>
                <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
              </div>
            </div>
          </SummaryCard>
        ))}
      </section>

      <FilterCard
        secondary={
          <>
            <div className="flex items-center gap-2" aria-label={t("filters.dateRange")}>
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
              <AdminDatePicker
                className="h-8 w-[130px] text-[13px]"
                onChange={(value) => {
                  setFromDate(value);
                  setPage(1);
                }}
                placeholder={t("filters.startDate")}
                value={fromDate}
              />
              <span className="whitespace-nowrap text-[13px] text-muted-foreground">{t("filters.to")}</span>
              <AdminDatePicker
                className="h-8 w-[130px] text-[13px]"
                onChange={(value) => {
                  setToDate(value);
                  setPage(1);
                }}
                placeholder={t("filters.endDate")}
                value={toDate}
              />
            </div>
            {hasActiveFilters ? (
              <Button className="h-8 gap-1 text-xs font-semibold" onClick={handleClearFilters} size="sm" variant="ghost">
                <X className="h-3 w-3" />
                {t("filters.clear")}
              </Button>
            ) : null}
          </>
        }
      >
        <FilterSearch
          label={t("filters.search")}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder={t("filters.search")}
          value={search}
        />
        <Input
          aria-label={t("filters.action")}
          className="h-9 w-[180px] shrink-0 text-sm"
          onChange={(event) => {
            setAction(event.target.value);
            setPage(1);
          }}
          placeholder={t("filters.action")}
          value={action}
        />
        <Input
          aria-label={t("filters.targetType")}
          className="h-9 w-[180px] shrink-0 text-sm"
          onChange={(event) => {
            setTargetType(event.target.value);
            setPage(1);
          }}
          placeholder={t("filters.targetType")}
          value={targetType}
        />
        <div className="min-w-[180px] grow shrink-0 sm:grow-0">
          <Select
            onValueChange={(value) => {
              setResult(value === "__all__" ? "" : value);
              setPage(1);
            }}
            value={result || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.result")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allResults")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allResults")}</SelectItem>
              {(["SUCCESS", "FAILED", "SKIPPED"] as const).map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`result.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !data?.items.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("table.title")}
          sampleRow={["2026-08-23T09:30:00Z", "Nguyễn Văn A", "USR-001", "LOAN", "LN-2026-0001", "LOAN_APPROVE", "SUCCESS", "corr-123"]}
          templateFilename="mau_import_nhat_ky"
          templateHeaders={exportHeaders}
          templateSheet="Nhật ký"
        />
      </FilterCard>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : !data?.items.length ? (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState message={t("table.empty")} />
            </div>
          </Card>
        ) : (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
            <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[960px] border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/70 backdrop-blur-sm">
                  <tr>
                    <th className="w-12 whitespace-nowrap px-4 py-3 text-center text-sm font-semibold text-muted-foreground">STT</th>
                    {columns.map((column) => (
                      <th className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground" key={column}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((log, index) => (
                    <tr className="group transition-colors duration-150 hover:bg-primary-soft/25" key={log.id}>
                      <td className="px-4 py-3 text-center font-mono text-xs font-medium text-muted-foreground">
                        {(data.page - 1) * data.limit + index + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                        {new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "medium" }).format(new Date(log.createdAt))}
                      </td>
                      <td className="min-w-[140px] px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-foreground">{log.actorName ?? "—"}</p>
                          <Badge className={cn(actorKindBadgeClass(log.actorKind), "mt-1 text-[10px]")} variant="outline">
                            {t(`actorKind.${log.actorKind}`)}
                          </Badge>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold">{log.targetType}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{log.action}</td>
                      <td className="max-w-40 truncate px-4 py-3 font-mono text-xs text-muted-foreground" title={log.targetId}>
                        {log.targetId}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge className={cn(resultBadgeClass(log.result), "whitespace-nowrap px-2.5 py-0.5 text-xs")} variant="outline">
                          {resultLabel(log.result, t)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Button
                          onClick={() => {
                            setSelectedLog(log);
                            setIsDrawerOpen(true);
                          }}
                          size="sm"
                          variant="outline"
                        >
                          {t("actions.viewDetails")}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                {t("pagination.summary", { page: data.page, total: data.total, totalPages })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={data.page <= 1}
                  onClick={() => setPage(Math.max(1, data.page - 1))}
                  size="sm"
                  variant="outline"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t("pagination.previous")}
                </Button>

                {getPaginationPages(data.page, totalPages).map((pageItem, idx) =>
                  typeof pageItem === "number" ? (
                    <Button
                      className={cn(
                        "h-8 min-w-8 px-2 text-xs font-medium",
                        pageItem === data.page
                          ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                          : "hover:bg-muted",
                      )}
                      key={pageItem}
                      onClick={() => setPage(pageItem)}
                      size="sm"
                      variant={pageItem === data.page ? "default" : "outline"}
                    >
                      {pageItem}
                    </Button>
                  ) : (
                    <span className="select-none px-1 text-xs text-muted-foreground" key={`ellipsis-${idx}`}>
                      ...
                    </span>
                  ),
                )}

                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={data.page >= totalPages}
                  onClick={() => setPage(data.page + 1)}
                  size="sm"
                  variant="outline"
                >
                  {t("pagination.next")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      <AuditLogDrawer log={selectedLog} onOpenChange={setIsDrawerOpen} open={isDrawerOpen} />
    </PageContainer>
  );
}
