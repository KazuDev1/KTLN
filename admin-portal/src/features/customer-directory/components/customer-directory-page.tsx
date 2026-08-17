"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Download,
  Eye,
  Filter,
  PiggyBank,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { appToast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { useAuth } from "@/features/auth/auth-context";
import {
  getBorrowers,
  getInvestors,
} from "../services/customer-directory-api";
import type {
  BorrowerListItem,
  BorrowerSummary,
  CustomerKind,
  CustomerQuery,
  InvestorListItem,
  InvestorSummary,
  CustomerListResponse,
} from "../types";

const PAGE_SIZE = 10;
const money = new Intl.NumberFormat("vi-VN");
type DirectoryResponse = CustomerListResponse<BorrowerListItem, BorrowerSummary> | CustomerListResponse<InvestorListItem, InvestorSummary>;

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function formatMoney(value: number) {
  return `${money.format(value)} ₫`;
}

function badgeClass(value: string | null, kind: "status" | "ekyc" | "credit" = "status") {
  if (kind === "ekyc") {
    if (value === "APPROVED") return "border-success/30 bg-success/10 text-success";
    if (value === "REJECTED" || value === "EXPIRED") return "border-destructive/30 bg-destructive/10 text-destructive";
    if (value === "PENDING" || value === "SUBMITTED" || value === "UNDER_REVIEW" || value === "MANUAL_REVIEW" || value === "IN_PROGRESS") return "border-warning/30 bg-warning/10 text-warning";
    return "border-border bg-muted text-muted-foreground";
  }
  if (kind === "credit") {
    if (value === "GOOD" || value === "VERY_GOOD" || value === "EXCELLENT") return "border-success/30 bg-success/10 text-success";
    if (value === "FAIR" || value === "AVERAGE") return "border-warning/30 bg-warning/10 text-warning";
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (value === "ACTIVE") return "border-success/30 bg-success/10 text-success";
  if (value === "DISABLED" || value === "SUSPENDED" || value === "LOCKED") return "border-destructive/30 bg-destructive/10 text-destructive";
  return "border-border bg-muted text-muted-foreground";
}

function getPaginationPages(current: number, total: number): (number | string)[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "...", total];
  }
  if (current >= total - 3) {
    return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "...", current - 1, current, current + 1, "...", total];
}

