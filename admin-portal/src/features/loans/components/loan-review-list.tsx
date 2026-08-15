"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, ClipboardCheck, RefreshCw, XCircle } from "lucide-react";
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

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function statusClass(status: string) {
  if (status === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "REJECTED") return "border-rose-200 bg-rose-50 text-rose-700";
  if (status === "CREDIT_ASSESSMENT") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-slate-200 bg-slate-50 text-slate-700";
}

function riskClass(risk: string | null) {
  if (risk === "LOW") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (risk === "HIGH" || risk === "CRITICAL") return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-amber-200 bg-amber-50 text-amber-800";
}

function TableSkeleton() {
  return (
    <Card className="overflow-hidden">
      <div className="space-y-3 p-4">
        {Array.from({ length: 6 }).map((_, index) => (
          <div className="grid grid-cols-8 gap-3" key={index}>
            {Array.from({ length: 8 }).map((__, cell) => <Skeleton className="h-8" key={cell} />)}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function LoanReviewList() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const [query, setQuery] = useState<LoanReviewQuery>({ page: 1, limit: 20 });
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
    // The request synchronizes this page with server-side pagination/filter state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  const summaryCards: Array<{ key: keyof LoanReviewSummary; icon: typeof ClipboardCheck }> = [
    { key: "SUBMITTED", icon: ClipboardCheck },
    { key: "CREDIT_ASSESSMENT", icon: ClipboardCheck },
    { key: "APPROVED", icon: ClipboardCheck },
    { key: "REJECTED", icon: XCircle },
  ];

  return (
    <PageContainer>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<Button onClick={() => void load()} variant="outline" disabled={loading}><RefreshCw className="h-4 w-4" />{t("actions.refresh")}</Button>}
      />

      <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("summary.title")}>
        {summaryCards.map(({ key, icon: Icon }) => (
          <SummaryCard key={key} label={t(`summary.${key}`)}>
            <div className="flex items-center justify-between">
              <strong className="text-2xl tabular-nums">{loading ? "—" : (summary?.[key] ?? 0)}</strong>
              <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            </div>
          </SummaryCard>
        ))}
      </section>

      <Card className="mt-5">
        <CardContent className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-4">
          <Input
            value={draftSearch}
            onChange={(event) => setDraftSearch(event.target.value)}
            placeholder={t("filters.search")}
            onKeyDown={(event) => { if (event.key === "Enter") updateFilter("search", draftSearch); }}
          />
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.status ?? ""} onChange={(event) => updateFilter("status", event.target.value)} aria-label={t("filters.status")}>
            <option value="">{t("filters.allStatuses")}</option>
            {["SUBMITTED", "CREDIT_ASSESSMENT", "APPROVED", "REJECTED"].map((status) => <option key={status} value={status}>{t(`status.${status}`)}</option>)}
          </select>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.loanProductId ?? ""} onChange={(event) => updateFilter("loanProductId", event.target.value)} aria-label={t("filters.product")}>
            <option value="">{t("filters.allProducts")}</option>
            {(data?.productOptions ?? []).map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.aiRiskLevel ?? ""} onChange={(event) => updateFilter("aiRiskLevel", event.target.value)} aria-label={t("filters.risk")}>
            <option value="">{t("filters.allRisks")}</option>
            {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((risk) => <option key={risk} value={risk}>{risk}</option>)}
          </select>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.creditRating ?? ""} onChange={(event) => updateFilter("creditRating", event.target.value)} aria-label={t("filters.rating")}>
            <option value="">{t("filters.allRatings")}</option>
            {["A", "B", "C", "D", "E"].map((rating) => <option key={rating} value={rating}>{rating}</option>)}
          </select>
          <Input type="date" value={query.fromDate ?? ""} onChange={(event) => updateFilter("fromDate", event.target.value)} aria-label={t("filters.fromDate")} />
          <Input type="date" value={query.toDate ?? ""} onChange={(event) => updateFilter("toDate", event.target.value)} aria-label={t("filters.toDate")} />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => updateFilter("search", draftSearch)}>{t("filters.apply")}</Button>
            <Button variant="outline" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: 20 }); }}>{t("filters.reset")}</Button>
          </div>
        </CardContent>
      </Card>

      <div className="mt-5">
        {loading ? <TableSkeleton /> : error ? <ErrorState message={error} onAction={() => void load()} /> : !data?.items.length ? <EmptyState message={t("empty")} /> : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] text-left text-sm">
                <thead className="border-b border-border bg-muted/40"><tr>
                  {["loan", "product", "borrower", "amount", "term", "risk", "credit", "status", "submitted", "actions"].map((column) => <th className="whitespace-nowrap px-4 py-3 font-medium" key={column}>{t(`columns.${column}`)}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((item) => <tr key={item.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-xs">{item.id}</td>
                    <td className="max-w-48 px-4 py-3"><p className="truncate font-medium">{item.product.name ?? `#${item.loanProductId}`}</p><p className="text-xs text-muted-foreground">#{item.loanProductId}</p></td>
                    <td className="px-4 py-3"><div className="font-medium">{item.borrower.fullName}</div><div className="text-xs text-muted-foreground">eKYC {item.borrower.ekycStatus ?? "—"}</div></td>
                    <td className="whitespace-nowrap px-4 py-3">{money.format(item.amount)} {item.currency ?? "VND"}</td>
                    <td className="px-4 py-3">{t("termMonths", { count: item.termMonths })}</td>
                    <td className="px-4 py-3"><Badge className={riskClass(item.aiRiskLevel)} variant="outline">{item.aiRiskLevel ?? item.aiScoringStatus ?? "—"}</Badge></td>
                    <td className="px-4 py-3"><span className="font-medium">{item.borrower.creditScore ?? "—"}</span><span className="text-muted-foreground"> · {item.borrower.creditRating ?? "—"}</span></td>
                    <td className="px-4 py-3"><Badge className={statusClass(item.status)} variant="outline">{t(`status.${item.status}`)}</Badge></td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{dateValue(item.submittedAt)}</td>
                    <td className="px-4 py-3"><Button asChild size="sm" variant="outline"><Link href={`${canonicalRoute}/${encodeURIComponent(item.id)}`}>{t("actions.view")}<ArrowRight className="h-3.5 w-3.5" /></Link></Button></td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>{t("pagination.summary", { page: data.page, totalPages: Math.max(1, data.totalPages), total: data.total })}</span>
              <div className="flex gap-2"><Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) - 1 }))}>{t("pagination.previous")}</Button><Button size="sm" variant="outline" disabled={data.page >= data.totalPages} onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) + 1 }))}>{t("pagination.next")}</Button></div>
            </div>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
