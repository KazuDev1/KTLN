"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, RefreshCw } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/feedback/loading-state";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { getLoanReviews, type LoanReviewQuery } from "../services/loan-review-api";
import type { LoanReviewListResponse } from "../types";

const money = new Intl.NumberFormat("vi-VN");

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

export function LoanReviewList() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const [query, setQuery] = useState<LoanReviewQuery>({ page: 1, limit: 20 });
  const [draftSearch, setDraftSearch] = useState("");
  const [data, setData] = useState<LoanReviewListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true);
    setError("");
    try {
      setData(await getLoanReviews(accessToken, query));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, canReview, query, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (!canReview) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  const updateFilter = (key: string, value: string) => {
    setQuery((current) => ({ ...current, [key]: value || undefined, page: 1 }));
  };

  return (
    <PageContainer>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<Button onClick={() => void load()} variant="outline" disabled={loading}><RefreshCw className="h-4 w-4" />{t("filters.apply")}</Button>}
      />
      <Card className="mt-5">
        <CardContent className="grid gap-3 p-4 md:grid-cols-5">
          <Input value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} placeholder={t("filters.search")} onKeyDown={(event) => { if (event.key === "Enter") updateFilter("search", draftSearch); }} />
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.status ?? ""} onChange={(event) => updateFilter("status", event.target.value)} aria-label={t("filters.status")}>
            <option value="">{t("filters.allStatuses")}</option><option value="CREDIT_ASSESSMENT">{t("status.CREDIT_ASSESSMENT")}</option><option value="APPROVED">{t("status.APPROVED")}</option><option value="REJECTED">{t("status.REJECTED")}</option>
          </select>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.aiRiskLevel ?? ""} onChange={(event) => updateFilter("aiRiskLevel", event.target.value)} aria-label={t("filters.risk")}>
            <option value="">{t("filters.allRisks")}</option><option value="LOW">LOW</option><option value="MEDIUM">MEDIUM</option><option value="HIGH">HIGH</option><option value="CRITICAL">CRITICAL</option>
          </select>
          <select className="h-9 rounded-md border border-input bg-background px-3 text-sm" value={query.creditRating ?? ""} onChange={(event) => updateFilter("creditRating", event.target.value)} aria-label={t("filters.rating")}>
            <option value="">{t("filters.allRatings")}</option>{["A", "B", "C", "D", "E"].map((rating) => <option key={rating} value={rating}>{rating}</option>)}
          </select>
          <div className="flex gap-2"><Button className="flex-1" onClick={() => updateFilter("search", draftSearch)}>{t("filters.apply")}</Button><Button variant="outline" onClick={() => { setDraftSearch(""); setQuery({ page: 1, limit: 20 }); }}>{t("filters.reset")}</Button></div>
        </CardContent>
      </Card>
      <div className="mt-5">
        {loading ? <LoadingState label={t("loading")} /> : error ? <ErrorState message={error} onAction={() => void load()} /> : !data?.items.length ? <EmptyState message={t("empty")} /> : (
          <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-border bg-muted/40"><tr>{["loan", "borrower", "amount", "term", "risk", "status", "submitted", "actions"].map((column) => <th className="whitespace-nowrap px-4 py-3 font-medium" key={column}>{t(`columns.${column}`)}</th>)}</tr></thead><tbody className="divide-y divide-border">{data.items.map((item) => <tr key={item.id} className="hover:bg-muted/20"><td className="px-4 py-3 font-mono text-xs">{item.id}</td><td className="px-4 py-3"><div className="font-medium">{item.borrower.fullName}</div><div className="text-xs text-muted-foreground">{item.borrower.creditRating ?? "—"} · eKYC {item.borrower.ekycStatus ?? "—"}</div></td><td className="whitespace-nowrap px-4 py-3">{money.format(item.amount)} {item.currency ?? "VND"}</td><td className="px-4 py-3">{item.termMonths}m</td><td className="px-4 py-3"><Badge variant="outline">{item.aiRiskLevel ?? item.aiScoringStatus ?? "—"}</Badge></td><td className="px-4 py-3"><Badge variant="outline">{t(`status.${item.status}`)}</Badge></td><td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{dateValue(item.submittedAt)}</td><td className="px-4 py-3"><Button asChild size="sm" variant="outline"><Link href={`/loans/${encodeURIComponent(item.id)}`}>{t("actions.view")}<ArrowRight className="h-3.5 w-3.5" /></Link></Button></td></tr>)}</tbody></table></div><div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted-foreground"><span>{t("pagination.summary", { page: data.page, totalPages: Math.max(1, data.totalPages), total: data.total })}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={data.page <= 1 || loading} onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) - 1 }))}>{t("pagination.previous")}</Button><Button size="sm" variant="outline" disabled={data.page >= data.totalPages || loading} onClick={() => setQuery((current) => ({ ...current, page: (current.page ?? 1) + 1 }))}>{t("pagination.next")}</Button></div></div></Card>
        )}
      </div>
    </PageContainer>
  );
}