function exportToExcel(kind: CustomerKind, items: (BorrowerListItem | InvestorListItem)[]) {
  if (!items || !items.length) {
    appToast.error({ title: "Không có dữ liệu để xuất Excel" });
    return;
  }

  const BOM = "\uFEFF";
  let csvContent = "";

  if (kind === "borrower") {
    const headers = [
      "STT",
      "Mã ID",
      "Họ và tên",
      "Số điện thoại",
      "Email",
      "Trạng thái eKYC",
      "Điểm tín dụng",
      "Hạng tín dụng",
      "Hạn mức vay (VND)",
      "Số khoản vay",
      "Số khoản vay hoạt động",
      "Ngày tham gia",
      "Trạng thái tài khoản",
    ];
    csvContent += headers.join(",") + "\n";

    items.forEach((item, index) => {
      const b = item as BorrowerListItem;
      const row = [
        index + 1,
        `"${b.id}"`,
        `"${b.fullName ?? ""}"`,
        `"${b.phoneNumber ?? ""}"`,
        `"${b.email ?? ""}"`,
        `"${b.ekycStatus ?? ""}"`,
        b.creditScore ?? "",
        `"${b.creditRating ?? ""}"`,
        b.creditLimit ?? 0,
        b.loanCount ?? 0,
        b.activeLoanCount ?? 0,
        `"${b.createdAt ? new Date(b.createdAt).toLocaleDateString("vi-VN") : ""}"`,
        `"${b.status ?? ""}"`,
      ];
      csvContent += row.join(",") + "\n";
    });
  } else {
    const headers = [
      "STT",
      "Mã ID",
      "Họ và tên",
      "Số điện thoại",
      "Email",
      "Trạng thái eKYC",
      "Số khoản đầu tư",
      "Tổng số tiền đã đầu tư (VND)",
      "Danh mục đang hoạt động",
      "Ngày tham gia",
      "Trạng thái tài khoản",
    ];
    csvContent += headers.join(",") + "\n";

    items.forEach((item, index) => {
      const inv = item as InvestorListItem;
      const row = [
        index + 1,
        `"${inv.id}"`,
        `"${inv.fullName ?? ""}"`,
        `"${inv.phoneNumber ?? ""}"`,
        `"${inv.email ?? ""}"`,
        `"${inv.ekycStatus ?? ""}"`,
        inv.investmentCount ?? 0,
        inv.totalInvestedAmount ?? 0,
        inv.activeInvestmentCount ?? 0,
        `"${inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("vi-VN") : ""}"`,
        `"${inv.status ?? ""}"`,
      ];
      csvContent += row.join(",") + "\n";
    });
  }

  const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const filename = `${kind === "borrower" ? "danh_sach_nguoi_vay" : "danh_sach_nha_dau_tu"}_${new Date().toISOString().slice(0, 10)}.csv`;
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file ${filename} (${items.length} bản ghi).`,
  });
}

function TableSkeleton({ kind }: { kind: CustomerKind }) {
  const cells = kind === "borrower" ? 9 : 9;
  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex-1 space-y-3 overflow-hidden p-4">
        {Array.from({ length: PAGE_SIZE }).map((_, row) => (
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cells}, minmax(0, 1fr))` }} key={row}>
            {Array.from({ length: cells }).map((__, cell) => <Skeleton className="h-8" key={cell} />)}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function CustomerDirectoryPage({ kind }: { kind: CustomerKind }) {
  const t = useTranslations("customer-directory");
  const { accessToken, user } = useAuth();
  const isStaff = user?.actorType === "STAFF" && user.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE");
  const [query, setQuery] = useState<CustomerQuery>({ page: 1, limit: PAGE_SIZE, sortBy: "createdAt", sortOrder: "desc" });
  const [draftSearch, setDraftSearch] = useState("");
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !isStaff) return;
    setLoading(true);
    setError("");
    try {
      setData(kind === "borrower" ? await getBorrowers(accessToken, query) : await getInvestors(accessToken, query));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isStaff, kind, query, t]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const updateQuery = (key: keyof CustomerQuery, value: string | undefined) => {
    setQuery((current) => {
      const newQuery = { ...current, [key]: value || undefined, page: 1 };
      if (key === "fromDate" || key === "toDate") {
        if (newQuery.fromDate && newQuery.toDate && newQuery.fromDate > newQuery.toDate) {
          if (key === "fromDate") newQuery.toDate = undefined;
          if (key === "toDate") newQuery.fromDate = undefined;
        }
      }
      return newQuery;
    });
  };

  const applySearch = (event?: FormEvent) => {
    event?.preventDefault();
    updateQuery("search", draftSearch.trim() || undefined);
  };

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, data?.totalPages ?? 1);
  const page = data?.page ?? query.page;
  const statusOptions = ["ACTIVE", "PENDING_REGISTRATION", "SUSPENDED", "LOCKED", "DISABLED"];
  const ekycOptions = ["NOT_STARTED", "IN_PROGRESS", "SUBMITTED", "UNDER_REVIEW", "NEEDS_UPDATE", "PENDING", "APPROVED", "REJECTED", "EXPIRED", "MANUAL_REVIEW"];
  const creditOptions = ["POOR", "BELOW_AVERAGE", "FAIR", "AVERAGE", "GOOD", "VERY_GOOD", "EXCELLENT"];

  const summaryCards = useMemo(() => {
    if (kind === "borrower") {
      const summary = data?.summary as BorrowerSummary | undefined;
      return [
        { icon: Users, label: t("borrower.summary.total"), value: summary?.totalBorrowers ?? 0, className: "border-l-4 border-l-primary bg-primary/5" },
        { icon: ShieldCheck, label: t("borrower.summary.approved"), value: summary?.ekycApproved ?? 0, className: "border-l-4 border-l-success bg-success/5" },
        { icon: Filter, label: t("borrower.summary.incomplete"), value: summary?.ekycIncomplete ?? 0, className: "border-l-4 border-l-warning bg-warning/5" },
        { icon: BriefcaseBusiness, label: t("borrower.summary.activeLoans"), value: summary?.activeBorrowers ?? 0, className: "border-l-4 border-l-info bg-info/5" },
      ];
    }
    const summary = data?.summary as InvestorSummary | undefined;
    return [
      { icon: PiggyBank, label: t("investor.summary.total"), value: summary?.totalInvestors ?? 0, className: "border-l-4 border-l-primary bg-primary/5" },
      { icon: ShieldCheck, label: t("investor.summary.approved"), value: summary?.ekycApproved ?? 0, className: "border-l-4 border-l-success bg-success/5" },
      { icon: Users, label: t("investor.summary.active"), value: summary?.activeAccounts ?? 0, className: "border-l-4 border-l-info bg-info/5" },
      { icon: CircleDollarSign, label: t("investor.summary.totalValue"), value: formatMoney(summary?.totalInvestedAmount ?? 0), className: "border-l-4 border-l-warning bg-warning/5" },
    ];
  }, [data?.summary, kind, t]);

  if (!isStaff) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <div className="shrink-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return <SummaryCard className={card.className} key={card.label} label={card.label}><div className="flex items-center justify-between"><span className="text-2xl font-semibold tracking-tight">{card.value}</span><Icon className="h-5 w-5 text-primary/70" /></div></SummaryCard>;
        })}
      </div>

      <Card className="shrink-0">
        <CardContent className="p-4">
          <form onSubmit={applySearch}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input className="pl-9 w-full" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} placeholder={t("filters.search")} />
              </div>
              <div className="min-w-[245px] grow sm:grow-0 shrink-0">
                <Select value={query.status ?? "all"} onValueChange={(value) => updateQuery("status", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allStatuses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
                    {statusOptions.map((value) => <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[215px] grow sm:grow-0 shrink-0">
                <Select value={query.ekycStatus ?? "all"} onValueChange={(value) => updateQuery("ekycStatus", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allEkyc")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allEkyc")}</SelectItem>
                    {ekycOptions.map((value) => <SelectItem key={value} value={value}>{t(`ekyc.${value}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {kind === "borrower" ? (
                <div className="min-w-[225px] grow sm:grow-0 shrink-0">
                  <Select value={query.creditRating ?? "all"} onValueChange={(value) => updateQuery("creditRating", value === "all" ? "" : value)}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder={t("filters.allRatings")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("filters.allRatings")}</SelectItem>
                      {creditOptions.map((value) => <SelectItem key={value} value={value}>{t(`credit.${value}`)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="min-w-[190px] grow sm:grow-0 shrink-0">
                  <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder={t("filters.newest")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="createdAt">{t("filters.newest")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-2.5">
              {kind === "borrower" ? (
                <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
                  <SelectTrigger className="h-8 w-[140px] text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="createdAt">{t("filters.joinedDate")}</SelectItem>
                    <SelectItem value="creditScore">{t("filters.creditScore")}</SelectItem>
                  </SelectContent>
                </Select>
              ) : null}
              <Select value={query.sortOrder ?? "desc"} onValueChange={(value) => updateQuery("sortOrder", value)}>
                <SelectTrigger className="h-8 w-[140px] text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">{t("filters.newest")}</SelectItem>
                  <SelectItem value="asc">{t("filters.oldest")}</SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.from")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.fromDate ?? ""} onChange={(value) => updateQuery("fromDate", value)} />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.to")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.toDate ?? ""} onChange={(value) => updateQuery("toDate", value)} />
              </div>
              <Button size="sm" variant="outline" type="submit">{t("actions.apply")}</Button>
              <Button size="sm" variant="outline" type="button" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: PAGE_SIZE, sortBy: "createdAt", sortOrder: "desc" }); }}>{t("actions.reset")}</Button>
              <Button size="sm" variant="outline" type="button" disabled={loading} onClick={() => void load()} className="gap-1.5"><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />{t("actions.refresh")}</Button>
              <Button size="sm" variant="outline" type="button" disabled={loading || !data?.items.length} onClick={() => exportToExcel(kind, data?.items ?? [])} className="gap-1.5"><Download className="h-3.5 w-3.5" />{t("actions.exportExcel")}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}

      {loading ? (
        <TableSkeleton kind={kind} />
      ) : data && data.items.length > 0 ? (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <table className="w-full min-w-[960px] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/45 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-center w-12">STT</th>
                  <th className="px-4 py-3">{t("columns.name")}</th>
                  <th className="px-4 py-3">{t("columns.contact")}</th>
                  <th className="px-4 py-3">{t("columns.ekyc")}</th>
                  {kind === "borrower" ? (
                    <>
                      <th className="px-4 py-3">{t("columns.credit")}</th>
                      <th className="px-4 py-3">{t("columns.limit")}</th>
                      <th className="px-4 py-3">{t("columns.loans")}</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3">{t("columns.investments")}</th>
                      <th className="px-4 py-3">{t("columns.totalInvested")}</th>
                      <th className="px-4 py-3">{t("columns.activePortfolio")}</th>
                    </>
                  )}
                  <th className="px-4 py-3">{t("columns.joined")}</th>
                  <th className="px-4 py-3">{t("columns.status")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((item: BorrowerListItem | InvestorListItem, index: number) => (
                  <tr className="transition-colors hover:bg-primary-soft/25" key={item.id}>
                    <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground font-medium">{(page - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-4 py-3"><div className="font-medium text-foreground">{item.fullName}</div><div className="mt-0.5 max-w-[180px] truncate text-[13px] text-muted-foreground">{item.id}</div></td>
                    <td className="px-4 py-3"><div>{item.phoneNumber || "—"}</div><div className="max-w-[180px] truncate text-[13px] text-muted-foreground">{item.email || "—"}</div></td>
                    <td className="px-4 py-3"><Badge className={badgeClass(item.ekycStatus, "ekyc")}>{t(`ekyc.${item.ekycStatus}`)}</Badge></td>
                    {kind === "borrower" && "creditScore" in item ? (
                      <>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-foreground text-[15px] tabular-nums">
                              {item.creditScore ?? "—"}
                            </span>
                            {item.creditRating ? (
                              <>
                                <span className="text-muted-foreground/50">/</span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    badgeClass(item.creditRating, "credit"),
                                    "px-2 py-0.5 text-[10px] uppercase tracking-wider font-semibold"
                                  )}
                                >
                                  {t(`credit.${item.creditRating}`)}
                                </Badge>
                              </>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">{formatMoney(item.creditLimit)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{item.loanCount}</div>
                          <div className="mt-0.5 text-[13px] text-muted-foreground">{t("table.activeCount", { count: item.activeLoanCount })}</div>
                        </td>
                      </>
                    ) : null}
                    {kind === "investor" && "investmentCount" in item ? <><td className="px-4 py-3 font-medium">{item.investmentCount}</td><td className="px-4 py-3 font-medium">{formatMoney(item.totalInvestedAmount)}</td><td className="px-4 py-3">{item.activeInvestmentCount}</td></> : null}
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(item.createdAt)}</td>
                    <td className="px-4 py-3"><Badge className={badgeClass(item.status)}>{t(`status.${item.status}`)}</Badge></td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-8 px-3 text-xs font-medium gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150"
                      >
                        <Link
                          href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          {t("actions.view")}
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-2.5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>{t("pagination.summary", { page, totalPages, total })}</span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))} className="h-8 px-2.5 text-xs font-medium gap-1">
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              {getPaginationPages(page, totalPages).map((pageItem, idx) =>
                typeof pageItem === "number" ? (
                  <Button key={pageItem} size="sm" variant={pageItem === page ? "default" : "outline"} onClick={() => setQuery((current) => ({ ...current, page: pageItem }))} className={cn("h-8 min-w-8 px-2 text-xs font-medium", pageItem === page ? "bg-primary text-primary-foreground font-semibold shadow-xs" : "hover:bg-muted")}>
                    {pageItem}
                  </Button>
                ) : (
                  <span key={`ellipsis-${idx}`} className="px-1 text-xs text-muted-foreground select-none">...</span>
                )
              )}
              <Button size="sm" variant="outline" disabled={page >= totalPages || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))} className="h-8 px-2.5 text-xs font-medium gap-1">
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </Card>
      ) : !error && !loading && data ? (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-8"><EmptyState message={t("empty")} /></div>
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-2.5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{t("pagination.summary", { page, totalPages, total })}</span><div className="flex items-center gap-1"><Button size="icon" variant="outline" disabled><ChevronLeft className="h-4 w-4" /></Button><span className="px-2 text-[13px] font-medium">{page} / {totalPages}</span><Button size="icon" variant="outline" disabled><ChevronRight className="h-4 w-4" /></Button></div></div>
        </Card>
      ) : null}
    </PageContainer>
  );
}
