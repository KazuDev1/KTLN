"use client";
import { CREDIT_RATINGS } from "@/lib/credit-ratings";
import { formatDate, formatMoney } from "@/lib/business-format";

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
  Eye,
  Filter,
  PiggyBank,
  ShieldCheck,
  Users,
} from "lucide-react";
import { appToast } from "@/lib/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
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
type DirectoryResponse = CustomerListResponse<BorrowerListItem, BorrowerSummary> | CustomerListResponse<InvestorListItem, InvestorSummary>;





function badgeClass(value: string | null, kind: "status" | "ekyc" | "credit" = "status") {
  if (kind === "ekyc") {
    if (value === "APPROVED") return "border-0 bg-success text-white";
    if (value === "REJECTED" || value === "EXPIRED") return "border-0 bg-destructive text-white";
    if (value === "PENDING" || value === "SUBMITTED" || value === "UNDER_REVIEW" || value === "MANUAL_REVIEW" || value === "IN_PROGRESS") return "border-0 bg-warning text-white";
    return "border-0 bg-muted-foreground text-white";
  }
  if (kind === "credit") {
    if (value === "GOOD" || value === "VERY_GOOD" || value === "EXCELLENT") return "border-0 bg-success text-white";
    if (value === "FAIR" || value === "AVERAGE") return "border-0 bg-warning text-white";
    return "border-0 bg-destructive text-white";
  }
  if (value === "ACTIVE") return "border-0 bg-success text-white";
  if (value === "DISABLED" || value === "SUSPENDED" || value === "LOCKED") return "border-0 bg-destructive text-white";
  return "border-0 bg-muted-foreground text-white";
}

