"use client";
import { formatMoney, formatDate } from "@/lib/business-format";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  HandCoins,
  TrendingUp,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import {
  FilterCard,
  FilterSearch,
  ImportExcelButton,
  ExportExcelButton,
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
import { apiRequest } from "@/services/api-client";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { cn } from "@/lib/utils";
import { getStaffInvestments } from "../services/oversight-api";
import type { InvestmentListResponse, InvestmentItem } from "../types";
import { UserIdentifier, LoanIdentifier, TransactionIdentifier } from "@/components/ui/business-id";


const PAGE_SIZE = 20;



function statusClass(status: string) {
  if (status === "COMPLETED" || status === "ACTIVE") return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "CONFIRMED" || status === "PENDING") return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "CANCELLED" || status === "FAILED") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

export function InvestmentsPage() {
  const t = useTranslations("oversight.investments");
  const tSection = useTranslations("oversight");
  const { accessToken, hasPermission } = useAuth();
  const mutationLock = useRef(false);
  const [action, setAction] = useState<{ item: InvestmentItem; kind: "refund" | "retry-funding" } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvestmentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      setData(
        await getStaffInvestments(accessToken, {
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
          status: status || undefined,
        }),
      );
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, status, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const runAction = async () => {
    if (!accessToken || !action || mutationLock.current || reason.trim().length < 5 || reason.trim().length > 1000) return;
    if (!hasPermission(action.kind === "refund" ? "INVESTMENT_REFUND" : "FUNDING_RETRY")) return;
    mutationLock.current = true; setBusy(true); setError("");
    try {
      await apiRequest(`/api/v1/staff/investments/${encodeURIComponent(action.item.id)}/${action.kind}`, {
        accessToken, method: "POST", body: JSON.stringify({ reason: reason.trim() }),
      });
      setAction(null); setReason(""); await load();
    } catch (caught) { setError(financialActionErrorMessage(caught, "Không thể thực hiện thao tác.")); }
    finally { mutationLock.current = false; setBusy(false); }
  };

  const columns = [
    t("columns.createdAt"),
    t("columns.investor"),
    t("columns.loan"),
    t("columns.amount"),
    t("columns.fundingProgress"),
    t("columns.status"),
    t("columns.blockchain"),
    "Thao tác",
  ];

  const handleExport = () => {
    if (!data?.items.length) return;
    exportToExcel(
      `danh_sach_dau_tu_trang_${data.page}`,
      columns.slice(0, 6),
      data.items.map((item: InvestmentItem) => [
        item.createdAt,
        item.investorName ?? item.investorId,
        item.loanId,
        item.amount ?? "",
        item.fundingPercentage == null ? "" : `${Number(item.fundingPercentage).toFixed(0)}%`,
        item.status,
      ]),
    );
  };

  const summaryCards = [
    {
      key: "committedAmount" as const,
      label: t("kpis.committedAmount"),
      value: formatMoney(data?.summary.committedAmount),
      icon: HandCoins,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
    },
    {
      key: "activeLoanCount" as const,
      label: t("kpis.activeLoanCount"),
      value: data ? String(data.summary.activeLoanCount) : "—",
      icon: TrendingUp,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
    },
    {
      key: "total" as const,
      label: t("kpis.total"),
      value: data ? String(data.total) : "—",
      icon: Coins,
      cardClass: "border-l-4 border-l-primary bg-primary/5",
      iconClass: "text-primary",
      iconBgClass: "rounded-[var(--radius-sm)] bg-primary/10 p-2",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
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

      {action && (
        <Card className="space-y-3 p-4 border shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {action.kind === "refund" ? "Hoàn tiền khoản đầu tư" : "Thử lại góp vốn vào khoản vay"}
              </p>
              <p className="text-xs text-muted-foreground">
                Nhà đầu tư: <span className="font-medium text-foreground">{action.item.investorName ?? action.item.investorId}</span> · Số tiền: <strong className="text-foreground">{formatMoney(action.item.amount)}</strong>
              </p>
            </div>
            <span className="font-mono text-xs text-muted-foreground" title={action.item.id}>
              Mã: {action.item.id.slice(0, 10)}…{action.item.id.slice(-5)}
            </span>
          </div>
          <textarea
            className="w-full rounded border p-2 text-xs bg-background"
            aria-label="Lý do thao tác"
            value={reason}
            maxLength={1000}
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Lý do (5–1000 ký tự)"
          />
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={busy || reason.trim().length < 5} onClick={() => void runAction()}>
              Xác nhận
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction(null)}>
              Hủy
            </Button>
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </Card>
      )}
      <FilterCard>
        <FilterSearch
          label={t("filters.search")}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder={t("filters.search")}
          value={search}
        />
        <div className="min-w-[180px] grow shrink-0 sm:grow-0">
          <Select
            onValueChange={(value) => {
              setStatus(value === "__all__" ? "" : value);
              setPage(1);
            }}
            value={status || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.status")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allStatuses")}</SelectItem>
              {["PENDING", "CONFIRMED", "ACTIVE", "COMPLETED", "CANCELLED", "FAILED", "TRANSFERRED", "REFUND_PENDING", "REFUND_RECONCILIATION", "REFUNDED"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`status.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !data?.items.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("title")}
          sampleRow={["2026-08-23T09:30:00Z", "Nguyễn Văn A", "LN-2026-0001", 50000000, "100%", "PENDING"]}
          templateFilename="mau_import_dau_tu"
          templateHeaders={columns.slice(0, 6)}
          templateSheet="Đầu tư"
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
              <EmptyState message={t("empty")} />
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
                  {data.items.map((item, index) => (
                    <tr className="group transition-colors duration-150 hover:bg-primary-soft/25" key={item.id}>
                      <td className="px-4 py-3 text-center font-mono text-xs font-medium text-muted-foreground">
                        {((data?.page ?? 1) - 1) * (data?.limit ?? PAGE_SIZE) + index + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <UserIdentifier
                          id={item.investorId}
                          name={item.investorName}
                          email={item.investorEmail}
                          href={`/investors/${encodeURIComponent(item.investorId)}`}
                          kind="investor"
                        />
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <LoanIdentifier
                          loanId={item.loanId}
                          referenceCode={item.referenceCode}
                          status={item.loanStatus}
                          href={`/loans/${encodeURIComponent(item.loanId)}`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-foreground">{formatMoney(item.amount)}</td>
                      <td className="px-4 py-3">
                        {item.fundingPercentage != null ? (
                          <div className="min-w-28">
                            <p className="text-xs font-medium">
                              {Number(item.fundingPercentage).toFixed(0)}%
                            </p>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${Math.min(100, Number(item.fundingPercentage))}%` }}
                              />
                            </div>
                          </div>
                        ) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge className={cn(statusClass(item.status), "whitespace-nowrap px-2.5 py-0.5 text-xs")} variant="outline">
                          {t(`status.${item.status}`)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <TransactionIdentifier
                          hash={item.blockchainTxId}
                          label="mã băm blockchain"
                          prefixLength={8}
                          suffixLength={6}
                        />
                      </td>
                      <td className="px-4 py-3">
                        {item.canRefund && hasPermission("INVESTMENT_REFUND") && <Button disabled={busy} size="sm" onClick={() => { setAction({ item, kind: "refund" }); setReason(""); }}>Hoàn tiền</Button>}
                        {item.canRetryFunding && hasPermission("FUNDING_RETRY") && <Button disabled={busy} size="sm" onClick={() => { setAction({ item, kind: "retry-funding" }); setReason(""); }}>Thử lại góp vốn</Button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                {tSection("pagination.summary", { page: data.page, totalPages: Math.max(1, data.totalPages), total: data.total })}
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
                  {tSection("pagination.previous")}
                </Button>

                {getPaginationPages(data.page, Math.max(1, data.totalPages)).map((pageItem, idx) =>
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
                  disabled={data.page >= Math.max(1, data.totalPages)}
                  onClick={() => setPage(data.page + 1)}
                  size="sm"
                  variant="outline"
                >
                  {tSection("pagination.next")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
