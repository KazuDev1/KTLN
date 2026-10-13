"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { useAuth } from "@/features/auth/auth-context";
import { money } from "@/features/analytics/analytics-format";
import { formatDate } from "@/lib/business-format";
import { displayCell, fieldLabel, statusLabel } from "@/lib/display-labels";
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
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (key) => !["history", "href", "description", "warnings"].includes(key),
  );
  if (!rows.length)
    return (
      <p className="rounded border border-dashed p-6 text-muted-foreground">
        {t("empty")}
      </p>
    );
  return (
    <div className="overflow-x-auto rounded border">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-muted text-left">
          <tr>
            {columns.map((key) => (
              <th className="p-3 whitespace-nowrap" key={key}>
                {t.has(`fields.${key}`) ? t(`fields.${key}`) : fieldLabel(key)}
              </th>
            ))}
            <th className="p-3">{t("detail")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              className="border-t hover:bg-muted/30"
              key={String(row.id ?? row.entityId ?? index)}
            >
              {columns.map((key) => (
                <td className="max-w-xs break-words p-3" key={key}>
                  {["status", "mismatch", "reconciliationStatus", "disbursementStatus"].includes(
                    key,
                  ) ? (
                    <Badge variant="outline" title={displayValue(row[key])}>{key === "status" && row.borrowerId != null ? statusLabel(row[key], "loan") : t.has(`statuses.${displayValue(row[key])}`) ? t(`statuses.${displayValue(row[key])}`) : statusLabel(row[key])}</Badge>
                  ) : row.currency === "VND" &&
                    /^(value|amount|principal|interest|penalty|fee|balance|outstandingPrincipal|netAmount|totalAmount|fundedAmount)$/.test(
                      key,
                    ) &&
                    row[key] != null ? (
                    money(displayValue(row[key]))
                  ) : (
                    /^(createdAt|updatedAt|observedAt|generatedAt|signedAt|dueDate|fromDate|lastSyncedAt|lastEventAt|submittedAt|fundedAt|actualDisbursementDate|completedAt)$/.test(key) && row[key] != null ? formatDate(row[key])
                    : key === "id" && row.timeBasis != null && t.has(`metrics.${displayValue(row[key])}`) ? t(`metrics.${displayValue(row[key])}`)
                    : key === "source" && t.has(`sources.${displayValue(row[key])}`) ? t(`sources.${displayValue(row[key])}`)
                    : key === "timeBasis" && row[key] === "all history; completedAt" ? t("allHistoryCompleted")
                    : displayCell(key, row[key], row.borrowerId != null ? "loan" : "", String(row.currency ?? "VND"))
                  )}
                </td>
              ))}
              <td className="p-3">
                {onSelect ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onSelect(row)}
                  >
                    {actionLabel ?? t("detail")}
                  </Button>
                ) : rowHref(row) ? (
                  <Link className="text-primary underline" href={rowHref(row)!}>
                    {t("detail")}
                  </Link>
                ) : (
                  "—"
                )}
                {onSelect && rowHref(row) && (
                  <Link
                    className="ml-3 text-primary underline"
                    href={rowHref(row)!}
                  >
                    {t("detail")}
                  </Link>
                )}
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
              <select
                aria-label={t("fields.status")}
                className="rounded border bg-background p-2"
                value={supportStatus}
                onChange={(event) => {
                  setPage(1);
                  setSupportStatus(event.target.value);
                }}
              >
                <option value="">{t("allStatuses")}</option>
                {[
                  "OPEN",
                  "IN_REVIEW",
                  "WAITING_FOR_INFORMATION",
                  "RESOLVED",
                  "REJECTED",
                  "CLOSED",
                ].map((status) => (
                  <option key={status} value={status}>
                    {t.has(`statuses.${status}`)
                      ? t(`statuses.${status}`)
                      : status}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("fields.type")}
                className="rounded border bg-background p-2"
                value={supportType}
                onChange={(event) => {
                  setPage(1);
                  setSupportType(event.target.value);
                }}
              >
                <option value="">{t("allTypes")}</option>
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
                  <option key={type} value={type}>
                    {t.has(`types.${type}`) ? t(`types.${type}`) : type}
                  </option>
                ))}
              </select>
              <Input
                aria-label={t("fields.assigneeId")}
                placeholder={t("fields.assigneeId")}
                className="w-48"
                value={assignee}
                onChange={(event) => {
                  setPage(1);
                  setAssignee(event.target.value);
                }}
              />
            </>
          )}
          {filter === "read" ? (
            <select
              aria-label={t("read")}
              className="rounded border bg-background p-2"
              value={applied}
              onChange={(event) => {
                setPage(1);
                setApplied(event.target.value);
              }}
            >
              <option value="">{t("readAll")}</option>
              <option value="read">{t("readYes")}</option>
              <option value="unread">{t("readNo")}</option>
            </select>
          ) : (
            filter !== "none" && (
              <>
                <Input
                  className="w-64"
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
          <Button
            variant="outline"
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {t("total")}: {data.total} · {t("page")}: {data.page}{" "}
                  {data.asOf && `· ${formatDate(data.asOf)}`}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    {t("previous")}
                  </Button>
                  <Button
                    variant="outline"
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
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">
        {t(entity === "loan" ? "loanEvidence" : "customer360")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("localEvidence")}</p>
      {entity === "customer" && (
        <CustomerFinancialSummary key={`${kind}/${id}`} id={id} kind={kind!} />
      )}
      <div className="flex flex-wrap gap-2" role="tablist">
        {sections.map((section) => (
          <Button
            key={section}
            role="tab"
            aria-selected={section === selected}
            variant={section === selected ? "default" : "outline"}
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