const borrowerExportHeaders = [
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

const investorExportHeaders = [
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

function buildExportRows(kind: CustomerKind, items: (BorrowerListItem | InvestorListItem)[]) {
  if (kind === "borrower") {
    return items.map((item, index) => {
      const b = item as BorrowerListItem;
      return [
        index + 1,
        b.id,
        b.fullName ?? "",
        b.phoneNumber ?? "",
        b.email ?? "",
        b.ekycStatus ?? "",
        b.creditScore ?? "",
        b.creditRating ?? "",
        b.creditLimit ?? 0,
        b.loanCount ?? 0,
        b.activeLoanCount ?? 0,
        b.createdAt ? formatDate(b.createdAt) : "",
        b.status ?? "",
      ];
    });
  }
  return items.map((item, index) => {
    const inv = item as InvestorListItem;
    return [
      index + 1,
      inv.id,
      inv.fullName ?? "",
      inv.phoneNumber ?? "",
      inv.email ?? "",
      inv.ekycStatus ?? "",
      inv.investmentCount ?? 0,
      inv.totalInvestedAmount ?? 0,
      inv.activeInvestmentCount ?? 0,
      inv.createdAt ? formatDate(inv.createdAt) : "",
      inv.status ?? "",
    ];
  });
}

function handleExportDirectory(kind: CustomerKind, items: (BorrowerListItem | InvestorListItem)[]) {
  if (!items.length) {
    appToast.error({ title: "Không có dữ liệu để xuất Excel" });
    return;
  }
  const filename = `${kind === "borrower" ? "danh_sach_nguoi_vay" : "danh_sach_nha_dau_tu"}_${new Date().toISOString().slice(0, 10)}`;
  exportToExcel(
    filename,
    kind === "borrower" ? borrowerExportHeaders : investorExportHeaders,
    buildExportRows(kind, items),
  );
  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file ${filename}.xlsx (${items.length} bản ghi).`,
  });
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
  const creditOptions = CREDIT_RATINGS;

  const summaryCards = useMemo(() => {
    if (kind === "borrower") {
      const summary = data?.summary as BorrowerSummary | undefined;
      return [
        { icon: Users, label: t("borrower.summary.total"), value: summary?.totalBorrowers ?? "—", className: "border-border bg-card shadow-none", iconClassName: "text-primary" },
        { icon: ShieldCheck, label: t("borrower.summary.approved"), value: summary?.ekycApproved ?? "—", className: "border-border bg-card shadow-none", iconClassName: "text-success" },
        { icon: Filter, label: t("borrower.summary.incomplete"), value: summary?.ekycIncomplete ?? "—", className: "border-border bg-card shadow-none", iconClassName: "text-warning" },
        { icon: BriefcaseBusiness, label: t("borrower.summary.activeLoans"), value: summary?.activeBorrowers ?? "—", className: "border-border bg-card shadow-none", iconClassName: "text-info" },
      ];
    }
    const summary = data?.summary as InvestorSummary | undefined;
    return [
      { icon: PiggyBank, label: t("investor.summary.total"), value: summary?.totalInvestors ?? "—", className: "border-primary/25 border-l-4 border-l-primary bg-primary/10 shadow-[var(--shadow-md)]", iconClassName: "text-primary" },
      { icon: ShieldCheck, label: t("investor.summary.approved"), value: summary?.ekycApproved ?? "—", className: "border-success/25 border-l-4 border-l-success bg-success/10 shadow-[var(--shadow-md)]", iconClassName: "text-success" },
      { icon: Users, label: t("investor.summary.active"), value: summary?.activeAccounts ?? "—", className: "border-info/25 border-l-4 border-l-info bg-info/10 shadow-[var(--shadow-md)]", iconClassName: "text-info" },
      { icon: CircleDollarSign, label: t("investor.summary.totalValue"), value: formatMoney(summary?.totalInvestedAmount), className: "border-warning/25 border-l-4 border-l-warning bg-warning/10 shadow-[var(--shadow-md)]", iconClassName: "text-warning" },
    ];
  }, [data?.summary, kind, t]);

  if (!isStaff) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5 bg-background">
      <div className="shrink-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return <SummaryCard className={cn(card.className, "rounded-[6px]")} key={card.label} label={card.label} labelClassName="font-bold text-foreground/80"><div className="flex items-center justify-between"><span className="text-3xl font-bold tracking-tight text-foreground">{card.value}</span><Icon className={cn("h-5 w-5", card.iconClassName)} /></div></SummaryCard>;
        })}
      </div>

      <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden rounded-[6px] border-border bg-card shadow-none">
      <FilterCard
        className="rounded-none border-0 bg-transparent shadow-none"
        onSubmit={applySearch}
        secondary={
          <>
            {kind === "borrower" ? (
              <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
                <SelectTrigger className="h-9 w-[140px] rounded-[4px] border-[0.5px] !border-[#94a3b8] text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="createdAt">{t("filters.joinedDate")}</SelectItem>
                  <SelectItem value="creditScore">{t("filters.creditScore")}</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <Select value={query.sortOrder ?? "desc"} onValueChange={(value) => updateQuery("sortOrder", value)}>
              <SelectTrigger className="h-9 w-[140px] rounded-[4px] border-[0.5px] !border-[#94a3b8] text-[13px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc">{t("filters.newest")}</SelectItem>
                <SelectItem value="asc">{t("filters.oldest")}</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="whitespace-nowrap text-[13px] text-muted-foreground">{t("filters.from")}</span>
              <AdminDatePicker className="h-9 w-[130px] rounded-[4px] border-[0.5px] !border-[#94a3b8] text-[13px]" value={query.fromDate ?? ""} onChange={(value) => updateQuery("fromDate", value)} />
            </div>
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-[13px] text-muted-foreground">{t("filters.to")}</span>
              <AdminDatePicker className="h-9 w-[130px] rounded-[4px] border-[0.5px] !border-[#94a3b8] text-[13px]" value={query.toDate ?? ""} onChange={(value) => updateQuery("toDate", value)} />
            </div>
            <Button className="h-9 shrink-0 whitespace-nowrap rounded-[4px] px-3 text-[13px]" size="sm" type="submit">{t("actions.apply")}</Button>
            <Button className="h-9 shrink-0 whitespace-nowrap rounded-[4px] px-3 text-[13px]" size="sm" type="button" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: PAGE_SIZE, sortBy: "createdAt", sortOrder: "desc" }); }}>{t("actions.reset")}</Button>
            <RefreshToolbarButton variant="default" className="h-9 shrink-0 whitespace-nowrap rounded-[4px] px-3 text-[13px]" loading={loading} onClick={() => void load()} />
            <ExportExcelButton variant="default" className="h-9 shrink-0 whitespace-nowrap rounded-[4px] px-3 text-[13px]" disabled={loading || !data?.items.length} onClick={() => handleExportDirectory(kind, data?.items ?? [])} />
          </>
        }
      >
        <FilterSearch
          className="rounded-[4px] border-[0.5px] !border-[#94a3b8]"
          label={t("filters.search")}
          onChange={setDraftSearch}
          placeholder={t("filters.search")}
          value={draftSearch}
        />
        <div className="min-w-[245px] grow sm:grow-0 shrink-0">
          <Select value={query.status ?? "all"} onValueChange={(value) => updateQuery("status", value === "all" ? "" : value)}>
            <SelectTrigger className="h-10 rounded-[4px] border-[0.5px] !border-[#94a3b8]">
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
            <SelectTrigger className="h-10 rounded-[4px] border-[0.5px] !border-[#94a3b8]">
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
              <SelectTrigger className="h-10 rounded-[4px] border-[0.5px] !border-[#94a3b8]">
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
              <SelectTrigger className="h-10 rounded-[4px] border-[0.5px] !border-[#94a3b8]">
                <SelectValue placeholder={t("filters.newest")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="createdAt">{t("filters.newest")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </FilterCard>

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}

      {loading ? (
        <TableSkeleton rows={PAGE_SIZE} />
      ) : data && data.items.length > 0 ? (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-0 bg-transparent shadow-none">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <table className="w-full min-w-[960px] text-left text-sm border-collapse [&_th]:align-middle [&_td]:align-middle">
              <thead className="sticky top-0 z-10 border-b border-slate-300 bg-primary-soft text-[13px] font-semibold uppercase tracking-wide text-foreground/80">
                <tr>
                  <th className="px-4 py-3 text-center w-12">STT</th>
                  <th className="px-4 py-3 text-center">{t("columns.name")}</th>
                  <th className="px-4 py-3 text-center">{t("columns.contact")}</th>
                  <th className="px-4 py-3 text-center">{t("columns.ekyc")}</th>
                  {kind === "borrower" ? (
                    <>
                      <th className="px-4 py-3 text-center">{t("columns.credit")}</th>
                      <th className="px-4 py-3">{t("columns.limit")}</th>
                      <th className="px-4 py-3 text-center">{t("columns.loans")}</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3">{t("columns.investments")}</th>
                      <th className="px-4 py-3">{t("columns.totalInvested")}</th>
                      <th className="px-4 py-3">{t("columns.activePortfolio")}</th>
                    </>
                  )}
                  <th className="px-4 py-3 text-center">{t("columns.joined")}</th>
                  <th className="px-4 py-3 text-center">{t("columns.status")}</th>
                  <th className="px-4 py-3 text-center">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {data.items.map((item: BorrowerListItem | InvestorListItem, index: number) => (
                  <tr className="transition-colors hover:bg-primary-soft/75" key={item.id}>
                    <td className="px-4 py-3 text-center text-foreground font-medium">{(page - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-4 py-3 text-center">
                      <Link
                        href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}
                        className="font-medium text-foreground hover:text-primary hover:underline transition-colors block"
                        title={`Họ tên: ${item.fullName}\nMã kỹ thuật: ${item.id}`}
                      >
                        {item.fullName}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="font-medium text-foreground select-all">{item.phoneNumber || "—"}</div>
                      <div className="max-w-[200px] truncate text-muted-foreground font-medium select-all" title={item.email || ""}>
                        {item.email || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center"><Badge className={cn(badgeClass(item.ekycStatus, "ekyc"), "min-w-[84px] justify-center py-1.5")}>{t(`ekyc.${item.ekycStatus}`)}</Badge></td>
                    {kind === "borrower" && "creditScore" in item ? (
                      <>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <span className="font-medium text-foreground tabular-nums">
                              {item.creditScore ?? "—"}
                            </span>
                            {item.creditRating ? (
                              <>
                                <span className="text-muted-foreground/50">/</span>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    badgeClass(item.creditRating, "credit"),
                                    "w-[84px] justify-center px-2 py-1 text-[10px] uppercase tracking-wider font-semibold"
                                  )}
                                >
                                  {t(`credit.${item.creditRating}`)}
                                </Badge>
                              </>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">{formatMoney(item.creditLimit)}</td>
                        <td className="px-4 py-3 text-center">
                          <div className="font-medium text-foreground">{item.loanCount}</div>
                          <div className="mt-0.5 text-muted-foreground font-medium">{t("table.activeCount", { count: item.activeLoanCount })}</div>
                        </td>
                      </>
                    ) : null}
                    {kind === "investor" && "investmentCount" in item ? <><td className="px-4 py-3 font-medium">{item.investmentCount}</td><td className="px-4 py-3 font-medium">{formatMoney(item.totalInvestedAmount)}</td><td className="px-4 py-3 font-medium">{item.activeInvestmentCount}</td></> : null}
                    <td className="px-4 py-3 whitespace-nowrap text-center text-foreground font-medium">{formatDate(item.createdAt)}</td>
                    <td className="px-4 py-3 text-center"><Badge className={cn(badgeClass(item.status), "py-1.5")}>{t(`status.${item.status}`)}</Badge></td>
                    <td className="px-4 py-3 text-center">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-md border-[0.5px] !border-[#94a3b8] px-3 text-sm font-medium gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150"
                      >
                        <Link
                          href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          <Eye aria-hidden="true" className="size-4" />
                          {t("actions.view")}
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
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-0 bg-transparent shadow-none">
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-8"><EmptyState message={t("empty")} /></div>
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-2.5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{t("pagination.summary", { page, totalPages, total })}</span><div className="flex items-center gap-1"><Button size="icon" variant="outline" disabled><ChevronLeft className="h-4 w-4" /></Button><span className="px-2 text-[13px] font-medium">{page} / {totalPages}</span><Button size="icon" variant="outline" disabled><ChevronRight className="h-4 w-4" /></Button></div></div>
        </Card>
      ) : null}
      </Card>
    </PageContainer>
  );
}
