"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react";
import { appToast } from "@/lib/toast";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { useAuth } from "@/features/auth/auth-context";
import {
  getLoanReviews,
  getLoanReviewSummary,
  type LoanReviewQuery,
} from "../services/loan-review-api";
import type { LoanReviewItem, LoanReviewListResponse, LoanReviewSummary } from "../types";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function statusClass(status: string) {
  if (status === "APPROVED")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "REJECTED")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "CREDIT_ASSESSMENT")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "SUBMITTED")
    return "border-info/30 bg-info/10 text-info font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

function riskClass(risk: string | null) {
  if (risk === "LOW")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (risk === "MEDIUM")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (risk === "HIGH" || risk === "CRITICAL")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

const enumTranslationKeys: Record<string, string> = {
  LOW: "values.low",
  MEDIUM: "values.medium",
  HIGH: "values.high",
  CRITICAL: "values.critical",
  POOR: "values.poor",
  BELOW_AVERAGE: "values.belowAverage",
  FAIR: "values.fair",
  AVERAGE: "values.average",
  GOOD: "values.good",
  VERY_GOOD: "values.veryGood",
  EXCELLENT: "values.excellent",
  APPROVED: "values.approved",
  PENDING: "values.pending",
  SUBMITTED: "values.submitted",
  UNDER_REVIEW: "values.underReview",
  NOT_STARTED: "values.notStarted",
  REJECTED: "values.rejected",
};

function humanize(value: string) {
  return value
    .replace(/[._]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function enumLabel(value: string | null | undefined, t: (key: string) => string) {
  if (!value) return "—";
  const key = enumTranslationKeys[value];
  return key ? t(key) : humanize(value);
}

function formatProductName(name: string | null | undefined, fallbackId?: number | string, t?: (key: string) => string): string {
  if (!name) return fallbackId ? `#${fallbackId}` : "—";
  if (t) {
    try {
      const key = `products.${name}`;
      const translated = t(key);
      if (translated && translated !== key) return translated;
    } catch {
      // ignore
    }
  }
  const map: Record<string, string> = {
    "P2P Consumer Loan": "Vay tiêu dùng P2P",
    "P2P Salary Loan": "Vay theo lương P2P",
    "P2P Home Loan": "Vay mua nhà P2P",
    "P2P Auto Loan": "Vay mua ô tô P2P",
    "P2P Business Loan": "Vay kinh doanh P2P",
    "Consumer Loan": "Vay tiêu dùng",
    "Salary Loan": "Vay theo lương",
    "Home Loan": "Vay mua nhà",
    "Auto Loan": "Vay mua ô tô",
    "Business Loan": "Vay kinh doanh",
  };
  return map[name] ?? name;
}

function TableSkeleton() {
  return (
    <Card className="flex-1 min-h-0 flex flex-col overflow-hidden border shadow-xs">
      <div className="space-y-3 p-4">
        {Array.from({ length: 10 }).map((_, index) => (
          <div className="grid grid-cols-10 gap-3" key={index}>
            {Array.from({ length: 10 }).map((__, cell) => (
              <Skeleton className="h-8" key={cell} />
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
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

function exportLoanReviewsToExcel(items: LoanReviewItem[]) {
  if (!items || !items.length) {
    appToast.error({ title: "Không có dữ liệu để xuất Excel" });
    return;
  }

  const BOM = "\uFEFF";
  const headers = [
    "STT",
    "Mã hồ sơ",
    "Người vay",
    "Sản phẩm vay",
    "Số tiền vay (VND)",
    "Kỳ hạn (Tháng)",
    "Mức rủi ro AI",
    "Điểm rủi ro AI",
    "Điểm tín dụng",
    "Hạng tín dụng",
    "Trạng thái hồ sơ",
    "Ngày nộp",
  ];

  let csvContent = headers.join(",") + "\n";

  items.forEach((item, index) => {
    const row = [
      index + 1,
      `"${item.id}"`,
      `"${item.borrower?.fullName ?? ""}"`,
      `"${formatProductName(item.product?.name, item.product?.id || item.loanProductId)}"`,
      item.amount ?? 0,
      item.termMonths ?? 0,
      `"${item.aiRiskLevel ?? ""}"`,
      item.aiRiskScore ?? "",
      item.borrower?.creditScore ?? "",
      `"${item.borrower?.creditRating ?? ""}"`,
      `"${item.status ?? ""}"`,
      `"${item.submittedAt ? new Date(item.submittedAt).toLocaleDateString("vi-VN") : ""}"`,
    ];
    csvContent += row.join(",") + "\n";
  });

  const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const filename = `danh_sach_ho_so_vay_${new Date().toISOString().slice(0, 10)}.csv`;
  link.setAttribute("href", url);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file ${filename} (${items.length} hồ sơ vay).`,
  });
}

export function LoanReviewList() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE")
  );

  // SERVER-SIDE PAGINATION: EXACTLY 10 RECORDS PER PAGE
  const [query, setQuery] = useState<LoanReviewQuery>({ page: 1, limit: 10 });
  const [draftSearch, setDraftSearch] = useState("");
  const [data, setData] = useState<LoanReviewListResponse | null>(null);
  const [summary, setSummary] = useState<LoanReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true);
    setError("");
    try {
      const [reviews, totals] = await Promise.all([
        getLoanReviews(accessToken, query),
        getLoanReviewSummary(accessToken).catch(() => null),
      ]);
      setData(reviews);
      setSummary(totals);
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, canReview, query, t]);

  useEffect(() => {
    // Data loading synchronizes the review list with the current query.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const updateFilter = (key: keyof LoanReviewQuery, value: string) => {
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

  if (!canReview) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  const summaryCards = [
    {
      key: "SUBMITTED" as const,
      icon: ClipboardCheck,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
      numClass: "text-foreground",
    },
    {
      key: "CREDIT_ASSESSMENT" as const,
      icon: ClipboardCheck,
      cardClass: "border-l-4 border-l-warning bg-warning/5",
      iconClass: "text-warning",
      iconBgClass: "rounded-[var(--radius-sm)] bg-warning/10 p-2",
      numClass: "text-foreground",
    },
    {
      key: "APPROVED" as const,
      icon: ClipboardCheck,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
      numClass: "text-foreground",
    },
    {
      key: "REJECTED" as const,
      icon: XCircle,
      cardClass: "border-l-4 border-l-destructive bg-destructive/5",
      iconClass: "text-destructive",
      iconBgClass: "rounded-[var(--radius-sm)] bg-destructive/10 p-2",
      numClass: "text-foreground",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      {/* Summary Cards with Semantic Visual Identity */}
      <section
        className="shrink-0 grid gap-3.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("summary.title")}
      >
        {summaryCards.map(({ key, icon: Icon, cardClass, iconClass, iconBgClass, numClass }) => (
          <SummaryCard key={key} label={t(`summary.${key}`)} className={cardClass}>
            <div className="flex items-center justify-between">
              <strong className={cn("text-2xl md:text-3xl font-bold tracking-tight tabular-nums", numClass)}>
                {loading ? "—" : (summary?.[key] ?? 0)}
              </strong>
              <div className={iconBgClass}>
                <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
              </div>
            </div>
          </SummaryCard>
        ))}
      </section>

      {/* Filters Area */}
      <Card className="shrink-0">
        <CardContent className="p-4">
          <form onSubmit={(e) => { e.preventDefault(); updateFilter("search", draftSearch); }}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9 w-full"
                  value={draftSearch}
                  onChange={(event) => setDraftSearch(event.target.value)}
                  placeholder={t("filters.search")}
                />
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.status ?? "all"} onValueChange={(value) => updateFilter("status", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allStatuses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
                    {["SUBMITTED", "CREDIT_ASSESSMENT", "APPROVED", "REJECTED"].map((status) => (
                      <SelectItem key={status} value={status}>
                        {t(`status.${status}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.loanProductId?.toString() ?? "all"} onValueChange={(value) => updateFilter("loanProductId", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allProducts")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allProducts")}</SelectItem>
                    {(data?.productOptions ?? []).map((product) => (
                      <SelectItem key={product.id} value={product.id.toString()}>
                        {formatProductName(product.name, product.id, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.aiRiskLevel ?? "all"} onValueChange={(value) => updateFilter("aiRiskLevel", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allRisks")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allRisks")}</SelectItem>
                    {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((risk) => (
                      <SelectItem key={risk} value={risk}>
                        {enumLabel(risk, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.creditRating ?? "all"} onValueChange={(value) => updateFilter("creditRating", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allRatings")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allRatings")}</SelectItem>
                    {["POOR", "BELOW_AVERAGE", "FAIR", "AVERAGE", "GOOD", "VERY_GOOD", "EXCELLENT", "A", "B", "C", "D", "E"].map((rating) => (
                      <SelectItem key={rating} value={rating}>
                        {enumLabel(rating, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-2.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.fromDate")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.fromDate ?? ""} onChange={(value) => updateFilter("fromDate", value)} />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.toDate")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.toDate ?? ""} onChange={(value) => updateFilter("toDate", value)} />
              </div>
              <Button size="sm" variant="outline" type="submit">
                {t("filters.apply")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  setDraftSearch("");
                  setQuery({ page: 1, limit: 10 });
                }}
              >
                {t("filters.reset")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={loading}
                onClick={() => void load()}
                className="gap-1.5"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                {t("actions.refresh")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={loading || !data?.items.length}
                onClick={() => exportLoanReviewsToExcel(data?.items ?? [])}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                {t("actions.exportExcel")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Main Table Container */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : !data?.items.length ? (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 items-center justify-center p-8"><EmptyState message={t("empty")} /></div>
          </Card>
        ) : (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
              <table className={cn(
                "w-full min-w-[1100px] border-collapse text-left text-sm"
              )}>
                <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/70 backdrop-blur-sm">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground text-center w-12">STT</th>
                    {["loan", "product", "borrower", "amount", "term", "risk", "credit", "status", "submitted", "actions"].map((column) => (
                      <th
                        className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground"
                        key={column}
                      >
                        {t(`columns.${column}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((item, index) => (
                    <tr
                      key={item.id}
                      className="group transition-colors duration-150 hover:bg-primary-soft/25"
                    >
                      <td className="px-4 py-3.5 text-center font-mono text-xs text-muted-foreground font-medium">{((query.page ?? 1) - 1) * (query.limit ?? 10) + index + 1}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                        <span
                          className="inline-block max-w-[110px] truncate align-middle font-medium text-foreground/80"
                          title={item.id}
                        >
                          {item.id}
                        </span>
                      </td>
                      <td className="max-w-[200px] px-4 py-3.5">
                        <p
                          className="truncate font-medium text-sm text-foreground"
                          title={formatProductName(item.product.name, item.loanProductId, t)}
                        >
                          {formatProductName(item.product.name, item.loanProductId, t)}
                        </p>
                        <p className="text-xs text-muted-foreground">#{item.loanProductId}</p>
                      </td>
                      <td className="min-w-[140px] px-4 py-3.5">
                        <div className="font-medium text-sm text-foreground">{item.borrower.fullName}</div>
                        <div className="text-xs text-muted-foreground">eKYC {item.borrower.ekycStatus ? enumLabel(item.borrower.ekycStatus, t) : "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-sm text-foreground">
                        {money.format(item.amount)} {item.currency ?? "VND"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-foreground">
                        {t("termMonths", { count: item.termMonths })}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Badge
                          className={cn(riskClass(item.aiRiskLevel), "whitespace-nowrap text-xs px-2.5 py-0.5")}
                          variant="outline"
                        >
                          {enumLabel(item.aiRiskLevel ?? item.aiScoringStatus, t)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm">
                        <span className="font-semibold text-foreground">{item.borrower.creditScore ?? "—"}</span>
                        <span className="text-muted-foreground font-medium"> · {enumLabel(item.borrower.creditRating, t)}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Badge
                          className={cn(statusClass(item.status), "whitespace-nowrap text-xs px-2.5 py-0.5")}
                          variant="outline"
                        >
                          {t(`status.${item.status}`)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground font-medium">
                        {dateValue(item.submittedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 px-3 text-xs font-medium gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150"
                        >
                          <Link href={`${canonicalRoute}/${encodeURIComponent(item.id)}`} className="group flex items-center gap-1.5">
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

            {/* Server-Side Pagination Controls */}
            <div className="shrink-0 border-t border-border px-4 py-3 text-sm text-muted-foreground bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span>
                {t("pagination.summary", { page: data.page, totalPages: Math.max(1, data.totalPages), total: data.total })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={data.page <= 1}
                  onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) - 1 }))}
                  className="h-8 px-2.5 text-xs font-medium gap-1"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {t("pagination.previous")}
                </Button>

                {getPaginationPages(data.page, Math.max(1, data.totalPages)).map((pageItem, idx) =>
                  typeof pageItem === "number" ? (
                    <Button
                      key={pageItem}
                      size="sm"
                      variant={pageItem === data.page ? "default" : "outline"}
                      onClick={() => setQuery((current) => ({ ...current, page: pageItem }))}
                      className={cn(
                        "h-8 min-w-8 px-2 text-xs font-medium",
                        pageItem === data.page
                          ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                          : "hover:bg-muted"
                      )}
                    >
                      {pageItem}
                    </Button>
                  ) : (
                    <span key={`ellipsis-${idx}`} className="px-1 text-xs text-muted-foreground select-none">
                      ...
                    </span>
                  )
                )}

                <Button
                  size="sm"
                  variant="outline"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) + 1 }))}
                  className="h-8 px-2.5 text-xs font-medium gap-1"
                >
                  {t("pagination.next")}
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
