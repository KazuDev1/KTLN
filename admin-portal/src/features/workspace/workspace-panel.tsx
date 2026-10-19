"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/business-format";
import { displayCell, fieldLabel, statusLabel } from "@/lib/display-labels";
import { CopyableId } from "@/components/ui/copyable-id";
import {
  workspaceRequest,
  displayValue,
  rowHref,
  type Row,
  type WorkspaceList,
} from "./workspace-api";

export function WorkspaceTable({
  rows,
  onSelect,
  actionLabel,
}: {
  rows: Row[];
  onSelect?: (row: Row) => void;
  actionLabel?: string;
}) {
  const t = useTranslations("workspace");

  // Check if all rows share the same borrowerId or investorId (scoped to customer workspace)
  const firstBorrower = rows[0]?.borrowerId;
  const isUniformBorrower = rows.length > 0 && rows.every((r) => r.borrowerId === firstBorrower);
  const firstInvestor = rows[0]?.investorId;
  const isUniformInvestor = rows.length > 0 && rows.every((r) => r.investorId === firstInvestor);

  let rawColumns = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (key) => !["history", "href", "description", "warnings"].includes(key),
  );

  // If borrowerId or investorId is identical across all rows in customer workspace, omit it to avoid clutter
  if (isUniformBorrower) {
    rawColumns = rawColumns.filter((k) => k !== "borrowerId");
  }
  if (isUniformInvestor) {
    rawColumns = rawColumns.filter((k) => k !== "investorId");
  }

  // Position primary identifier (id) first
  if (rawColumns.includes("id")) {
    rawColumns = ["id", ...rawColumns.filter((k) => k !== "id")];
  }
  const columns = rawColumns;

  if (!rows.length)
    return (
      <p className="rounded border border-dashed p-6 text-muted-foreground">
        {t("empty")}
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-lg border border-border shadow-2xs scrollbar-thin">
      <table className="w-full min-w-[720px] text-sm border-collapse">
        <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/45 text-left text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          <tr>
            {columns.map((key) => (
              <th className="px-4 py-3 whitespace-nowrap text-xs font-semibold text-muted-foreground uppercase tracking-wider" key={key}>
                {t.has(`fields.${key}`) ? t(`fields.${key}`) : fieldLabel(key)}
              </th>
            ))}
            <th className="px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right whitespace-nowrap min-w-[120px]">
              {t("detail")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              className="border-b border-border/60 transition-colors hover:bg-primary-soft/25 duration-150"
              key={String(row.id ?? row.entityId ?? index)}
            >
              {columns.map((key) => {
                const val = row[key];
                const isIdField = key === "id" || key.endsWith("Id");
                const isLongCode = typeof val === "string" && val.length > 14 && /^[a-zA-Z0-9_-]+$/.test(val);

                return (
                  <td className="max-w-xs break-words px-4 py-3 text-xs" key={key}>
                    {["status", "mismatch", "reconciliationStatus", "disbursementStatus"].includes(
                      key,
                    ) ? (
                      <Badge variant="outline" title={displayValue(val)}>
                        {key === "status" && row.borrowerId != null
                          ? statusLabel(val, "loan")
                          : t.has(`statuses.${displayValue(val)}`)
                          ? t(`statuses.${displayValue(val)}`)
                          : statusLabel(val)}
                      </Badge>
                    ) : row.currency === "VND" &&
                      /^(value|amount|principal|interest|penalty|fee|balance|outstandingPrincipal|netAmount|totalAmount|fundedAmount)$/.test(
                        key,
                      ) &&
                      val != null ? (
                      formatMoney(displayValue(val))
                    ) : /^(createdAt|updatedAt|observedAt|generatedAt|signedAt|dueDate|fromDate|lastSyncedAt|lastEventAt|submittedAt|fundedAt|actualDisbursementDate|completedAt)$/.test(
                        key,
                      ) && val != null ? (
                      formatDate(val)
                    ) : key === "id" && row.timeBasis != null && t.has(`metrics.${displayValue(val)}`) ? (
                      t(`metrics.${displayValue(val)}`)
                    ) : key === "source" && t.has(`sources.${displayValue(val)}`) ? (
                      t(`sources.${displayValue(val)}`)
                    ) : key === "timeBasis" && val === "all history; completedAt" ? (
                      t("allHistoryCompleted")
                    ) : (isIdField || isLongCode) && typeof val === "string" ? (
                      <CopyableId
                        id={val}
                        label={t.has(`fields.${key}`) ? t(`fields.${key}`) : fieldLabel(key)}
                        maxLength={14}
                        prefixLength={8}
                        suffixLength={4}
                      />
                    ) : (
                      displayCell(
                        key,
                        val,
                        row.borrowerId != null ? "loan" : "",
                        String(row.currency ?? "VND"),
                      )
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <div className="flex items-center justify-end gap-1.5">
                  {onSelect && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7.5 px-2.5 text-xs font-medium hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150"
                      onClick={() => onSelect(row)}
                    >
                      {actionLabel ?? t("detail")}
                    </Button>
                  )}
                  {rowHref(row) ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="group/btn h-7.5 px-3 text-xs font-medium gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150 shadow-2xs"
                    >
                      <Link href={rowHref(row)!} className="inline-flex items-center gap-1.5">
                        <span>{t("detail")}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:text-primary" />
                      </Link>
                    </Button>
                  ) : !onSelect ? (
                    <span className="text-xs text-muted-foreground/60">—</span>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WorkspacePanel({
  path,
  title,
  filter = "status",
  onSelect,
  actionLabel,
  refreshKey = 0,
}: {
  path: string;
  title: string;
  filter?: "status" | "read" | "search" | "none";
  onSelect?: (row: Row) => void;
  actionLabel?: string;
  refreshKey?: number;
}) {
  const t = useTranslations("workspace");
  const { accessToken } = useAuth();
  const [page, setPage] = useState(1);
  const [value, setValue] = useState("");
  const [applied, setApplied] = useState("");
  const [data, setData] = useState<WorkspaceList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [supportStatus, setSupportStatus] = useState("");
  const [supportType, setSupportType] = useState("");
  const [assignee, setAssignee] = useState("");
  const sequence = useRef(0);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!accessToken) return;
      const current = ++sequence.current;
      setLoading(true);
      setError("");
      try {
        const query = new URLSearchParams({
          page: String(page),
          limit: path === "sync-drift" ? "10" : "20",
        });
        if (filter !== "none" && applied) query.set(filter, applied);
        if (path === "support") {
          if (supportStatus) query.set("status", supportStatus);
          if (supportType) query.set("type", supportType);
          if (assignee) query.set("assigneeId", assignee);
        }
        const result = await workspaceRequest<WorkspaceList>(
          `${path}?${query}`,
        );
        if (!signal?.aborted && current === sequence.current) setData(result);
      } catch {
        if (!signal?.aborted && current === sequence.current) {
          setData(null);
          setError(t("error"));
        }
      } finally {
        if (!signal?.aborted && current === sequence.current) setLoading(false);
      }
    },
    [
      accessToken,
      applied,
      filter,
      page,
      path,
      t,
      supportStatus,
      supportType,
      assignee,
    ],
  );
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, refreshKey]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <div className="flex flex-wrap gap-2">
          {path === "support" && (
            <>
              <div className="min-w-[160px]">
                <Select
                  value={supportStatus || "__all__"}
                  onValueChange={(val) => {
                    setPage(1);
                    setSupportStatus(val === "__all__" ? "" : val);
                  }}
                >
                  <SelectTrigger aria-label={t("fields.status")} className="h-9 w-full text-xs">
                    <SelectValue placeholder={t("allStatuses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">{t("allStatuses")}</SelectItem>
                    {[
                      "OPEN",
                      "IN_REVIEW",
                      "WAITING_FOR_INFORMATION",
                      "RESOLVED",
                      "REJECTED",
                      "CLOSED",
                    ].map((status) => (
                      <SelectItem key={status} value={status}>
                        {t.has(`statuses.${status}`)
                          ? t(`statuses.${status}`)
                          : status}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="min-w-[160px]">
                <Select
                  value={supportType || "__all__"}
                  onValueChange={(val) => {
                    setPage(1);
                    setSupportType(val === "__all__" ? "" : val);
                  }}
                >
                  <SelectTrigger aria-label={t("fields.type")} className="h-9 w-full text-xs">
                    <SelectValue placeholder={t("allTypes")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">{t("allTypes")}</SelectItem>
                    {[
                      "LOAN",
                      "SCHEDULE",
                      "DISBURSEMENT",
                      "PAYMENT",
                      "REFUND",
                      "PAYOUT",
                      "COMPLAINT",
                      "DOCUMENT",
                      "OTHER",
                    ].map((type) => (
                      <SelectItem key={type} value={type}>
                        {t.has(`types.${type}`) ? t(`types.${type}`) : type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Input
                aria-label={t("fields.assigneeId")}
                placeholder={t("fields.assigneeId")}
                className="h-9 w-48 text-xs"
                value={assignee}
                onChange={(event) => {
                  setPage(1);
                  setAssignee(event.target.value);
                }}
              />
            </>
          )}
          {filter === "read" ? (
            <div className="min-w-[140px]">
              <Select
                value={applied || "__all__"}
                onValueChange={(val) => {
                  setPage(1);
                  setApplied(val === "__all__" ? "" : val);
                }}
              >
                <SelectTrigger aria-label={t("read")} className="h-9 w-full text-xs">
                  <SelectValue placeholder={t("readAll")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("readAll")}</SelectItem>
                  <SelectItem value="read">{t("readYes")}</SelectItem>
                  <SelectItem value="unread">{t("readNo")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : (
            filter !== "none" && (
              <>
                <Input
                  className="h-9 w-64 text-xs"
                  aria-label={t("filter")}
                  placeholder={t(filter)}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      setPage(1);
                      setApplied(value.trim());
                    }
                  }}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 text-xs"
                  onClick={() => {
                    setPage(1);
                    setApplied(value.trim());
                  }}
                >
                  {t("filter")}
                </Button>
              </>
            )
          )}
          {(Boolean(supportStatus) || Boolean(supportType) || Boolean(assignee) || Boolean(applied) || Boolean(value)) ? (
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs"
              onClick={() => {
                setPage(1);
                setSupportStatus("");
                setSupportType("");
                setAssignee("");
                setApplied("");
                setValue("");
              }}
            >
              Đặt lại
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="h-9 px-3 text-xs"
            disabled={loading}
            onClick={() => void load()}
          >
            {t("refresh")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <TableSkeleton rows={4} />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : (
          data && (
            <>
              {(data.status === "UNAVAILABLE" ||
                data.runtimeStatus === "UNAVAILABLE") && (
                <div
                  role="status"
                  className="rounded border border-warning/40 bg-warning/10 p-3"
                >
                  <strong>{t("unavailable")}</strong>
                  <p>{data.reason}</p>
                </div>
              )}
              {data.truncated && <p role="status">{t("bounded")}</p>}
              <WorkspaceTable
                rows={data.items}
                onSelect={onSelect}
                actionLabel={actionLabel}
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
                <span>
                  {t("total")}: <span className="font-semibold text-foreground">{data.total}</span> · {t("page")}: <span className="font-semibold text-foreground">{data.page}</span>{" "}
                  {data.asOf && `· ${formatDate(data.asOf)}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 px-3 text-xs font-medium"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    {t("previous")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 px-3 text-xs font-medium"
                    disabled={page * data.limit >= data.total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t("next")}
                  </Button>
                </div>
              </div>
            </>
          )
        )}
      </CardContent>
    </Card>
  );
}

export function RelatedWorkspace({
  entity,
  id,
  kind,
}: {
  entity: "customer" | "loan";
  id: string;
  kind?: "borrower" | "investor";
}) {
  const t = useTranslations("workspace");
  const { hasPermission } = useAuth();
  const sections =
    entity === "loan"
      ? ["payments", "investors", "contracts", "documents", "movements"]
      : kind === "borrower"
        ? ["loans", "payments", "contracts", "savings"]
        : [
            "investments",
            "payments",
            "contracts",
            "savings",
            "transfers",
            "settlements",
          ];
  if (hasPermission("SYSTEM_CONFIG_MANAGE")) sections.push("activity");
  const [selected, setSelected] = useState(sections[0]);
  const path =
    entity === "loan"
      ? `loans/${encodeURIComponent(id)}/${selected}`
      : `customers/${kind}/${encodeURIComponent(id)}/${selected}`;
  if (!hasPermission("FINANCIAL_DATA_READ")) return null;
  return (
    <section className="space-y-3 pt-2">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {t(entity === "loan" ? "loanEvidence" : "customer360")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("localEvidence")}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-border/80 pb-2.5" role="tablist">
        {sections.map((section) => (
          <Button
            key={section}
            role="tab"
            size="sm"
            aria-selected={section === selected}
            variant={section === selected ? "default" : "outline"}
            className="h-8 text-xs font-medium"
            onClick={() => setSelected(section)}
          >
            {t(`sections.${section}`)}
          </Button>
        ))}
      </div>

      <WorkspacePanel
        key={path}
        path={path}
        title={t(`sections.${selected}`)}
        filter={selected === "activity" ? "none" : "status"}
      />

      {entity === "customer" && (
        <details className="rounded-lg border border-border/70 bg-card overflow-hidden">
          <summary className="cursor-pointer px-3.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors">
            Đối soát số liệu thanh toán tích lũy (Bằng chứng cục bộ tại hệ thống)
          </summary>
          <div className="border-t border-border/60 p-3 bg-muted/10">
            <CustomerFinancialSummary key={`${kind}/${id}`} id={id} kind={kind!} />
          </div>
        </details>
      )}
    </section>
  );
}

function CustomerFinancialSummary({
  id,
  kind,
}: {
  id: string;
  kind: "borrower" | "investor";
}) {
  const t = useTranslations("workspace");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    workspaceRequest<{ metrics: Row[] }>(
      `customers/${kind}/${encodeURIComponent(id)}/financial-summary`,
    )
      .then((result) => {
        if (alive) {
          setRows(
            result.metrics.map((metric) => ({
              ...metric,
              label: t(`metrics.${String(metric.id)}`),
            })),
          );
          setError(false);
        }
      })
      .catch(() => {
        if (alive) setError(true);
      });
    return () => {
      alive = false;
    };
  }, [id, kind, t]);
  return (
    <div className="rounded border p-3">
      <p className="mb-3 text-sm">{t("localEvidence")}</p>
      {error ? (
        <p role="alert">{t("unavailable")}</p>
      ) : !rows.length ? (
        <TableSkeleton rows={2} />
      ) : (
        <WorkspaceTable rows={rows} />
      )}
    </div>
  );
}
