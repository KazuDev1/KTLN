"use client";
import { formatMoney, formatDate, loanStatusLabel } from "@/lib/business-format";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Coins,
  HandCoins,
  TrendingUp,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { semanticBadgeClass } from "@/lib/status-badge";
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
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import { apiRequest } from "@/services/api-client";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { cn } from "@/lib/utils";
import { getStaffInvestments } from "../services/oversight-api";
import type { InvestmentListResponse, InvestmentItem, InvestmentLoanGroup } from "../types";
import { UserIdentifier, LoanIdentifier, TransactionIdentifier } from "@/components/ui/business-id";


const PAGE_SIZE = 20;



function statusClass(status: string) {
  return semanticBadgeClass(
    status,
    status === "CONFIRMED" || status === "TRANSFERRED" ? "info" : undefined,
  );
}

function investmentOperationalNote(item: InvestmentItem): string | null {
  if (item.status !== "CANCELLED") return null;
  if (item.refundState === "PENDING") return "Đang hoàn tiền";
  if (item.refundState === "RECONCILIATION_REQUIRED") return "Cần đối soát hoàn tiền";
  if (item.fundingState === "FAILED") return "Góp vốn lỗi";
  return null;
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
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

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
          groupBy: "loan",
        }),
      );
      setExpandedGroups(new Set());
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, status, t]);

  const groups = useMemo<InvestmentLoanGroup[]>(() => {
    if (!data) return [];
    if (data.groups) return data.groups;
    const byLoan = new Map<string, InvestmentItem[]>();
    for (const item of data.items) {
      const list = byLoan.get(item.loanId);
      if (list) list.push(item);
      else byLoan.set(item.loanId, [item]);
    }
    return Array.from(byLoan.entries()).map(([loanId, groupItems]) => {
      const first = groupItems[0];
      return {
        loanId,
        referenceCode: first?.referenceCode ?? null,
        loanStatus: first?.loanStatus ?? null,
        loanAmount: first?.loanAmount ?? null,
        loanFundedAmount: first?.loanFundedAmount ?? null,
        fundingPercentage: first?.fundingPercentage ?? null,
        investmentCount: groupItems.length,
        totalAmount: groupItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
        latestCreatedAt: first?.createdAt ?? null,
        items: groupItems,
      };
    });
  }, [data]);

  const allExpanded = groups.length > 0 && groups.every((group) => expandedGroups.has(group.loanId));

  const toggleGroup = (loanId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(loanId)) next.delete(loanId);
      else next.add(loanId);
      return next;
    });
  };

  const toggleAllGroups = () => {
    setExpandedGroups(allExpanded ? new Set() : new Set(groups.map((group) => group.loanId)));
  };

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
    const exportItems = data?.items?.length ? data.items : groups.flatMap((g) => g.items);
    if (!exportItems.length || !data) return;
    exportToExcel(
      `danh_sach_dau_tu_trang_${data.page}`,
      columns.slice(0, 6),
      exportItems.map((item: InvestmentItem) => [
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
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
    },
    {
      key: "activeLoanCount" as const,
      label: t("kpis.activeLoanCount"),
      value: data ? String(data.summary.activeLoanCount) : "—",
      icon: TrendingUp,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "total" as const,
      label: t("kpis.total"),
      value: data ? String(data.total) : "—",
      icon: Coins,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader title={t("title")} />

      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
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
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {action.kind === "refund" ? "Hoàn tiền khoản đầu tư" : "Thử lại góp vốn vào khoản vay"}
              </p>
              <p className="text-xs text-muted-foreground">
                Nhà đầu tư: <span className="font-medium text-foreground">{action.item.investorName ?? action.item.investorId}</span> · Số tiền: <strong className="text-foreground tabular-nums">{formatMoney(action.item.amount)}</strong>
              </p>
            </div>
            <span className="font-mono text-xs text-muted-foreground" title={action.item.id}>
              Mã: {action.item.id.slice(0, 10)}…{action.item.id.slice(-5)}
            </span>
          </div>
          <Textarea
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
            setExpandedGroups(new Set());
          }}
          placeholder={t("filters.search")}
          value={search}
        />
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:grow-0">
          <Select
            onValueChange={(value) => {
              setStatus(value === "__all__" ? "" : value);
              setPage(1);
              setExpandedGroups(new Set());
            }}
            value={status || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.status")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allStatuses")}</SelectItem>
              {["CONFIRMED", "ACTIVE", "COMPLETED", "TRANSFERRED", "CANCELLED"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`status.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {groups.length > 0 ? (
          <Button className="h-9 text-xs" onClick={toggleAllGroups} size="sm" variant="outline">
            {allExpanded ? "Thu gọn tất cả" : "Mở tất cả"}
          </Button>
        ) : null}
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !groups.length} onClick={handleExport} />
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
        ) : !groups.length ? (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState message={t("empty")} />
            </div>
          </Card>
        ) : (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
              <Table className="min-w-[1040px]">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-12 text-center">STT</TableHead>
                    <TableHead>Khoản vay / Nhà đầu tư</TableHead>
                    <TableHead className="text-right">Số tiền</TableHead>
                    <TableHead>Tiến độ gọi vốn</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Giao dịch blockchain</TableHead>
                    <TableHead>Thời điểm</TableHead>
                    <TableHead className="text-right">Thao tác</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups.map((group, groupIndex) => {
                    const rowNumber = ((data?.page ?? 1) - 1) * (data?.limit ?? PAGE_SIZE) + groupIndex + 1;
                    const isExpanded = expandedGroups.has(group.loanId);
                    const confirmedTxCount = group.items.filter(
                      (item) => Boolean(item.blockchainTxId && item.blockchainTxId.trim().length > 0),
                    ).length;

                    return (
                      <Fragment key={group.loanId}>
                        <TableRow
                          className="cursor-pointer bg-card hover:bg-muted/40"
                          onClick={() => toggleGroup(group.loanId)}
                        >
                          <TableCell className="text-center font-mono text-xs font-medium tabular-nums text-muted-foreground">
                            {rowNumber}
                          </TableCell>
                          <TableCell className="min-w-[220px] font-semibold whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                              )}
                              <span>Khoản vay</span>
                              <span className="font-normal" onClick={(event) => event.stopPropagation()}>
                                <LoanIdentifier
                                  loanId={group.loanId}
                                  referenceCode={group.referenceCode}
                                  href={`/loans/${encodeURIComponent(group.loanId)}`}
                                  showStatusBadge={false}
                                  className="max-w-none"
                                />
                              </span>
                              <span className="font-normal text-muted-foreground">
                                ({group.investmentCount})
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">
                            <div className="font-semibold text-foreground">
                              {formatMoney(group.totalAmount)}
                            </div>
                            {group.loanAmount != null ? (
                              <div className="text-[11px] text-muted-foreground">
                                Mục tiêu: {formatMoney(group.loanAmount)}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {group.fundingPercentage != null ? (
                              <div className="min-w-28">
                                <p className="text-xs font-medium tabular-nums">
                                  {Number(group.fundingPercentage).toFixed(0)}%
                                </p>
                                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full rounded-full bg-primary"
                                    style={{ width: `${Math.min(100, Number(group.fundingPercentage))}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {group.loanStatus ? (
                              <Badge
                                className={cn(semanticBadgeClass(group.loanStatus), "whitespace-nowrap")}
                                variant="outline"
                              >
                                {loanStatusLabel(group.loanStatus)}
                              </Badge>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {confirmedTxCount > 0 ? (
                              <Badge
                                className={cn(
                                  semanticBadgeClass(
                                    confirmedTxCount === group.investmentCount ? "APPROVED" : "PENDING",
                                    confirmedTxCount === group.investmentCount ? "success" : "warning",
                                  ),
                                  "whitespace-nowrap",
                                )}
                                variant="outline"
                              >
                                {confirmedTxCount}/{group.investmentCount} đã lưu
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                            {formatDate(group.latestCreatedAt)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">
                            {isExpanded ? "Thu gọn" : "Mở rộng"}
                          </TableCell>
                        </TableRow>

                        {isExpanded
                          ? group.items.map((item, itemIndex) => (
                              <TableRow
                                key={item.id}
                                className="bg-slate-50 hover:bg-slate-100/80 dark:bg-slate-900/50 dark:hover:bg-slate-800/60"
                              >
                                <TableCell className="border-l-2 border-l-primary/50 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
                                  {`${rowNumber}.${itemIndex + 1}`}
                                </TableCell>
                                <TableCell className="min-w-[200px] pl-8">
                                  <UserIdentifier
                                    id={item.investorId}
                                    name={item.investorName}
                                    email={item.investorEmail}
                                    href={`/investors/${encodeURIComponent(item.investorId)}`}
                                    kind="investor"
                                  />
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
                                  {formatMoney(item.amount)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                                  {group.loanAmount && item.amount
                                    ? `${((item.amount / group.loanAmount) * 100).toFixed(1)}% khoản đầu tư`
                                    : "—"}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  <Badge
                                    className={cn(statusClass(item.status), "whitespace-nowrap")}
                                    variant="outline"
                                  >
                                    {t(`status.${item.status}`)}
                                  </Badge>
                                  {investmentOperationalNote(item) ? (
                                    <span className="mt-1 block text-[11px] text-muted-foreground">
                                      {investmentOperationalNote(item)}
                                    </span>
                                  ) : null}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  <TransactionIdentifier
                                    hash={item.blockchainTxId}
                                    label="mã băm blockchain"
                                    prefixLength={8}
                                    suffixLength={6}
                                  />
                                </TableCell>
                                <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                                  {formatDate(item.createdAt)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right">
                                  {item.canRefund && hasPermission("INVESTMENT_REFUND") ? (
                                    <Button
                                      disabled={busy}
                                      size="sm"
                                      className="h-8 text-xs"
                                      onClick={() => {
                                        setAction({ item, kind: "refund" });
                                        setReason("");
                                      }}
                                    >
                                      Hoàn tiền
                                    </Button>
                                  ) : null}
                                  {item.canRetryFunding && hasPermission("FUNDING_RETRY") ? (
                                    <Button
                                      disabled={busy}
                                      size="sm"
                                      className="h-8 text-xs"
                                      onClick={() => {
                                        setAction({ item, kind: "retry-funding" });
                                        setReason("");
                                      }}
                                    >
                                      Thử lại góp vốn
                                    </Button>
                                  ) : null}
                                </TableCell>
                              </TableRow>
                            ))
                          : null}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                Trang {data?.page ?? 1}/{Math.max(1, data?.totalPages ?? 1)} ·{" "}
                {(data?.totalGroups ?? groups.length).toLocaleString("vi-VN")} khoản vay (
                {(data?.total ?? 0).toLocaleString("vi-VN")} lượt đầu tư)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={(data?.page ?? 1) <= 1}
                  onClick={() => {
                    setPage(Math.max(1, (data?.page ?? 1) - 1));
                    setExpandedGroups(new Set());
                  }}
                  size="sm"
                  variant="outline"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {tSection("pagination.previous")}
                </Button>

                <PaginationPageButtons
                  page={data?.page ?? 1}
                  totalPages={Math.max(1, data?.totalPages ?? 1)}
                  onPageChange={(nextPage) => {
                    setPage(nextPage);
                    setExpandedGroups(new Set());
                  }}
                />

                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={(data?.page ?? 1) >= Math.max(1, data?.totalPages ?? 1)}
                  onClick={() => {
                    setPage((data?.page ?? 1) + 1);
                    setExpandedGroups(new Set());
                  }}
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
