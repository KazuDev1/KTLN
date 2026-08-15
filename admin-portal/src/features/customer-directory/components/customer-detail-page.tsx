"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingState } from "@/components/feedback/loading-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { useAuth } from "@/features/auth/auth-context";
import { getBorrowerDetail, getInvestorDetail } from "../services/customer-directory-api";
import type { BorrowerDetail, CustomerKind, EkycDetail, InvestorDetail } from "../types";

const money = new Intl.NumberFormat("vi-VN");

function formatDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : "—";
}

function formatMoney(value: number | null | undefined) {
  return value == null ? "—" : `${money.format(value)} ₫`;
}

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function statusClass(value: string | null | undefined, kind: "status" | "ekyc" = "status") {
  if (kind === "ekyc" && value === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (kind === "ekyc" && (value === "REJECTED" || value === "EXPIRED")) return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  if (kind === "ekyc" && value !== "NOT_STARTED") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
  if (value === "ACTIVE" || value === "COMPLETED" || value === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (value === "REJECTED" || value === "CANCELLED" || value === "FAILED" || value === "DISABLED") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-medium text-foreground">{value}</p></div>;
}

function EkycCard({ t, ekyc }: { t: (key: string) => string; ekyc: EkycDetail | null }) {
  if (!ekyc) return <EmptyState message={t("detail.noData")} />;
  const statusKey = ekyc.status ?? "NOT_STARTED";
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    <Metric label={t("detail.status")} value={statusKey === "NOT_STARTED" ? t("ekyc.NOT_STARTED") : statusKey === "APPROVED" ? t("ekyc.APPROVED") : statusKey === "REJECTED" ? t("ekyc.REJECTED") : statusKey} />
    <Metric label={t("detail.documentType")} value={valueOrDash(ekyc.documentType)} />
    <Metric label={t("detail.citizenId")} value={valueOrDash(ekyc.citizenIdMasked)} />
    <Metric label={t("detail.liveness")} value={ekyc.livenessResult == null ? "—" : ekyc.livenessResult ? t("detail.passed") : t("detail.failed")} />
    <Metric label={t("detail.faceMatch")} value={ekyc.faceMatchScore == null ? "—" : `${ekyc.faceMatchScore}%`} />
    <Metric label={t("detail.approvedAt")} value={formatDate(ekyc.approvedAt)} />
    <Metric label={t("detail.joined")} value={formatDate(ekyc.submittedAt)} />
    <Metric label={t("detail.lastLogin")} value={formatDate(ekyc.updatedAt)} />
  </div>;
}

function FineractCard({ t, data }: { t: (key: string) => string; data: BorrowerDetail["fineract"] }) {
  return <div className="space-y-4">
    {data.client ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.clientId")} value={data.client.clientId} /><Metric label={t("detail.accountNo")} value={valueOrDash(data.client.accountNo)} /><Metric label={t("detail.clientStatus")} value={data.client.status} /><Metric label={t("detail.syncStatus")} value={data.client.syncStatus} /></div> : <EmptyState message={t("detail.noData")} />}
    {data.savingsAccounts.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.accountNo")}</th><th className="px-3 py-2">{t("detail.bankName")}</th><th className="px-3 py-2">{t("detail.currency")}</th><th className="px-3 py-2">{t("detail.clientStatus")}</th><th className="px-3 py-2">{t("detail.default")}</th></tr></thead><tbody className="divide-y divide-border">{data.savingsAccounts.map((account) => <tr key={account.id}><td className="px-3 py-2">{valueOrDash(account.accountNo)}</td><td className="px-3 py-2">{valueOrDash(account.bankName)}</td><td className="px-3 py-2">{valueOrDash(account.currency)}</td><td className="px-3 py-2"><Badge className={statusClass(account.status)}>{account.status}</Badge></td><td className="px-3 py-2">{account.isDefault ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : "—"}</td></tr>)}</tbody></table></div> : null}
  </div>;
}

export function CustomerDetailPage({ kind }: { kind: CustomerKind }) {
  const t = useTranslations("customer-directory");
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { accessToken, user } = useAuth();
  const isStaff = user?.actorType === "STAFF" && user.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE");
  const id = decodeURIComponent(params.id);
  const [data, setData] = useState<BorrowerDetail | InvestorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !isStaff) return;
    setLoading(true);
    setError("");
    try {
      setData(kind === "borrower" ? await getBorrowerDetail(accessToken, id) : await getInvestorDetail(accessToken, id));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, id, isStaff, kind, t]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  if (!isStaff) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading && !data) return <PageContainer><LoadingState /></PageContainer>;
  if (error) return <PageContainer><ErrorState message={error} onAction={() => void load()} actionLabel={t("detail.refresh")} /></PageContainer>;
  if (!data) return <PageContainer><EmptyState message={t("detail.noData")} /></PageContainer>;

  const borrower = kind === "borrower" ? data as BorrowerDetail : null;
  const investor = kind === "investor" ? data as InvestorDetail : null;
  const title = kind === "borrower" ? t("detail.borrowerTitle") : t("detail.investorTitle");
  return <PageContainer className="space-y-4">
    <PageHeader title={title} description={data.user.fullName} actions={<><Button variant="outline" onClick={() => router.push(`/${kind === "borrower" ? "borrowers" : "investors"}`)}><ArrowLeft className="h-4 w-4" />{t("detail.back")}</Button><Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{t("detail.refresh")}</Button></>} />

    <Card><CardHeader><CardTitle>{t("detail.account")}</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.fullName")} value={data.user.fullName} /><Metric label={t("detail.phone")} value={data.user.phoneNumber} /><Metric label={t("detail.email")} value={valueOrDash(data.user.email)} /><Metric label={t("detail.role")} value={data.user.roles.join(", ")} /><Metric label={t("detail.status")} value={data.user.status} /><Metric label={t("detail.joined")} value={formatDate(data.user.createdAt)} /><Metric label={t("detail.lastLogin")} value={formatDate(data.user.lastLoginAt)} /><Metric label={t("detail.dateOfBirth")} value={formatDate(data.user.dateOfBirth)} /></CardContent></Card>

    {borrower ? <>
      <Card><CardHeader><CardTitle>{t("detail.profile")}</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.employment")} value={valueOrDash(borrower.profile?.employmentStatus)} /><Metric label={t("detail.employer")} value={valueOrDash(borrower.profile?.employerName)} /><Metric label={t("detail.monthlyIncome")} value={formatMoney(borrower.profile?.monthlyIncome)} /><Metric label={t("detail.gender")} value={valueOrDash(borrower.user.gender)} /></CardContent></Card>
      <Card><CardHeader><CardTitle>{t("detail.credit")}</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"><Metric label={t("detail.score")} value={valueOrDash(borrower.credit.score)} /><Metric label={t("detail.rating")} value={valueOrDash(borrower.credit.rating)} /><Metric label={t("detail.limit")} value={formatMoney(borrower.credit.creditLimit)} /><Metric label={t("detail.debtGroup")} value={valueOrDash(borrower.credit.debtGroup)} /><Metric label={t("detail.scoreUpdated")} value={formatDate(borrower.credit.updatedAt)} /></CardContent></Card>
      <Card><CardHeader><CardTitle>{t("detail.verification")}</CardTitle></CardHeader><CardContent><EkycCard t={t} ekyc={borrower.ekyc} /></CardContent></Card>
      <Card><CardHeader><CardTitle>{t("detail.loans")}</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-3"><SummaryCard label={t("detail.loanCount")}><span className="text-xl font-semibold">{borrower.loanSummary.totalCount}</span></SummaryCard><SummaryCard label={t("detail.activeLoanCount")}><span className="text-xl font-semibold">{borrower.loanSummary.activeCount}</span></SummaryCard><SummaryCard label={t("detail.totalLoanAmount")}><span className="text-xl font-semibold">{formatMoney(borrower.loanSummary.totalAmount)}</span></SummaryCard></div>{borrower.recentLoans.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.loanId")}</th><th className="px-3 py-2">{t("detail.amount")}</th><th className="px-3 py-2">{t("detail.loanStatus")}</th><th className="px-3 py-2">{t("detail.joined")}</th></tr></thead><tbody className="divide-y divide-border">{borrower.recentLoans.map((loan) => <tr key={loan.id}><td className="px-3 py-2 font-mono text-xs">{loan.id}</td><td className="px-3 py-2">{formatMoney(loan.amount)}</td><td className="px-3 py-2"><Badge className={statusClass(loan.status)}>{t(`loanStatus.${loan.status}`)}</Badge></td><td className="px-3 py-2">{formatDate(loan.createdAt)}</td></tr>)}</tbody></table></div> : <EmptyState message={t("detail.noData")} />}</CardContent></Card>
    </> : null}

    {investor ? <>
      <Card><CardHeader><CardTitle>{t("detail.profile")}</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.bankName")} value={valueOrDash(investor.profile?.bankName)} /><Metric label={t("detail.bankVerifiedAt")} value={formatDate(investor.profile?.bankVerifiedAt)} /><Metric label={t("detail.riskTolerance")} value={valueOrDash(investor.profile?.riskTolerance)} /><Metric label={t("detail.investmentTier")} value={valueOrDash(investor.profile?.investmentTier)} /></CardContent></Card>
      <Card><CardHeader><CardTitle>{t("detail.verification")}</CardTitle></CardHeader><CardContent><EkycCard t={t} ekyc={investor.ekyc} /></CardContent></Card>
      <Card><CardHeader><CardTitle>{t("detail.investments")}</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-3"><SummaryCard label={t("detail.investmentCount")}><span className="text-xl font-semibold">{investor.investmentSummary.totalCount}</span></SummaryCard><SummaryCard label={t("detail.activeInvestmentCount")}><span className="text-xl font-semibold">{investor.investmentSummary.activeCount}</span></SummaryCard><SummaryCard label={t("detail.totalInvestmentAmount")}><span className="text-xl font-semibold">{formatMoney(investor.investmentSummary.totalAmount)}</span></SummaryCard></div>{investor.recentInvestments.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.investmentId")}</th><th className="px-3 py-2">{t("detail.loanId")}</th><th className="px-3 py-2">{t("detail.amount")}</th><th className="px-3 py-2">{t("detail.investmentStatus")}</th><th className="px-3 py-2">{t("detail.joined")}</th></tr></thead><tbody className="divide-y divide-border">{investor.recentInvestments.map((investment) => <tr key={investment.id}><td className="px-3 py-2 font-mono text-xs">{investment.id}</td><td className="px-3 py-2 font-mono text-xs">{investment.loanId}</td><td className="px-3 py-2">{formatMoney(investment.amount)}</td><td className="px-3 py-2"><Badge className={statusClass(investment.status)}>{t(`investmentStatus.${investment.status}`)}</Badge></td><td className="px-3 py-2">{formatDate(investment.createdAt)}</td></tr>)}</tbody></table></div> : <EmptyState message={t("detail.noData")} />}</CardContent></Card>
    </> : null}

    <Card><CardHeader><CardTitle>{t("detail.fineract")}</CardTitle></CardHeader><CardContent><FineractCard t={t} data={data.fineract} /></CardContent></Card>
  </PageContainer>;
}
