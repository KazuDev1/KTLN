"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import {
  getLoanReviews,
  getLoanReviewSummary,
  type LoanReviewQuery,
} from "../services/loan-review-api";
import type { LoanReviewListResponse, LoanReviewSummary } from "../types";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function statusClass(status: string) {
  if (status === "APPROVED")
    return "border-emerald-200/90 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium";
  if (status === "REJECTED")
    return "border-rose-200/90 bg-rose-50/90 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 font-medium";
  if (status === "CREDIT_ASSESSMENT")
    return "border-amber-200/90 bg-amber-50/90 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-medium";
  if (status === "SUBMITTED")
    return "border-blue-200/90 bg-blue-50/90 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 font-medium";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 font-medium";
}

function riskClass(risk: string | null) {
  if (risk === "LOW")
    return "border-emerald-200/90 bg-emerald-50/90 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium";
  if (risk === "MEDIUM")
    return "border-amber-200/90 bg-amber-50/90 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-medium";
  if (risk === "HIGH" || risk === "CRITICAL")
    return "border-rose-200/90 bg-rose-50/90 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 font-medium";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 font-medium";
}

function TableSkeleton() {
  return (
    <Card className="flex-1 min-h-0 flex flex-col overflow-hidden border shadow-xs">
      <div className="space-y-3 p-4">
        {Array.from({ length: 7 }).map((_, index) => (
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

export function LoanReviewList() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE")
  );

  // SERVER-SIDE PAGINATION: EXACTLY 7 RECORDS PER PAGE
  const [query, setQuery] = useState<LoanReviewQuery>({ page: 1, limit: 7 });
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
    void load();
  }, [load]);

  const updateFilter = (key: keyof LoanReviewQuery, value: string) => {
    setQuery((current) => ({
      ...current,
      [key]: value || undefined,
      page: 1,
    }));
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
      cardClass:
        "border-l-4 border-l-blue-500 dark:border-l-blue-400 bg-blue-50/40 dark:bg-blue-950/20",
      iconClass: "text-blue-600 dark:text-blue-400",
      iconBgClass: "p-2 rounded-lg bg-blue-100/70 dark:bg-blue-900/40",
      numClass: "text-blue-950 dark:text-blue-50",
    },
    {
      key: "CREDIT_ASSESSMENT" as const,
      icon: ClipboardCheck,
      cardClass:
        "border-l-4 border-l-amber-500 dark:border-l-amber-400 bg-amber-50/40 dark:bg-amber-950/20",
      iconClass: "text-amber-600 dark:text-amber-400",
      iconBgClass: "p-2 rounded-lg bg-amber-100/70 dark:bg-amber-900/40",
      numClass: "text-amber-950 dark:text-amber-50",
    },
    {
      key: "APPROVED" as const,
      icon: ClipboardCheck,
      cardClass:
        "border-l-4 border-l-emerald-500 dark:border-l-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/20",
      iconClass: "text-emerald-600 dark:text-emerald-400",
      iconBgClass: "p-2 rounded-lg bg-emerald-100/70 dark:bg-emerald-900/40",
      numClass: "text-emerald-950 dark:text-emerald-50",
    },
    {
      key: "REJECTED" as const,
      icon: XCircle,
      cardClass:
        "border-l-4 border-l-rose-500 dark:border-l-rose-400 bg-rose-50/40 dark:bg-rose-950/20",
      iconClass: "text-rose-600 dark:text-rose-400",
      iconBgClass: "p-2 rounded-lg bg-rose-100/70 dark:bg-rose-900/40",
      numClass: "text-rose-950 dark:text-rose-50",
    },
  ];

  return (
    <PageContainer className="flex-1 min-h-0 flex flex-col space-y-4">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            onClick={() => void load()}
            variant="outline"
            disabled={loading}
            className="h-9 px-3 text-sm gap-1.5 hover:bg-muted"
          >
            <RefreshCw className="h-4 w-4" />
            {t("actions.refresh")}
          </Button>
        }
        className="shrink-0 pb-3"
      />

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
      <Card className="shrink-0 border shadow-2xs">
        <CardContent className="p-3.5">
          <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-8 items-center">
            <div className="xl:col-span-2">
              <Input
                className="h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary"
                value={draftSearch}
                onChange={(event) => setDraftSearch(event.target.value)}
                placeholder={t("filters.search")}
                onKeyDown={(event) => {
                  if (event.key === "Enter") updateFilter("search", draftSearch);
                }}
              />
            </div>
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={query.status ?? ""}
              onChange={(event) => updateFilter("status", event.target.value)}
              aria-label={t("filters.status")}
            >
              <option value="">{t("filters.allStatuses")}</option>
              {["SUBMITTED", "CREDIT_ASSESSMENT", "APPROVED", "REJECTED"].map((status) => (
                <option key={status} value={status}>
                  {t(`status.${status}`)}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={query.loanProductId ?? ""}
              onChange={(event) => updateFilter("loanProductId", event.target.value)}
              aria-label={t("filters.product")}
            >
              <option value="">{t("filters.allProducts")}</option>
              {(data?.productOptions ?? []).map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={query.aiRiskLevel ?? ""}
              onChange={(event) => updateFilter("aiRiskLevel", event.target.value)}
              aria-label={t("filters.risk")}
            >
              <option value="">{t("filters.allRisks")}</option>
              {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((risk) => (
                <option key={risk} value={risk}>
                  {risk}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              value={query.creditRating ?? ""}
              onChange={(event) => updateFilter("creditRating", event.target.value)}
              aria-label={t("filters.rating")}
            >
              <option value="">{t("filters.allRatings")}</option>
              {["A", "B", "C", "D", "E"].map((rating) => (
                <option key={rating} value={rating}>
                  {rating}
                </option>
              ))}
            </select>
            <Input
              type="date"
              className="h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary"
              value={query.fromDate ?? ""}
              onChange={(event) => updateFilter("fromDate", event.target.value)}
              aria-label={t("filters.fromDate")}
            />
            <Input
              type="date"
              className="h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary"
              value={query.toDate ?? ""}
              onChange={(event) => updateFilter("toDate", event.target.value)}
              aria-label={t("filters.toDate")}
            />
            <div className="flex gap-2 xl:col-span-1">
              <Button
                className="flex-1 h-9 text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => updateFilter("search", draftSearch)}
              >
                {t("filters.apply")}
              </Button>
              <Button
                variant="outline"
                className="h-9 text-sm px-3"
                onClick={() => {
                  setDraftSearch("");
                  setQuery({ page: 1, limit: 7 });
                }}
              >
                {t("filters.reset")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Table Container */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : !data?.items.length ? (
          <EmptyState message={t("empty")} />
        ) : (
          <Card className="flex-1 min-h-0 flex flex-col overflow-hidden border shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
              <table className="w-full min-w-[1100px] text-left border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-slate-100/90 dark:bg-slate-800/90 backdrop-blur-sm border-b border-border shadow-2xs">
                  <tr>
                    {["loan", "product", "borrower", "amount", "term", "risk", "credit", "status", "submitted", "actions"].map((column) => (
                      <th
                        className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200"
                        key={column}
                      >
                        {t(`columns.${column}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((item) => (
                    <tr
                      key={item.id}
                      className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors duration-150"
                    >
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
                          title={item.product.name ?? `#${item.loanProductId}`}
                        >
                          {item.product.name ?? `#${item.loanProductId}`}
                        </p>
                        <p className="text-xs text-muted-foreground">#{item.loanProductId}</p>
                      </td>
                      <td className="min-w-[140px] px-4 py-3.5">
                        <div className="font-medium text-sm text-foreground">{item.borrower.fullName}</div>
                        <div className="text-xs text-muted-foreground">eKYC {item.borrower.ekycStatus ?? "—"}</div>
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
                          {item.aiRiskLevel ?? item.aiScoringStatus ?? "—"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm">
                        <span className="font-semibold text-foreground">{item.borrower.creditScore ?? "—"}</span>
                        <span className="text-muted-foreground font-medium"> · {item.borrower.creditRating ?? "—"}</span>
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
                            <Eye className="h-3.5 w-3.5" />
                            {t("actions.view")}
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

                {Array.from({ length: Math.max(1, data.totalPages) }, (_, i) => i + 1).map((pageNum) => (
                  <Button
                    key={pageNum}
                    size="sm"
                    variant={pageNum === data.page ? "default" : "outline"}
                    onClick={() => setQuery((current) => ({ ...current, page: pageNum }))}
                    className={cn(
                      "h-8 min-w-8 px-2 text-xs font-medium",
                      pageNum === data.page
                        ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                        : "hover:bg-muted"
                    )}
                  >
                    {pageNum}
                  </Button>
                ))}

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
