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
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { semanticBadgeClass } from "@/lib/status-badge";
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
    if (value === "APPROVED") return semanticBadgeClass(value, "success");
    if (value === "REJECTED" || value === "EXPIRED") return semanticBadgeClass(value, "danger");
    if (value && value !== "NOT_STARTED") return semanticBadgeClass(value, "warning");
    return semanticBadgeClass(value, "neutral");
  }
  return semanticBadgeClass(value);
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
  const statusOptions = ["ACTIVE", "LOCKED"];
  const ekycOptions = ["NOT_STARTED", "SUBMITTED", "APPROVED", "REJECTED"];
  const creditOptions = CREDIT_RATINGS;

  const summaryCards = useMemo(() => {
    if (kind === "borrower") {
      const summary = data?.summary as BorrowerSummary | undefined;
      return [
        { icon: Users, label: t("borrower.summary.total"), value: summary?.totalBorrowers ?? "—", iconClassName: "text-primary bg-primary/10" },
        { icon: ShieldCheck, label: t("borrower.summary.approved"), value: summary?.ekycApproved ?? "—", iconClassName: "text-success bg-emerald-500/10" },
        { icon: Filter, label: t("borrower.summary.incomplete"), value: summary?.ekycIncomplete ?? "—", iconClassName: "text-warning bg-amber-500/10" },
        { icon: BriefcaseBusiness, label: t("borrower.summary.activeLoans"), value: summary?.activeBorrowers ?? "—", iconClassName: "text-primary bg-primary/10" },
      ];
    }
    const summary = data?.summary as InvestorSummary | undefined;
    return [
      { icon: PiggyBank, label: t("investor.summary.total"), value: summary?.totalInvestors ?? "—", iconClassName: "text-primary bg-primary/10" },
      { icon: ShieldCheck, label: t("investor.summary.approved"), value: summary?.ekycApproved ?? "—", iconClassName: "text-success bg-emerald-500/10" },
      { icon: Users, label: t("investor.summary.active"), value: summary?.activeAccounts ?? "—", iconClassName: "text-primary bg-primary/10" },
      { icon: CircleDollarSign, label: t("investor.summary.totalValue"), value: formatMoney(summary?.totalInvestedAmount), iconClassName: "text-warning bg-amber-500/10" },
    ];
  }, [data?.summary, kind, t]);

  if (!isStaff) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4 bg-background">
      <PageHeader
        title={t(`${kind}.title`)}
        description={t(`${kind}.description`)}
      />

      <div className="shrink-0 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <SummaryCard key={card.label} label={card.label}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-2xl font-bold tracking-tight text-foreground tabular-nums">
                  {card.value}
                </span>
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", card.iconClassName)}>
                  <Icon className="size-4" />
                </span>
              </div>
            </SummaryCard>
          );
        })}
      </div>

      <FilterCard
        onSubmit={applySearch}
        secondary={
          <>
            {kind === "borrower" ? (
              <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
                <SelectTrigger className="w-full sm:w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="createdAt">{t("filters.joinedDate")}</SelectItem>
                  <SelectItem value="creditScore">{t("filters.creditScore")}</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <Select value={query.sortOrder ?? "desc"} onValueChange={(value) => updateQuery("sortOrder", value)}>
              <SelectTrigger className="w-full sm:w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc">{t("filters.newest")}</SelectItem>
                <SelectItem value="asc">{t("filters.oldest")}</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays className="size-4 text-muted-foreground" />
              <span className="whitespace-nowrap text-xs text-muted-foreground">{t("filters.from")}</span>
              <AdminDatePicker className="h-9 w-[136px] text-sm" value={query.fromDate ?? ""} onChange={(value) => updateQuery("fromDate", value)} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="whitespace-nowrap text-xs text-muted-foreground">{t("filters.to")}</span>
              <AdminDatePicker className="h-9 w-[136px] text-sm" value={query.toDate ?? ""} onChange={(value) => updateQuery("toDate", value)} />
            </div>
            <Button size="sm" className="h-9 px-3" type="submit">{t("actions.apply")}</Button>
            <Button variant="outline" size="sm" className="h-9 px-3" type="button" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: PAGE_SIZE, sortBy: "createdAt", sortOrder: "desc" }); }}>{t("actions.reset")}</Button>
            <RefreshToolbarButton className="h-9 px-3" loading={loading} onClick={() => void load()} />
            <ExportExcelButton className="h-9 px-3" disabled={loading || !data?.items.length} onClick={() => handleExportDirectory(kind, data?.items ?? [])} />
          </>
        }
      >
        <FilterSearch
          label={t("filters.search")}
          onChange={setDraftSearch}
          placeholder={t("filters.search")}
          value={draftSearch}
        />
        <div className="w-full shrink-0 sm:w-auto sm:min-w-[210px]">
          <Select value={query.status ?? "all"} onValueChange={(value) => updateQuery("status", value === "all" ? "" : value)}>
            <SelectTrigger>
              <SelectValue placeholder={t("filters.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
              {statusOptions.map((value) => <SelectItem key={value} value={value}>{t(`status.${value}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full shrink-0 sm:w-auto sm:min-w-[200px]">
          <Select value={query.ekycStatus ?? "all"} onValueChange={(value) => updateQuery("ekycStatus", value === "all" ? "" : value)}>
            <SelectTrigger>
              <SelectValue placeholder={t("filters.allEkyc")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filters.allEkyc")}</SelectItem>
              {ekycOptions.map((value) => <SelectItem key={value} value={value}>{t(`ekyc.${value}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {kind === "borrower" ? (
          <div className="w-full shrink-0 sm:w-auto sm:min-w-[210px]">
            <Select value={query.creditRating ?? "all"} onValueChange={(value) => updateQuery("creditRating", value === "all" ? "" : value)}>
              <SelectTrigger>
                <SelectValue placeholder={t("filters.allRatings")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("filters.allRatings")}</SelectItem>
                {creditOptions.map((value) => <SelectItem key={value} value={value}>{t(`credit.${value}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
            <Select value={query.sortBy ?? "createdAt"} onValueChange={(value) => updateQuery("sortBy", value)}>
              <SelectTrigger>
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
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
          <div className="flex flex-col gap-3 p-3 md:hidden">
            {data.items.map((item: BorrowerListItem | InvestorListItem) => (
              <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}
                    className="min-w-0 break-words font-medium text-foreground hover:text-primary"
                  >
                    {item.fullName}
                  </Link>
                  <Badge variant="outline" className={badgeClass(item.status === "ACTIVE" ? "ACTIVE" : "LOCKED")}>
                    {t(`status.${item.status === "ACTIVE" ? "ACTIVE" : "LOCKED"}`)}
                  </Badge>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">{t("columns.contact")}</dt>
                  <dd className="min-w-0 break-all">{item.phoneNumber || "—"} · {item.email || "—"}</dd>
                  <dt className="text-muted-foreground">{t("columns.ekyc")}</dt>
                  <dd><Badge variant="outline" className={badgeClass(item.ekycStatus, "ekyc")}>{t(`ekyc.${item.ekycStatus}`)}</Badge></dd>
                  {kind === "borrower" && "creditScore" in item ? (
                    <>
                      <dt className="text-muted-foreground">{t("columns.credit")}</dt>
                      <dd className="tabular-nums">{item.creditScore ?? "—"}</dd>
                      <dt className="text-muted-foreground">{t("columns.limit")}</dt>
                      <dd className="tabular-nums">{formatMoney(item.creditLimit)}</dd>
                    </>
                  ) : null}
                  {kind === "investor" && "investmentCount" in item ? (
                    <>
                      <dt className="text-muted-foreground">{t("columns.totalInvested")}</dt>
                      <dd className="tabular-nums">{formatMoney(item.totalInvestedAmount)}</dd>
                    </>
                  ) : null}
                  <dt className="text-muted-foreground">{t("columns.joined")}</dt>
                  <dd>{formatDate(item.createdAt)}</dd>
                </dl>
                <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs">
                  <Link href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}>
                    <Eye aria-hidden="true" className="size-3.5" />
                    {t("actions.view")}
                  </Link>
                </Button>
              </div>
            ))}
          </div>
          <div className="hidden min-h-0 flex-1 overflow-auto scrollbar-thin md:block">
            <Table className="min-w-[960px]">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 text-center">STT</TableHead>
                  <TableHead>{t("columns.name")}</TableHead>
                  <TableHead>{t("columns.contact")}</TableHead>
                  <TableHead className="text-center">{t("columns.ekyc")}</TableHead>
                  {kind === "borrower" ? (
                    <>
                      <TableHead className="text-center">{t("columns.credit")}</TableHead>
                      <TableHead className="text-right">{t("columns.limit")}</TableHead>
                      <TableHead className="text-center">{t("columns.loans")}</TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="text-right">{t("columns.investments")}</TableHead>
                      <TableHead className="text-right">{t("columns.totalInvested")}</TableHead>
                      <TableHead className="text-right">{t("columns.activePortfolio")}</TableHead>
                    </>
                  )}
                  <TableHead className="text-center">{t("columns.joined")}</TableHead>
                  <TableHead className="text-center">{t("columns.status")}</TableHead>
                  <TableHead className="text-right">{t("columns.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((item: BorrowerListItem | InvestorListItem, index: number) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}
                        className="font-medium text-foreground transition-colors hover:text-primary hover:underline"
                        title={`Họ tên: ${item.fullName}\nMã kỹ thuật: ${item.id}`}
                      >
                        {item.fullName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground select-all tabular-nums">{item.phoneNumber || "—"}</div>
                      <div className="max-w-[200px] truncate text-xs text-muted-foreground select-all" title={item.email || ""}>
                        {item.email || "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className={badgeClass(item.ekycStatus, "ekyc")}>
                        {t(`ekyc.${item.ekycStatus}`)}
                      </Badge>
                    </TableCell>
                    {kind === "borrower" && "creditScore" in item ? (
                      <>
                        <TableCell className="text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="font-medium text-foreground tabular-nums">
                              {item.creditScore ?? "—"}
                            </span>
                            {item.creditRating ? (
                              <Badge variant="outline" className={cn(badgeClass(item.creditRating, "credit"), "text-[11px]")}>
                                {t(`credit.${item.creditRating}`)}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatMoney(item.creditLimit)}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">
                          <div className="font-medium text-foreground">{item.loanCount}</div>
                          <div className="text-xs text-muted-foreground">{t("table.activeCount", { count: item.activeLoanCount })}</div>
                        </TableCell>
                      </>
                    ) : null}
                    {kind === "investor" && "investmentCount" in item ? (
                      <>
                        <TableCell className="text-right font-medium tabular-nums">{item.investmentCount}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{formatMoney(item.totalInvestedAmount)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{item.activeInvestmentCount}</TableCell>
                      </>
                    ) : null}
                    <TableCell className="whitespace-nowrap text-center text-xs text-muted-foreground">
                      {formatDate(item.createdAt)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className={badgeClass(item.status === "ACTIVE" ? "ACTIVE" : "LOCKED")}>
                        {t(`status.${item.status === "ACTIVE" ? "ACTIVE" : "LOCKED"}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 px-2.5 text-xs">
                        <Link href={`/${kind === "borrower" ? "borrowers" : "investors"}/${encodeURIComponent(item.id)}`}>
                          <Eye aria-hidden="true" className="size-3.5" />
                          {t("actions.view")}
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>{t("pagination.summary", { page, totalPages, total })}</span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))} className="h-8 px-2.5 text-xs">
                <ChevronLeft className="size-3.5" />
              </Button>
              <PaginationPageButtons
                page={page}
                totalPages={totalPages}
                onPageChange={(pageItem) => setQuery((current) => ({ ...current, page: pageItem }))}
              />
              <Button size="sm" variant="outline" disabled={page >= totalPages || loading} onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))} className="h-8 px-2.5 text-xs">
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </Card>
      ) : !error && !loading && data ? (
        <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 items-center justify-center p-8">
            <EmptyState message={t("empty")} />
          </div>
          <div className="flex shrink-0 flex-col gap-2.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>{t("pagination.summary", { page, totalPages, total })}</span>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="outline" className="size-8" disabled><ChevronLeft className="size-4" /></Button>
              <span className="px-2 text-xs font-medium">{page} / {totalPages}</span>
              <Button size="icon" variant="outline" className="size-8" disabled><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        </Card>
      ) : null}
    </PageContainer>
  );
}
