/* eslint-disable @next/next/no-img-element -- eKYC previews use short-lived, authorized storage URLs. */
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Clock3,
  Eye,
  ShieldCheck,
  X,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingState } from "@/components/feedback/loading-state";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import {
  approveLoanReview,
  getLoanReviewDetail,
  rejectLoanReview,
} from "../services/loan-review-api";
import type { LoanReviewDetail as LoanReviewDetailData } from "../types";

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";
type ModalKind = "loan" | "borrower" | "ekyc" | "ai" | "schedule" | "blockchain" | "timeline";
type Translate = ReturnType<typeof useTranslations>;

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(value))
    : "—";
}

function formatMoney(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : money.format(value);
}

function statusClass(status: string | null) {
  if (status === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (status === "REJECTED") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  if (status === "CREDIT_ASSESSMENT" || status === "PENDING" || status === "SUBMITTED" || status === "UNDER_REVIEW" || status === "IN_PROGRESS") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
}

function riskClass(risk: string | null) {
  if (risk === "LOW") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (risk === "MEDIUM") return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
  if (risk === "HIGH" || risk === "CRITICAL") return "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  return "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300";
}

const enumTranslationKeys: Record<string, string> = {
  "periodFrequencyType.months": "values.monthly",
  "interestType.declining.balance": "values.decliningBalance",
  "amortizationType.equal.installments": "values.equalInstallments",
  APPROVE: "values.approve",
  APPROVED: "values.approved",
  REVIEW: "values.review",
  REJECT: "values.reject",
  LOW: "values.low",
  MEDIUM: "values.medium",
  HIGH: "values.high",
  CRITICAL: "values.critical",
  CONFIRMED: "values.confirmed",
  FAILED: "values.failed",
  SKIPPED: "values.skipped",
  NOT_RECORDED: "values.notRecorded",
};

function humanize(value: string) {
  return value
    .replace(/[._]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function enumLabel(value: string | null | undefined, t: Translate) {
  if (!value) return t("detail.notAvailable");
  const key = enumTranslationKeys[value];
  return key ? t(key) : humanize(value);
}

function Metric({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={emphasis ? "mt-1 truncate text-lg font-semibold tracking-tight" : "mt-1 truncate text-sm font-medium"}>{value}</p>
    </div>
  );
}

function DetailGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>;
}

function ViewDetailsButton({ label, onClick, disabled = false }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button className="h-7 shrink-0 px-2 text-xs" disabled={disabled} onClick={onClick} size="sm" variant="ghost">
      <Eye className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}

function TimelineIcon({ event }: { event: string }) {
  if (event === "APPROVED") return <CircleCheck className="h-3.5 w-3.5" />;
  if (event === "BLOCKCHAIN_EVIDENCE_RECORDED") return <ShieldCheck className="h-3.5 w-3.5" />;
  return <Clock3 className="h-3.5 w-3.5" />;
}

function ReviewDetailDialog({
  active,
  detail,
  onClose,
  onPreviewDocument,
  t,
}: {
  active: ModalKind | null;
  detail: LoanReviewDetailData;
  onClose: () => void;
  onPreviewDocument: (document: { side: string; url: string }) => void;
  t: Translate;
}) {
  const title = active === "loan"
    ? t("detail.loanDetails")
    : active === "borrower"
      ? t("detail.borrowerDetails")
      : active === "ekyc"
        ? t("detail.ekycDetails")
        : active === "ai"
          ? t("detail.aiDetails")
          : active === "schedule"
            ? t("detail.scheduleDetails")
            : active === "blockchain"
              ? t("detail.blockchainDetails")
              : t("detail.timelineDetails");
  const description = active === "schedule" ? t("detail.scheduleModalDescription") : t("detail.modalDescription");
  const contentClass = active === "schedule" || active === "ekyc" || active === "timeline" ? "max-w-4xl" : "max-w-2xl";

  return (
    <Dialog open={Boolean(active)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto ${contentClass}`}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">{description}</DialogDescription>

        {active === "loan" ? (
          <DetailGrid>
            <Metric label={t("detail.loanId")} value={detail.id} />
            <Metric label={t("detail.status")} value={<Badge className={statusClass(detail.status)} variant="outline">{t(`status.${detail.status}`)}</Badge>} />
            <Metric label={t("detail.product")} value={detail.product.name ?? `#${detail.product.id}`} />
            <Metric label={t("detail.principal")} value={`${formatMoney(detail.acceptedTerms.principal)} ${detail.acceptedTerms.currency ?? "VND"}`} />
            <Metric label={t("detail.term")} value={t("termMonths", { count: detail.acceptedTerms.termMonths })} />
            <Metric label={t("detail.purpose")} value={valueOrDash(detail.acceptedTerms.purpose)} />
            <Metric label={t("detail.interestRate")} value={`${detail.acceptedTerms.annualInterestRate}%`} />
            <Metric label={t("detail.interestRatePerPeriod")} value={detail.acceptedTerms.interestRatePerPeriod === null ? "—" : `${detail.acceptedTerms.interestRatePerPeriod}%`} />
            <Metric label={t("detail.repaymentFrequency")} value={enumLabel(detail.acceptedTerms.repaymentFrequencyType, t)} />
            <Metric label={t("detail.numberOfRepayments")} value={valueOrDash(detail.acceptedTerms.expectedNumberOfRepayments)} />
            <Metric label={t("detail.interestMethod")} value={enumLabel(detail.acceptedTerms.interestType, t)} />
            <Metric label={t("detail.amortizationMethod")} value={enumLabel(detail.acceptedTerms.amortizationType, t)} />
            <Metric label={t("detail.createdAt")} value={formatDate(detail.createdAt)} />
            <Metric label={t("detail.submittedAt")} value={formatDate(detail.submittedAt)} />
            <Metric label={t("detail.expectedDate")} value={formatDate(detail.acceptedTerms.expectedDisbursementDate)} />
            <Metric label={t("detail.actualDate")} value={detail.actualDisbursementDate ? formatDate(detail.actualDisbursementDate) : t("detail.actualDateValue")} />
          </DetailGrid>
        ) : null}

        {active === "borrower" ? (
          <DetailGrid>
            <Metric label={t("detail.fullName")} value={detail.borrower.fullName} />
            <Metric label={t("detail.phone")} value={valueOrDash(detail.borrowerProfile.phoneNumber)} />
            <Metric label={t("detail.email")} value={valueOrDash(detail.borrowerProfile.email)} />
            <Metric label={t("detail.dateOfBirth")} value={formatDate(detail.borrowerProfile.dateOfBirth)} />
            <Metric label={t("detail.address")} value={valueOrDash(detail.borrowerProfile.address)} />
            <Metric label={t("detail.employment")} value={[detail.borrowerProfile.employmentStatus, detail.borrowerProfile.employerName].filter(Boolean).join(" · ") || "—"} />
            <Metric label={t("detail.monthlyIncome")} value={detail.borrowerProfile.monthlyIncome === null ? "—" : `${formatMoney(detail.borrowerProfile.monthlyIncome)} VND`} />
            <Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} />
            <Metric label={t("detail.creditLimit")} value={`${formatMoney(detail.creditProfile.maxLoanAmount)} VND`} />
            <Metric label={t("detail.debtGroup")} value={valueOrDash(detail.creditProfile.debtGroup)} />
          </DetailGrid>
        ) : null}

        {active === "ekyc" ? (
          <div className="space-y-5">
            <DetailGrid>
              <Metric label={t("detail.ekycStatus")} value={valueOrDash(detail.ekyc.status)} />
              <Metric label={t("detail.maskedCitizenId")} value={valueOrDash(detail.ekyc.maskedCitizenId)} />
              <Metric label={t("detail.liveness")} value={detail.ekyc.livenessPassed === null ? "—" : detail.ekyc.livenessPassed ? t("detail.passed") : t("detail.notPassed")} />
              <Metric label={t("detail.faceMatch")} value={detail.ekyc.faceMatchScore === null ? "—" : `${detail.ekyc.faceMatchScore}`} />
              <Metric label={t("detail.ekycApprovedAt")} value={formatDate(detail.ekyc.approvedAt)} />
              <Metric label={t("detail.ocrName")} value={valueOrDash(detail.ekyc.fullName)} />
            </DetailGrid>
            {detail.ekyc.images.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {detail.ekyc.images.map((document) => (
                  <button className="group overflow-hidden rounded-lg border border-border bg-muted/20 text-left" key={`${document.side}-${document.url}`} onClick={() => { onClose(); onPreviewDocument(document); }} type="button">
                    <img alt={t("detail.documentPreview", { side: document.side })} className="h-40 w-full object-contain transition-transform group-hover:scale-[1.02]" src={document.url} />
                    <p className="border-t border-border px-3 py-2 text-xs font-medium">{document.side}</p>
                  </button>
                ))}
              </div>
            ) : <EmptyState message={t("detail.noDocuments")} />}
          </div>
        ) : null}

        {active === "ai" ? (
          <div className="space-y-4">
            <DetailGrid>
              <Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} />
              <Metric label={t("detail.creditLimit")} value={`${formatMoney(detail.creditProfile.maxLoanAmount)} VND`} />
              <Metric label={t("detail.riskLevel")} value={enumLabel(detail.aiAssessment.riskLevel, t)} />
              <Metric label={t("detail.riskScore")} value={valueOrDash(detail.aiAssessment.score)} />
              <Metric label={t("detail.probabilityOfDefault")} value={valueOrDash(detail.aiAssessment.probabilityOfDefault)} />
              <Metric label={t("detail.recommendation")} value={enumLabel(detail.aiAssessment.recommendation, t)} />
              <Metric label={t("detail.scoringStatus")} value={enumLabel(detail.aiAssessment.scoringStatus, t)} />
              <Metric label={t("detail.modelVersion")} value={valueOrDash(detail.aiAssessment.modelVersion)} />
              <Metric label={t("detail.scoredAt")} value={formatDate(detail.aiAssessment.scoredAt)} />
              <Metric label={t("detail.debtGroup")} value={valueOrDash(detail.creditProfile.debtGroup)} />
            </DetailGrid>
            <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">{t("detail.aiDisclaimer")}</p>
          </div>
        ) : null}

        {active === "schedule" ? (
          detail.repaymentPreview ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label={t("detail.principal")} value={formatMoney(detail.repaymentPreview.totalPrincipal)} emphasis />
                <Metric label={t("detail.interest")} value={formatMoney(detail.repaymentPreview.totalInterest)} emphasis />
                <Metric label={t("detail.totalFees")} value={formatMoney(detail.repaymentPreview.totalFees)} emphasis />
                <Metric label={t("detail.totalRepayment")} value={formatMoney(detail.repaymentPreview.totalRepayment)} emphasis />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"><span>{t("detail.installmentCount")}: {detail.repaymentPreview.installments.length}</span><span>{t("detail.previewSource")}: {detail.repaymentPreview.source}</span><span>{t("detail.platformFee")}: {formatMoney(detail.repaymentPreview.platformFee)}</span></div>
              <div className="max-h-[52vh] overflow-auto rounded-lg border border-border">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr>{["installment", "dueDate", "principal", "interest", "totalRepayment"].map((column) => <th className="px-3 py-2 font-medium" key={column}>{t(`detail.${column}`)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-border">{detail.repaymentPreview.installments.map((installment) => <tr key={installment.installmentNumber}><td className="px-3 py-2">{installment.installmentNumber}</td><td className="px-3 py-2">{formatDate(installment.dueDate)}</td><td className="px-3 py-2">{formatMoney(installment.principal)}</td><td className="px-3 py-2">{formatMoney(installment.interest)}</td><td className="px-3 py-2">{formatMoney(installment.total)}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
          ) : <EmptyState message={t("detail.noSchedule")} />
        ) : null}

        {active === "blockchain" ? (
          detail.blockchain.status ? (
            <DetailGrid>
            <Metric label={t("detail.blockchainStatus")} value={enumLabel(detail.blockchain.status, t)} />
              <Metric label={t("detail.eventId")} value={valueOrDash(detail.blockchain.eventId)} />
              <Metric label={t("detail.transactionId")} value={valueOrDash(detail.blockchain.transactionId)} />
              <Metric label={t("detail.blockNumber")} value={valueOrDash(detail.blockchain.blockNumber)} />
              <Metric label={t("detail.recordedAt")} value={formatDate(detail.blockchain.recordedAt)} />
            </DetailGrid>
          ) : <EmptyState message={t("detail.noEvidence")} />
        ) : null}

        {active === "timeline" ? (
          detail.timeline.length ? (
            <ol className="space-y-4">{detail.timeline.map((entry) => <li className="flex gap-3" key={`${entry.event}-${entry.occurredAt}`}><div className="mt-0.5 rounded-full bg-primary/10 p-1.5 text-primary"><TimelineIcon event={entry.event} /></div><div><p className="text-sm font-medium">{t(`timeline.${entry.event}`)}</p><p className="text-xs text-muted-foreground">{formatDate(entry.occurredAt)}</p></div></li>)}</ol>
          ) : <EmptyState message={t("detail.noTimeline")} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function LoanReviewDetail() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const canReview = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const [detail, setDetail] = useState<LoanReviewDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [activeModal, setActiveModal] = useState<ModalKind | null>(null);
  const [previewDocument, setPreviewDocument] = useState<{ side: string; url: string } | null>(null);

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true);
    setError("");
    try {
      setDetail(await getLoanReviewDetail(accessToken, id));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, canReview, id, t]);

  useEffect(() => {
    // The request synchronizes this page with the current route application.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const decide = async (decision: "approve" | "reject") => {
    if (!accessToken || pending) return;
    setPending(true);
    try {
      if (decision === "approve") {
        await approveLoanReview(accessToken, id);
        appToast.success({ title: t("actions.successApprove") });
        setApproveOpen(false);
      } else {
        await rejectLoanReview(accessToken, id, reason);
        appToast.success({ title: t("actions.successReject") });
        setRejectOpen(false);
        setReason("");
      }
      await load();
    } catch {
      appToast.error({ title: t("actions.failure") });
    } finally {
      setPending(false);
    }
  };

  if (!canReview) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading) return <PageContainer><LoadingState label={t("loading")} /></PageContainer>;
  if (error || !detail) return <PageContainer><ErrorState message={error || t("error")} onAction={() => void load()} /></PageContainer>;

  const canDecide = detail.reviewReady && !pending;
  const decisionComplete = detail.status === "APPROVED" || detail.status === "REJECTED";
  const recentTimeline = detail.timeline.slice(-4);
  const openModal = (kind: ModalKind) => setActiveModal(kind);

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-border pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold tracking-tight md:text-2xl">{t("detailTitle")}</h1><Badge className={statusClass(detail.status)} variant="outline">{t(`status.${detail.status}`)}</Badge></div>
          <p className="mt-1 truncate text-sm text-muted-foreground">{detail.borrower.fullName} · {formatDate(detail.submittedAt)}</p>
        </div>
        <Button asChild className="shrink-0" size="sm" variant="outline"><Link href={canonicalRoute}><ArrowLeft className="h-4 w-4" />{t("actions.back")}</Link></Button>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden pt-4 xl:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
        <main className="min-h-0 space-y-4 overflow-y-auto pr-1 scrollbar-thin">
          <Card className="shrink-0">
            <CardHeader className="flex-row items-start justify-between space-y-0 pb-3"><div><CardTitle>{t("detail.application")}</CardTitle><p className="mt-1 text-xs text-muted-foreground">{detail.product.name ?? `#${detail.product.id}`}</p></div><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("loan")} /></CardHeader>
            <CardContent className="space-y-4"><div className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.principal")} value={`${formatMoney(detail.acceptedTerms.principal)} ${detail.acceptedTerms.currency ?? "VND"}`} /><Metric emphasis label={t("detail.term")} value={t("termMonths", { count: detail.acceptedTerms.termMonths })} /><Metric emphasis label={t("detail.interestRate")} value={`${detail.acceptedTerms.annualInterestRate}%`} /></div><div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground"><span>{t("detail.purpose")}: {valueOrDash(detail.acceptedTerms.purpose)}</span><span>{t("detail.loanId")}: {detail.id}</span></div><div className="rounded-lg bg-primary/5 px-4 py-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("detail.totalRepayment")}</p><p className="mt-1 text-2xl font-semibold tracking-tight">{detail.repaymentPreview?.totalRepayment === null || !detail.repaymentPreview ? t("detail.notAvailable") : `${formatMoney(detail.repaymentPreview.totalRepayment)} ${detail.acceptedTerms.currency ?? "VND"}`}</p></div></CardContent>
          </Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-start justify-between space-y-0 pb-3"><CardTitle>{t("detail.borrower")}</CardTitle><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("borrower")} /></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-base font-semibold">{detail.borrower.fullName}</p>{detail.borrowerProfile.phoneNumber ? <p className="mt-1 text-sm text-muted-foreground">{detail.borrowerProfile.phoneNumber}</p> : null}</div><Badge className={statusClass(detail.ekyc.status)} variant="outline">{detail.ekyc.status ? enumLabel(detail.ekyc.status, t) : t("detail.notAvailable")}</Badge></div><div className="grid gap-4 sm:grid-cols-3"><Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} /><Metric label={t("detail.creditLimit")} value={detail.creditProfile.riskDataAvailable ? `${formatMoney(detail.creditProfile.maxLoanAmount)} VND` : t("detail.notAvailable")} /><Metric label={t("detail.email")} value={valueOrDash(detail.borrowerProfile.email)} /></div></CardContent></Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-start justify-between space-y-0 pb-3"><CardTitle>{t("detail.creditAi")}</CardTitle><ViewDetailsButton label={t("detail.viewAnalysis")} onClick={() => openModal("ai")} /></CardHeader><CardContent className="grid gap-4 sm:grid-cols-4"><Metric emphasis label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} /><Metric label={t("detail.riskLevel")} value={<Badge className={riskClass(detail.aiAssessment.riskLevel)} variant="outline">{enumLabel(detail.aiAssessment.riskLevel, t)}</Badge>} /><Metric label={t("detail.recommendation")} value={enumLabel(detail.aiAssessment.recommendation, t)} /><Metric label={t("detail.scoringStatus")} value={enumLabel(detail.aiAssessment.scoringStatus, t)} /></CardContent></Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-start justify-between space-y-0 pb-3"><CardTitle>{t("detail.ekyc")}</CardTitle><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("ekyc")} /></CardHeader><CardContent className="grid gap-4 sm:grid-cols-4"><Metric label={t("detail.ekycStatus")} value={enumLabel(detail.ekyc.status, t)} /><Metric label={t("detail.maskedCitizenId")} value={valueOrDash(detail.ekyc.maskedCitizenId)} /><Metric label={t("detail.liveness")} value={detail.ekyc.livenessPassed === null ? t("detail.notAvailable") : detail.ekyc.livenessPassed ? t("detail.passed") : t("detail.notPassed")} /><Metric label={t("detail.faceMatch")} value={detail.ekyc.faceMatchScore === null ? t("detail.notAvailable") : detail.ekyc.faceMatchScore} /></CardContent></Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-start justify-between space-y-0 pb-3"><CardTitle>{t("detail.financialSummary")}</CardTitle><ViewDetailsButton disabled={!detail.repaymentPreview} label={t("detail.viewSchedule")} onClick={() => openModal("schedule")} /></CardHeader><CardContent>{detail.repaymentPreview ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"><Metric label={t("detail.principal")} value={formatMoney(detail.repaymentPreview.totalPrincipal)} /><Metric label={t("detail.interest")} value={formatMoney(detail.repaymentPreview.totalInterest)} /><Metric label={t("detail.totalFees")} value={formatMoney(detail.repaymentPreview.totalFees)} /><Metric label={t("detail.installmentCount")} value={detail.repaymentPreview.installments.length} /><Metric emphasis label={t("detail.totalRepayment")} value={formatMoney(detail.repaymentPreview.totalRepayment)} /></div> : <p className="text-sm text-muted-foreground">{t("detail.noSchedule")}</p>}</CardContent></Card>

          <div className="grid shrink-0 gap-3 sm:grid-cols-2"><Card><CardContent className="flex items-center justify-between gap-3 p-3"><div><p className="text-xs font-semibold">{t("detail.blockchain")}</p><p className="mt-1 text-xs text-muted-foreground">{detail.blockchain.status ? enumLabel(detail.blockchain.status, t) : t("detail.noEvidence")}</p></div><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("blockchain")} /></CardContent></Card><Card><CardContent className="flex items-center justify-between gap-3 p-3"><div><p className="text-xs font-semibold">{t("detail.documents")}</p><p className="mt-1 text-xs text-muted-foreground">{detail.ekyc.images.length ? t("detail.secureDocuments") : t("detail.noDocuments")}</p></div><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("ekyc")} /></CardContent></Card></div>
        </main>

        <aside className="min-h-0 space-y-4 overflow-y-auto pr-1 scrollbar-thin">
          <Card className="shrink-0 border-primary/20 shadow-sm"><CardHeader className="pb-3"><CardTitle>{t("detail.decision")}</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid grid-cols-3 gap-3"><Metric emphasis label={t("detail.creditScore")} value={valueOrDash(detail.creditProfile.score)} /><Metric label={t("detail.riskLevel")} value={<Badge className={riskClass(detail.aiAssessment.riskLevel)} variant="outline">{enumLabel(detail.aiAssessment.riskLevel, t)}</Badge>} /><Metric label={t("detail.ekycStatus")} value={enumLabel(detail.ekyc.status, t)} /></div><div className="border-t border-border pt-3"><p className="text-xs text-muted-foreground">{t("detail.currentStatus")}</p><Badge className={`mt-2 ${statusClass(detail.status)}`} variant="outline">{t(`status.${detail.status}`)}</Badge></div>{decisionComplete ? <div className="rounded-lg bg-muted/50 p-3"><p className="text-sm font-medium">{detail.status === "APPROVED" ? t("detail.approvedSummary") : t("detail.rejectedSummary")}</p><p className="mt-2 text-xs text-muted-foreground">{t("detail.decisionActor")}: {valueOrDash(detail.decision.approvedBy ?? detail.decision.rejectedBy)}</p><p className="text-xs text-muted-foreground">{t("detail.decisionAt")}: {formatDate(detail.decision.approvedAt ?? detail.decision.rejectedAt)}</p>{detail.decision.rejectionReason ? <p className="mt-2 text-sm text-destructive">{detail.decision.rejectionReason}</p> : null}</div> : <div className="space-y-2"><Button className="w-full" disabled={!canDecide} onClick={() => setApproveOpen(true)}><Check className="h-4 w-4" />{t("actions.approve")}</Button><Button className="w-full" disabled={!canDecide} onClick={() => setRejectOpen(true)} variant="destructive"><X className="h-4 w-4" />{t("actions.reject")}</Button>{!detail.reviewReady ? <p className="text-xs text-muted-foreground">{t("detail.notReady")}</p> : null}</div>}</CardContent></Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-center justify-between space-y-0 pb-3"><CardTitle>{t("detail.timeline")}</CardTitle>{detail.timeline.length > recentTimeline.length ? <ViewDetailsButton label={t("detail.viewAll")} onClick={() => openModal("timeline")} /> : null}</CardHeader><CardContent>{recentTimeline.length ? <ol className="space-y-3">{recentTimeline.map((entry) => <li className="flex gap-2.5" key={`${entry.event}-${entry.occurredAt}`}><div className="mt-0.5 rounded-full bg-primary/10 p-1.5 text-primary"><TimelineIcon event={entry.event} /></div><div className="min-w-0"><p className="truncate text-sm font-medium">{t(`timeline.${entry.event}`)}</p><p className="text-xs text-muted-foreground">{formatDate(entry.occurredAt)}</p></div></li>)}</ol> : <EmptyState message={t("detail.noTimeline")} />}</CardContent></Card>

          <Card className="shrink-0"><CardContent className="grid gap-2 p-3"><Button className="justify-start" onClick={() => openModal("loan")} variant="outline">{t("detail.loanDetails")}</Button><Button className="justify-start" onClick={() => openModal("borrower")} variant="outline">{t("detail.borrowerDetails")}</Button><Button className="justify-start" onClick={() => openModal("ekyc")} variant="outline">{t("detail.ekycDetails")}</Button><Button className="justify-start" onClick={() => openModal("schedule")} variant="outline" disabled={!detail.repaymentPreview}>{t("detail.scheduleDetails")}</Button><Button className="justify-start" onClick={() => openModal("blockchain")} variant="outline">{t("detail.blockchainDetails")}</Button><Button className="justify-start" onClick={() => openModal("timeline")} variant="outline">{t("detail.timelineDetails")}</Button></CardContent></Card>
        </aside>
      </div>

      <ReviewDetailDialog active={activeModal} detail={detail} onClose={() => setActiveModal(null)} onPreviewDocument={setPreviewDocument} t={t} />
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}><DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogTitle>{t("actions.approve")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.approveDescription")}</DialogDescription><div className="mt-4 grid gap-3 rounded-md bg-muted/50 p-3"><Metric label={t("detail.borrower")} value={detail.borrower.fullName} /><Metric label={t("detail.principal")} value={`${formatMoney(detail.amount)} ${detail.currency ?? "VND"}`} /><Metric label={t("detail.term")} value={t("termMonths", { count: detail.termMonths })} /><Metric label={t("detail.riskLevel")} value={enumLabel(detail.aiAssessment.riskLevel, t)} /></div><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending} onClick={() => void decide("approve")}>{t("actions.approve")}</Button></div></DialogContent></Dialog>
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}><DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogTitle>{t("actions.reject")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.rejectDescription")}</DialogDescription><Textarea className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("actions.reasonPlaceholder")} minLength={5} maxLength={1000} /><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending || reason.trim().length < 5} onClick={() => void decide("reject")} variant="destructive">{t("actions.confirmReject")}</Button></div></DialogContent></Dialog>
      <Dialog open={Boolean(previewDocument)} onOpenChange={(open) => { if (!open) setPreviewDocument(null); }}><DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto"><DialogTitle>{previewDocument?.side ?? t("detail.ekyc")}</DialogTitle>{previewDocument ? <img alt={t("detail.documentPreview", { side: previewDocument.side })} className="mt-4 max-h-[calc(100dvh-8rem)] w-full rounded-md object-contain" src={previewDocument.url} /> : null}</DialogContent></Dialog>
    </PageContainer>
  );
}
