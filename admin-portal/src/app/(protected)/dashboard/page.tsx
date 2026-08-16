"use client";

import { useEffect, useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  Users,
  PiggyBank,
  BriefcaseBusiness,
  ClipboardCheck,
  RefreshCw,
  AlertTriangle,
  FileSearch,
  ChevronRight,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { MetricCard } from "@/components/cards/metric-card";
import { SectionCard } from "@/components/cards/section-card";
import { SummaryCard } from "@/components/cards/summary-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/auth-context";
import { getDashboardSummary, type DashboardSummary } from "@/features/dashboard/dashboard-api";
import { getLoanReviews } from "@/features/loans/services/loan-review-api";
import type { LoanReviewListResponse } from "@/features/loans/types";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("vi-VN");

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function statusClass(status: string) {
  if (status === "APPROVED") return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "REJECTED") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "CREDIT_ASSESSMENT") return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "SUBMITTED") return "border-info/30 bg-info/10 text-info font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

function riskClass(risk: string | null) {
  if (risk === "LOW") return "border-success/30 bg-success/10 text-success font-semibold";
  if (risk === "MEDIUM") return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (risk === "HIGH" || risk === "CRITICAL" || risk === "VERY_HIGH") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

export default function DashboardPage() {
  const tDashboard = useTranslations("dashboard");
  const tCommon = useTranslations("common");
  const tLoanReview = useTranslations("loan-review");
  const { accessToken } = useAuth();
  
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentLoans, setRecentLoans] = useState<LoanReviewListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const [sumData, loansData] = await Promise.all([
        getDashboardSummary(accessToken),
        getLoanReviews(accessToken, { page: 1, limit: 5 })
      ]);
      setSummary(sumData);
      setRecentLoans(loansData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // Prevent synchronous setState within effect by deferring loadData
    void Promise.resolve().then(() => {
      loadData();
    });
  }, [loadData]);

  return (
    <PageContainer className="gap-3.5">
      {error ? (
        <ErrorState message={error} onAction={loadData} />
      ) : (
        <>
          <section className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              icon={<Users className="h-5 w-5" />}
              label={tDashboard("metrics.totalBorrowers")}
              value={summary ? summary.totalBorrowers.toString() : "0"}
              loading={loading}
            />
            <MetricCard
              icon={<PiggyBank className="h-5 w-5" />}
              label={tDashboard("metrics.totalInvestors")}
              value={summary ? summary.totalInvestors.toString() : "0"}
              loading={loading}
            />
            <MetricCard
              icon={<ClipboardCheck className="h-5 w-5" />}
              label={tDashboard("metrics.pendingLoans")}
              value={summary ? summary.pendingReviewLoans.toString() : "0"}
              loading={loading}
            />
            <MetricCard
              icon={<BriefcaseBusiness className="h-5 w-5" />}
              label={tDashboard("metrics.activeLoans")}
              value={summary ? summary.activeLoans.toString() : "0"}
              loading={loading}
            />
          </section>

          <section className="grid gap-3.5 xl:grid-cols-[1fr_360px] items-start">
            <SectionCard
              title={tDashboard("sections.recentLoans")}
              actions={
                <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="gap-1.5 h-8 text-xs">
                  <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                  {tDashboard("actions.refresh")}
                </Button>
              }
            >
              <div className="flex flex-col min-h-[350px]">
                <div className="flex-1 overflow-auto scrollbar-thin">
                {loading ? (
                  <div className="space-y-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full" />
                    ))}
                  </div>
                ) : !recentLoans?.items.length ? (
                  <EmptyState message={tDashboard("empty.noRecentLoans")} />
                ) : (
                  <table className="w-full text-left text-sm border-collapse">
                    <thead className="border-b border-border bg-slate-50/50 dark:bg-slate-800/20 text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium text-center w-12">STT</th>
                        <th className="px-4 py-3 font-medium">{tLoanReview("columns.borrower")}</th>
                        <th className="px-4 py-3 font-medium">{tLoanReview("columns.amount")}</th>
                        <th className="px-4 py-3 font-medium">{tLoanReview("columns.risk")}</th>
                        <th className="px-4 py-3 font-medium">{tLoanReview("columns.status")}</th>
                        <th className="px-4 py-3 font-medium text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {recentLoans.items.map((item, index) => (
                        <tr key={item.id} className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground font-medium">{index + 1}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground">{item.borrower.fullName}</div>
                            <div className="text-xs text-muted-foreground">{dateValue(item.submittedAt)}</div>
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            {money.format(item.amount)} {item.currency ?? "VND"}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className={cn("text-xs px-2 py-0.5", riskClass(item.aiRiskLevel))}>
                              {item.aiRiskLevel ?? "—"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className={cn("text-xs px-2 py-0.5 whitespace-nowrap", statusClass(item.status))}>
                              {tLoanReview(`status.${item.status}`)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button asChild size="sm" variant="outline" className="h-8 px-2.5">
                              <Link href={`/loan-applications/${encodeURIComponent(item.id)}`}>
                                {tCommon("actions.view")}
                                <ChevronRight className="h-3.5 w-3.5 ml-1" />
                              </Link>
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              {!loading && recentLoans?.items.length ? (
                <div className="border-t border-border mt-6 pt-4 flex justify-center">
                  <Button asChild variant="ghost" className="text-primary h-auto p-2 hover:bg-primary/10">
                    <Link href="/loan-applications">
                      {tDashboard("loans.viewAll")}
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Link>
                  </Button>
                </div>
              ) : null}
            </div>
            </SectionCard>

            <div className="space-y-6">
              <SectionCard title={tDashboard("sections.needsAttention")}>
                <div className="space-y-3">
                  <SummaryCard label={tDashboard("attention.pendingReview")}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-warning/10 text-warning">
                        <FileSearch className="h-5 w-5" />
                      </span>
                      {loading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-bold">{summary?.attention.pendingReview ?? 0}</div>}
                    </div>
                  </SummaryCard>

                  <SummaryCard label={tDashboard("attention.highRisk")}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-destructive/10 text-destructive">
                        <AlertTriangle className="h-5 w-5" />
                      </span>
                      {loading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-bold">{summary?.attention.highRisk ?? 0}</div>}
                    </div>
                  </SummaryCard>
                </div>
              </SectionCard>
            </div>
          </section>
        </>
      )}
    </PageContainer>
  );
}
