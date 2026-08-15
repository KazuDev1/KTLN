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
  Eye,
  Filter,
  PiggyBank,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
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

const PAGE_SIZE = 7;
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
    if (value === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
    if (value === "REJECTED" || value === "EXPIRED") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
    if (value === "PENDING" || value === "SUBMITTED" || value === "UNDER_REVIEW" || value === "MANUAL_REVIEW" || value === "IN_PROGRESS") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
    return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
  }
  if (kind === "credit") {
    if (value === "GOOD" || value === "VERY_GOOD" || value === "EXCELLENT") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
    if (value === "FAIR" || value === "AVERAGE") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
    return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  }
  if (value === "ACTIVE") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (value === "DISABLED" || value === "SUSPENDED" || value === "LOCKED") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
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

  const title = kind === "borrower" ? t("borrower.title") : t("investor.title");
  const description = kind === "borrower" ? t("borrower.description") : t("investor.description");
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
        { icon: Users, label: t("borrower.summary.total"), value: summary?.totalBorrowers ?? 0, className: "border-l-4 border-l-violet-500 bg-violet-50/40 dark:bg-violet-950/20" },
        { icon: ShieldCheck, label: t("borrower.summary.approved"), value: summary?.ekycApproved ?? 0, className: "border-l-4 border-l-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20" },
        { icon: Filter, label: t("borrower.summary.incomplete"), value: summary?.ekycIncomplete ?? 0, className: "border-l-4 border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/20" },
        { icon: BriefcaseBusiness, label: t("borrower.summary.activeLoans"), value: summary?.activeBorrowers ?? 0, className: "border-l-4 border-l-blue-500 bg-blue-50/40 dark:bg-blue-950/20" },
      ];
    }
    const summary = data?.summary as InvestorSummary | undefined;
    return [
      { icon: PiggyBank, label: t("investor.summary.total"), value: summary?.totalInvestors ?? 0, className: "border-l-4 border-l-violet-500 bg-violet-50/40 dark:bg-violet-950/20" },
      { icon: ShieldCheck, label: t("investor.summary.approved"), value: summary?.ekycApproved ?? 0, className: "border-l-4 border-l-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20" },
      { icon: Users, label: t("investor.summary.active"), value: summary?.activeAccounts ?? 0, className: "border-l-4 border-l-blue-500 bg-blue-50/40 dark:bg-blue-950/20" },
      { icon: CircleDollarSign, label: t("investor.summary.totalValue"), value: formatMoney(summary?.totalInvestedAmount ?? 0), className: "border-l-4 border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/20" },
    ];
  }, [data?.summary, kind, t]);

  if (!isStaff) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={<Button onClick={() => void load()} variant="outline" disabled={loading}><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{t("actions.refresh")}</Button>}
        className="shrink-0"
      />

      <div className="shrink-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return <SummaryCard className={card.className} key={card.label} label={card.label}><div className="flex items-center justify-between"><span className="text-2xl font-semibold tracking-tight">{card.value}</span><Icon className="h-5 w-5 text-primary/70" /></div></SummaryCard>;
        })}
      </div>

      <Card className="shrink-0">
        <CardContent className="p-4">
          <form className="flex flex-wrap items-center gap-3" onSubmit={applySearch}>
            <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9 w-full" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} placeholder={t("filters.search")} />
            </div>
            <div className="w-[210px] grow sm:grow-0 shrink-0">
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
            <div className="w-[210px] grow sm:grow-0 shrink-0">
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
              <div className="w-[210px] grow sm:grow-0 shrink-0">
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
              <div className="w-[210px] grow sm:grow-0 shrink-0">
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
            <div className="flex gap-2 sm:ml-auto">
              <Button type="submit" className="min-w-[80px]"><Search className="h-4 w-4 mr-2" />{t("actions.apply")}</Button>
            </div>
          </form>
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border pt-3">
            {kind === "borrower" ? (
              <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
                <SelectTrigger className="h-8 w-[140px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="createdAt">{t("filters.joinedDate")}</SelectItem>
                  <SelectItem value="creditScore">{t("filters.creditScore")}</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <Select value={query.sortOrder ?? "desc"} onValueChange={(value) => updateQuery("sortOrder", value)}>
              <SelectTrigger className="h-8 w-[140px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc">{t("filters.newest")}</SelectItem>
                <SelectItem value="asc">{t("filters.oldest")}</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground whitespace-nowrap">{t("filters.from")}</span>
              <AdminDatePicker className="h-8 w-[130px] text-xs" value={query.fromDate ?? ""} onChange={(value) => updateQuery("fromDate", value)} />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground whitespace-nowrap">{t("filters.to")}</span>
              <AdminDatePicker className="h-8 w-[130px] text-xs" value={query.toDate ?? ""} onChange={(value) => updateQuery("toDate", value)} />
            </div>
            <Button size="sm" variant="ghost" type="button" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: PAGE_SIZE, sortBy: "createdAt", sortOrder: "desc" }); }}>{t("actions.reset")}</Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {error ? <div className="flex min-h-0 flex-1 items-center justify-center"><ErrorState message={error} onAction={() => void load()} actionLabel={t("actions.retry")} /></div> : null}
      {loading && !data ? <TableSkeleton kind={kind} /> : !error && data?.items?.length ? (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-auto scrollbar-thin">
            <table className={cn(
              "w-full min-w-[980px] text-sm",
              data.items.length === PAGE_SIZE && "h-full"
            )}>
              <thead className="border-b border-border bg-muted/35 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr>
                <th className="px-4 py-3">{t("columns.name")}</th><th className="px-4 py-3">{t("columns.contact")}</th><th className="px-4 py-3">{t("columns.ekyc")}</th>
                {kind === "borrower" ? <><th className="px-4 py-3">{t("columns.credit")}</th><th className="px-4 py-3">{t("columns.limit")}</th><th className="px-4 py-3">{t("columns.loans")}</th></> : <><th className="px-4 py-3">{t("columns.investments")}</th><th className="px-4 py-3">{t("columns.totalInvested")}</th><th className="px-4 py-3">{t("columns.activePortfolio")}</th></>}
                <th className="px-4 py-3">{t("columns.joined")}</th><th className="px-4 py-3">{t("columns.status")}</th><th className="px-4 py-3 text-right">{t("columns.actions")}</th>
              </tr></thead>
              <tbody className="divide-y divide-border">
                {data.items.map((item: BorrowerListItem | InvestorListItem) => (
                  <tr className="transition-colors hover:bg-muted/25" key={item.id}>
                    <td className="px-4 py-3"><div className="font-medium text-foreground">{item.fullName}</div><div className="mt-0.5 max-w-[180px] truncate text-xs text-muted-foreground">{item.id}</div></td>
                    <td className="px-4 py-3"><div>{item.phoneNumber || "—"}</div><div className="max-w-[180px] truncate text-xs text-muted-foreground">{item.email || "—"}</div></td>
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
                          <div className="mt-0.5 text-xs text-muted-foreground">{t("table.activeCount", { count: item.activeLoanCount })}</div>
                        </td>
                      </>
                    ) : null}
                    {kind === "investor" && "investmentCount" in item ? <><td className="px-4 py-3 font-medium">{item.investmentCount}</td><td className="px-4 py-3 font-medium">{formatMoney(item.totalInvestedAmount)}</td><td className="px-4 py-3">{item.activeInvestmentCount}</td></> : null}
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(item.createdAt)}</td>
                    <td className="px-4 py-3"><Badge className={badgeClass(item.status)}>{t(`status.${item.status}`)}</Badge></td>
                    <td className="px-4 py-3 text-right"><Button asChild size="sm" variant="ghost"><Link href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}><Eye className="h-4 w-4" />{t("actions.view")}</Link></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex shrink-0 flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{t("pagination.summary", { page, totalPages, total })}</span><div className="flex items-center gap-1"><Button size="icon" variant="outline" disabled={page <= 1 || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}><ChevronLeft className="h-4 w-4" /></Button><span className="px-2 text-xs font-medium">{page} / {totalPages}</span><Button size="icon" variant="outline" disabled={page >= totalPages || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}><ChevronRight className="h-4 w-4" /></Button></div></div>
        </Card>
      ) : !error && !loading && data ? (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-8"><EmptyState message={t("empty")} /></div>
          <div className="flex shrink-0 flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{t("pagination.summary", { page, totalPages, total })}</span><div className="flex items-center gap-1"><Button size="icon" variant="outline" disabled><ChevronLeft className="h-4 w-4" /></Button><span className="px-2 text-xs font-medium">{page} / {totalPages}</span><Button size="icon" variant="outline" disabled><ChevronRight className="h-4 w-4" /></Button></div></div>
        </Card>
      ) : null}
      </div>
    </PageContainer>
  );
}
