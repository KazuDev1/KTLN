"use client";
import { formatDate } from "@/lib/business-format";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, FileCheck2, FileSignature, FileText } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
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
import { getStaffContracts } from "../services/oversight-api";
import type { ContractListResponse } from "../types";
import { UserIdentifier, LoanIdentifier, TransactionIdentifier } from "@/components/ui/business-id";

const PAGE_SIZE = 20;

function statusClass(status: string) {
  if (status === "ACTIVE") return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "PENDING") return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "CANCELLED") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

export function ContractsPage() {
  const t = useTranslations("oversight.contracts");
  const tSection = useTranslations("oversight");
  const { accessToken } = useAuth();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ContractListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      setData(
        await getStaffContracts(accessToken, {
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
          status: status || undefined,
          scope: scope || undefined,
        }),
      );
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, status, scope, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const columns = [
    t("columns.createdAt"),
    t("columns.borrower"),
    t("columns.loan"),
    t("columns.scope"),
    t("columns.version"),
    t("columns.status"),
    t("columns.signature"),
    t("columns.smartCa"),
  ];

  const handleExport = () => {
    if (!data?.items.length) return;
    exportToExcel(
      `danh_sach_hop_dong_trang_${data.page}`,
      columns.slice(0, 7),
      data.items.map((item) => [
        item.createdAt,
        item.borrowerName ?? item.userId,
        item.loanId ?? "",
        t(`scope.${item.scope}`),
        `v${item.version}`,
        item.status,
        item.signatureMethod ?? "",
      ]),
    );
  };

  const summaryCards = [
    {
      key: "total",
      label: t("kpis.total"),
      value: data ? String(data.total) : "—",
      icon: FileText,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
    },
    {
      key: "signed",
      label: t("kpis.signed"),
      value: data ? String(data.summary.signedCount) : "—",
      icon: FileCheck2,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
    },
    {
      key: "pending",
      label: t("kpis.pending"),
      value: data ? String(data.summary.statusBreakdown.PENDING ?? 0) : "—",
      icon: FileSignature,
      cardClass: "border-l-4 border-l-warning bg-warning/5",
      iconClass: "text-warning",
      iconBgClass: "rounded-[var(--radius-sm)] bg-warning/10 p-2",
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
              {["PENDING", "ACTIVE", "COMPLETED", "CANCELLED"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`status.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-[180px] grow shrink-0 sm:grow-0">
          <Select
            onValueChange={(value) => {
              setScope(value === "__all__" ? "" : value);
              setPage(1);
            }}
            value={scope || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.scope")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allScopes")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allScopes")}</SelectItem>
              <SelectItem value="APPLICATION">{t("scope.APPLICATION")}</SelectItem>
              <SelectItem value="FUNDED">{t("scope.FUNDED")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !data?.items.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("title")}
          sampleRow={["2026-08-23T09:30:00Z", "Nguyễn Văn A", "LN-2026-0001", "FUNDED", "v1", "ACTIVE", "SMART_CA"]}
          templateFilename="mau_import_hop_dong"
          templateHeaders={columns.slice(0, 7)}
          templateSheet="Hợp đồng"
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
              <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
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
                        {(data.page - 1) * (data.limit ?? PAGE_SIZE) + index + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <UserIdentifier
                          id={item.userId}
                          name={item.borrowerName}
                          email={item.borrowerEmail}
                          href={`/borrowers/${encodeURIComponent(item.userId)}`}
                          kind="borrower"
                        />
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <LoanIdentifier
                          loanId={item.loanId}
                          status={item.loanStatus}
                          href={item.loanId ? `/loans/${encodeURIComponent(item.loanId)}` : undefined}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{t(`scope.${item.scope}`)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">v{item.version}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge className={cn(statusClass(item.status), "whitespace-nowrap px-2.5 py-0.5 text-xs")} variant="outline">
                          {t(`status.${item.status}`)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        {item.signatureMethod ? t(`signature.${item.signatureMethod}`) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <TransactionIdentifier
                          hash={item.smartCaTransactionId}
                          label="mã giao dịch SmartCA"
                          prefixLength={8}
                          suffixLength={5}
                        />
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
