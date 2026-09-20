/* eslint-disable @next/next/no-img-element -- eKYC previews use short-lived, authorized storage URLs. */
"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  BrainCircuit,
  AlertTriangle,
  CalendarDays,
  Check,
  CircleCheck,
  Clock3,
  Eye,
  Rocket,
  ShieldCheck,
  RefreshCw,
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
import { DetailCardsSkeleton } from "@/components/feedback/skeleton-presets";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import {
  approveLoanDisbursement,
  approveLoanReview,
  getLoanReviewDetail,
  openLoanFunding,
  orchestrateFundedLoan,
  rejectLoanReview,
  requestLoanRiskAssessment,
  retryLoanDisbursement,
} from "../services/loan-review-api";
import type { LoanReviewDetail as LoanReviewDetailData } from "../types";

const money = new Intl.NumberFormat("vi-VN");
type ModalKind = "loan" | "borrower" | "ekyc" | "ai" | "schedule" | "blockchain" | "timeline";
type DisbursementAction = "approve" | "retry" | "orchestrate";
type Translate = ReturnType<typeof useTranslations>;

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(value))
    : "—";
}

function formatMoney(value: number | null | undefined, currency = "đ") {
  if (value === null || value === undefined) return "—";
  return `${money.format(value)} ${currency}`;
}

function formatFileSize(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatProbability(value: number | null) {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}

function statusClass(status: string | null) {
  if (status === "FUNDING") return "border-info/30 bg-info/10 text-info";
  if (status === "FUNDED" || status === "ACTIVE" || status === "APPROVED") return "border-success/30 bg-success/10 text-success";
  if (status === "OVERDUE" || status === "REJECTED" || status === "CANCELLED") return "border-destructive/30 bg-destructive/10 text-destructive";
  if (status === "PENDING_SIGNATURE" || status === "CREDIT_ASSESSMENT" || status === "PENDING" || status === "SUBMITTED" || status === "UNDER_REVIEW" || status === "IN_PROGRESS") return "border-warning/30 bg-warning/10 text-warning";
  return "border-border bg-muted text-muted-foreground";
}

function riskClass(risk: string | null) {
  if (risk === "LOW") return "border-success/30 bg-success/10 text-success";
  if (risk === "MEDIUM") return "border-warning/30 bg-warning/10 text-warning";
  if (risk === "HIGH" || risk === "CRITICAL") return "border-destructive/30 bg-destructive/10 text-destructive";
  return "border-border bg-muted text-muted-foreground";
}

const enumTranslationKeys: Record<string, string> = {
  "periodFrequencyType.months": "values.monthly",
  "interestType.declining.balance": "values.decliningBalance",
  "amortizationType.equal.installments": "values.equalInstallments",
  APPROVE: "values.approve",
  APPROVED: "values.approved",
  AUTO: "values.auto",
  ASSISTED: "values.assisted",
  MANUAL: "values.manual",
  REVIEW: "values.review",
  REJECT: "values.reject",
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
  CONFIRMED: "values.confirmed",
  FAILED: "values.failed",
  SKIPPED: "values.skipped",
  NOT_RECORDED: "values.notRecorded",
  RUNNING: "values.inProgress",
  RETRY_REQUIRED: "values.retryRequired",
  AUTO_APPROVED: "values.autoApproved",
  MANUALLY_APPROVED: "values.manuallyApproved",
  PROCESSING: "values.processing",
  COMPLETED: "values.completed",
  RECONCILIATION_REQUIRED: "values.reconciliationRequired",
  PENDING_SIGNATURE: "values.pendingSignature",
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

function documentSideLabel(side: string | null | undefined) {
  if (!side) return "—";
  const normalized = side.toUpperCase().trim();
  if (normalized === "FRONT" || normalized === "FRONT_ID" || normalized === "IDCARD_FRONT") {
    return "Mặt trước";
  }
  if (normalized === "BACK" || normalized === "BACK_ID" || normalized === "IDCARD_BACK") {
    return "Mặt sau";
  }
  if (normalized === "SELFIE" || normalized === "FACE" || normalized === "PORTRAIT" || normalized === "LIVENESS") {
    return "Khuôn mặt";
  }
  return side;
}

function formatProductName(name: string | null | undefined, fallbackId?: number | string, t?: Translate): string {
  if (!name) return fallbackId ? `#${fallbackId}` : "—";
  if (t) {
    try {
      const key = `products.${name}`;
      const translated = t(key);
      if (translated && translated !== key) return translated;
    } catch {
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

function aiStateMessage(detail: LoanReviewDetailData, t: Translate) {
  const { scoringFailureCode, scoringStatus } = detail.aiAssessment;
  if (scoringStatus === "RUNNING") return t("detail.aiRunning");
  if ((scoringStatus === "RETRY_REQUIRED" || scoringStatus === "FAILED") && scoringFailureCode === "LOAN_AI_INPUT_INCOMPLETE") {
    return t("detail.aiInputIncomplete");
  }
  if (scoringStatus === "RETRY_REQUIRED" || scoringStatus === "FAILED") return t("detail.aiUnavailable");
  return t("detail.aiNotStarted");
}

function aiActionLabel(detail: LoanReviewDetailData, t: Translate) {
  return detail.aiAssessment.scoringStatus === "RETRY_REQUIRED" || detail.aiAssessment.scoringStatus === "FAILED"
    ? t("actions.retryRiskAnalysis")
    : t("actions.analyzeRisk");
}

function aiInputFieldLabel(
  item: LoanReviewDetailData["aiAssessment"]["missingInputs"][number],
  t: Translate,
) {
  try {
    const key = `detail.aiInputs.${item.field}`;
    const translated = t(key);
    if (translated !== key) return translated;
  } catch {
    // Older translations may not contain a newly introduced model feature.
  }
  return item.label;
}

function aiInputSourceLabel(source: string, t: Translate) {
  try {
    const key = `detail.aiInputSources.${source}`;
    const translated = t(key);
    if (translated !== key) return translated;
  } catch {
    // Keep the safe source identifier as a final compatibility fallback.
  }
  return source;
}

function formatAiRecommendation(aiAssessment: LoanReviewDetailData["aiAssessment"], t: Translate) {
  const { recommendation, riskLevel } = aiAssessment;
  if (riskLevel && ["LOW", "MEDIUM", "HIGH"].includes(riskLevel)) {
    try {
      const key = `detail.aiRecommendations.${riskLevel}`;
      const translated = t(key);
      if (translated !== key) return translated;
    } catch {
    }
  }
  return recommendation ?? t("detail.notAvailable");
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

function ViewDetailsButton({
  label,
  onClick,
  disabled = false,
  icon,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Button
      className="h-7 shrink-0 gap-1.5 px-2.5 text-xs font-medium border border-border bg-card shadow-xs hover:border-primary/35 hover:bg-primary-soft/45 transition-all duration-150"
      disabled={disabled}
      onClick={onClick}
      size="sm"
      variant="outline"
    >
      {icon ?? <Eye className="h-3.5 w-3.5 text-muted-foreground" />}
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
  onRequestAiAssessment,
  onOpenBorrowerProfile,
  aiPending,
  t,
}: {
  active: ModalKind | null;
  detail: LoanReviewDetailData;
  onClose: () => void;
  onPreviewDocument: (document: { side: string; url: string }) => void;
  onRequestAiAssessment: () => void;
  onOpenBorrowerProfile: () => void;
  aiPending: boolean;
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
  // Older backend responses do not have this optional diagnostic field yet.
  // Keep the modal backward-compatible while the backend rolls out.
  const missingInputs = detail.aiAssessment.missingInputs ?? [];

  return (
    <Dialog open={Boolean(active)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={`max-h-[calc(100dvh-2rem)] overflow-y-auto ${contentClass}`}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">{description}</DialogDescription>

        {active === "loan" ? (
          <DetailGrid>
            <Metric label={t("detail.loanId")} value={detail.id} />
            <Metric label={t("detail.status")} value={<Badge className={statusClass(detail.status)} variant="outline">{t(`status.${detail.status}`)}</Badge>} />
            <Metric label={t("detail.product")} value={formatProductName(detail.product.name, detail.product.id, t)} />
            <Metric label={t("detail.principal")} value={formatMoney(detail.acceptedTerms.principal, detail.acceptedTerms.currency ?? "đ")} />
            <Metric label={t("detail.term")} value={t("termMonths", { count: detail.acceptedTerms.termMonths })} />
            <Metric label={t("detail.purpose")} value={valueOrDash(detail.acceptedTerms.purpose)} />
            <Metric label={t("detail.interestRate")} value={`${detail.acceptedTerms.annualInterestRate}%`} />
            <Metric label={t("detail.interestRatePerPeriod")} value={detail.acceptedTerms.interestRatePerPeriod === null ? "—" : `${detail.acceptedTerms.interestRatePerPeriod}%`} />
            <Metric label={t("detail.repaymentFrequency")} value={enumLabel(detail.acceptedTerms.repaymentFrequencyType, t)} />
            <Metric label="Repayment type" value={detail.acceptedTerms.repaymentType} />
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
            <Metric label={t("detail.monthlyIncome")} value={detail.borrowerProfile.monthlyIncome === null ? "—" : formatMoney(detail.borrowerProfile.monthlyIncome, "đ")} />
            <Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${enumLabel(detail.creditProfile.rating, t)}`} />
            <Metric label={t("detail.creditLimit")} value={formatMoney(detail.creditProfile.maxLoanAmount, "đ")} />
            <Metric label={t("detail.debtGroup")} value={valueOrDash(detail.creditProfile.debtGroup)} />
          </DetailGrid>
        ) : null}

        {active === "ekyc" ? (
          <div className="space-y-4">
            <DetailGrid>
              <Metric label={t("detail.ekycStatus")} value={enumLabel(detail.ekyc.status, t)} />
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
                    <img alt={t("detail.documentPreview", { side: documentSideLabel(document.side) })} className="h-40 w-full object-contain transition-transform group-hover:scale-[1.02]" src={document.url} />
                    <p className="border-t border-border px-3 py-2 text-xs font-medium">{documentSideLabel(document.side)}</p>
                  </button>
                ))}
              </div>
            ) : <EmptyState message={t("detail.noDocuments")} />}
          </div>
        ) : null}

        {active === "ai" ? (
          detail.aiAssessment.scoringStatus === "COMPLETED" ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/30 p-4 text-center">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("detail.aiRiskLevel")}</p>
                <Badge className={`mt-3 px-3 py-1 text-sm ${riskClass(detail.aiAssessment.riskLevel)}`} variant="outline">
                  {enumLabel(detail.aiAssessment.riskLevel, t)}
                </Badge>
                <p className="mt-4 text-xs text-muted-foreground">{t("detail.probabilityOfDefault")}</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight">{formatProbability(detail.aiAssessment.probabilityOfDefault)}</p>
              </div>
              <div className="rounded-lg border border-border p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("detail.recommendation")}</p>
                <p className="mt-2 text-sm leading-6">{formatAiRecommendation(detail.aiAssessment, t)}</p>
              </div>
              <DetailGrid>
                <Metric label={t("detail.modelVersion")} value={valueOrDash(detail.aiAssessment.modelVersion)} />
                <Metric label={t("detail.scoredAt")} value={formatDate(detail.aiAssessment.scoredAt)} />
                <Metric label={t("detail.modelDefaultFlag")} value={detail.aiAssessment.predictedStatus === null ? t("detail.notAvailable") : detail.aiAssessment.predictedStatus === 1 ? t("detail.defaultRiskFlagged") : t("detail.defaultRiskNotFlagged")} />
              </DetailGrid>
              <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">{t("detail.aiDisclaimer")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center">
                <BrainCircuit className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-3 text-sm font-medium">{aiStateMessage(detail, t)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t("detail.aiSupportCopy")}</p>
              </div>
              {detail.aiAssessment.scoringFailureCode === "LOAN_AI_INPUT_INCOMPLETE" ? (
                <div className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-4">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <div>
                      <p className="text-sm font-semibold">{t("detail.aiMissingInputsTitle")}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{t("detail.aiMissingInputsDescription")}</p>
                    </div>
                  </div>
                  {missingInputs.length ? (
                    <ul className="space-y-2 text-sm">
                      {missingInputs.map((item) => (
                        <li className="flex items-start justify-between gap-3 rounded-md border border-border/70 bg-card px-3 py-2" key={`${item.field}-${item.issue}`}>
                          <span className="flex min-w-0 items-start gap-2">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-warning" />
                            <span className="min-w-0">
                              <span className="block font-medium">{aiInputFieldLabel(item, t)}</span>
                              <span className="block text-xs text-muted-foreground">{aiInputSourceLabel(item.source, t)}</span>
                            </span>
                          </span>
                          <Badge className="shrink-0" variant="outline">{item.issue === "invalid" ? t("detail.aiInputInvalid") : t("detail.aiInputMissing")}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="rounded-md border border-border/70 bg-card p-3 text-xs text-muted-foreground">{t("detail.aiMissingInputsUnavailable")}</p>}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button className="flex-1" onClick={onOpenBorrowerProfile} variant="outline">{t("actions.viewBorrowerProfile")}</Button>
                    <Button className="flex-1" disabled={aiPending || detail.aiAssessment.scoringStatus === "RUNNING"} onClick={onRequestAiAssessment}><RefreshCw className="h-4 w-4" />{t("actions.retryRiskAnalysis")}</Button>
                  </div>
                </div>
              ) : detail.aiAssessment.scoringStatus !== "RUNNING" ? <Button className="w-full" disabled={aiPending} onClick={onRequestAiAssessment}><RefreshCw className="h-4 w-4" />{aiActionLabel(detail, t)}</Button> : null}
              <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">{t("detail.aiDisclaimer")}</p>
            </div>
          )
        ) : null}

        {active === "schedule" ? (
          <div className="space-y-5">
            {detail.repaymentSummary ? (
              <div className="space-y-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">Actual repayment servicing</p>
                    <p className="mt-1 text-xs text-muted-foreground">Source: {detail.repaymentSummary.source} · {detail.repaymentSummary.repaymentType}</p>
                  </div>
                  <Badge className={statusClass(detail.repaymentSummary.source)} variant="outline">{detail.repaymentSummary.source}</Badge>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Metric label="Total paid" value={formatMoney(detail.repaymentSummary.totalPaid, detail.acceptedTerms.currency ?? "đ")} emphasis />
                  <Metric label="Principal paid" value={formatMoney(detail.repaymentSummary.principalPaid, detail.acceptedTerms.currency ?? "đ")} />
                  <Metric label="Interest paid" value={formatMoney(detail.repaymentSummary.interestPaid, detail.acceptedTerms.currency ?? "đ")} />
                  <Metric label="Remaining" value={formatMoney(detail.repaymentSummary.remainingTotal, detail.acceptedTerms.currency ?? "đ")} emphasis />
                </div>
                <div className="rounded-lg border border-border/70 bg-card p-3 text-sm">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <span><strong>Next installment:</strong> {detail.repaymentSummary.nextInstallment?.installmentNumber ?? "—"}</span>
                    <span><strong>Due date:</strong> {formatDate(detail.repaymentSummary.nextInstallment?.dueDate ?? null)}</span>
                    <span><strong>Next principal:</strong> {formatMoney(detail.repaymentSummary.nextInstallment?.principalDue, detail.acceptedTerms.currency ?? "đ")}</span>
                    <span><strong>Next interest:</strong> {formatMoney(detail.repaymentSummary.nextInstallment?.interestDue, detail.acceptedTerms.currency ?? "đ")}</span>
                  </div>
                </div>
                {detail.repaymentSummary.installments.length ? (
                  <div className="max-h-[36vh] overflow-auto rounded-lg border border-border bg-card">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr>{["Installment", "Due date", "Principal", "Interest", "Paid", "Remaining", "Status"].map((column) => <th className="px-3 py-2 font-medium" key={column}>{column}</th>)}</tr></thead>
                      <tbody className="divide-y divide-border">{detail.repaymentSummary.installments.map((installment) => <tr key={installment.installmentNumber}><td className="px-3 py-2">{installment.installmentNumber}</td><td className="px-3 py-2">{formatDate(installment.dueDate)}</td><td className="px-3 py-2">{formatMoney(installment.principalDue, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2">{formatMoney(installment.interestDue, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2">{formatMoney(installment.totalPaid, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2">{formatMoney(installment.remainingTotal, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2"><Badge className={statusClass(installment.status)} variant="outline">{installment.status}</Badge></td></tr>)}</tbody>
                    </table>
                  </div>
                ) : null}
                {detail.repaymentSummary.history.length ? (
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Borrower repayment history</p>
                    <div className="mt-2 space-y-2">{detail.repaymentSummary.history.map((payment) => <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={payment.id}><span>Kỳ {payment.installmentNumber ?? "—"} · {formatDate(payment.completedAt)}</span><span>{formatMoney(payment.amount, detail.acceptedTerms.currency ?? "đ")} · {payment.status}</span></div>)}</div>
                  </div>
                ) : null}
                {detail.repaymentSummary.distributions.length ? (
                  <div className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Investor distributions</p>
                    <div className="mt-2 space-y-2">{detail.repaymentSummary.distributions.map((distribution) => <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={distribution.id}><span>{distribution.investmentId ?? "Investment"} · {distribution.status}</span><span>Gốc {formatMoney(distribution.principalAmount, detail.acceptedTerms.currency ?? "đ")} · Lãi {formatMoney(distribution.interestAmount, detail.acceptedTerms.currency ?? "đ")}</span></div>)}</div>
                  </div>
                ) : null}
              </div>
            ) : null}
            {detail.repaymentPreview ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label={t("detail.principal")} value={formatMoney(detail.repaymentPreview.totalPrincipal, detail.acceptedTerms.currency ?? "đ")} emphasis />
                <Metric label={t("detail.interest")} value={formatMoney(detail.repaymentPreview.totalInterest, detail.acceptedTerms.currency ?? "đ")} emphasis />
                <Metric label={t("detail.totalFees")} value={formatMoney(detail.repaymentPreview.totalFees, detail.acceptedTerms.currency ?? "đ")} emphasis />
                <Metric label={t("detail.totalRepayment")} value={formatMoney(detail.repaymentPreview.totalRepayment, detail.acceptedTerms.currency ?? "đ")} emphasis />
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"><span>{t("detail.installmentCount")}: {detail.repaymentPreview.installments.length}</span><span>{t("detail.previewSource")}: {detail.repaymentPreview.source}</span><span>{t("detail.platformFee")}: {formatMoney(detail.repaymentPreview.platformFee, detail.acceptedTerms.currency ?? "đ")}</span></div>
              <div className="max-h-[52vh] overflow-auto rounded-lg border border-border">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="sticky top-0 border-b border-border bg-card text-xs text-muted-foreground"><tr>{["installment", "dueDate", "principal", "interest", "totalRepayment"].map((column) => <th className="px-3 py-2 font-medium" key={column}>{t(`detail.${column}`)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-border">{detail.repaymentPreview.installments.map((installment) => <tr key={installment.installmentNumber}><td className="px-3 py-2">{installment.installmentNumber}</td><td className="px-3 py-2">{formatDate(installment.dueDate)}</td><td className="px-3 py-2">{formatMoney(installment.principal, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2">{formatMoney(installment.interest, detail.acceptedTerms.currency ?? "đ")}</td><td className="px-3 py-2">{formatMoney(installment.total, detail.acceptedTerms.currency ?? "đ")}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
            ) : !detail.repaymentSummary ? <EmptyState message={t("detail.noSchedule")} /> : null}
          </div>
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
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const canReview = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const [detail, setDetail] = useState<LoanReviewDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [aiPending, setAiPending] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [fundingPending, setFundingPending] = useState(false);
  const [disbursementAction, setDisbursementAction] = useState<DisbursementAction | null>(null);
  const [disbursementReason, setDisbursementReason] = useState("");
  const [disbursementPending, setDisbursementPending] = useState(false);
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const refreshAiAssessment = useCallback(async () => {
    if (!accessToken || !canReview) return;
    try {
      setDetail(await getLoanReviewDetail(accessToken, id));
    } catch {
      // A background refresh must not replace the current review workspace.
    }
  }, [accessToken, canReview, id]);

  const openDisbursementAction = (action: DisbursementAction) => {
    setDisbursementReason("");
    setDisbursementAction(action);
  };

  useEffect(() => {
    if (detail?.aiAssessment.scoringStatus !== "RUNNING") return;
    const timer = window.setTimeout(() => void refreshAiAssessment(), 1_500);
    return () => window.clearTimeout(timer);
  }, [detail?.aiAssessment.scoringStatus, refreshAiAssessment]);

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

  const requestAiAssessment = async () => {
    if (!accessToken || aiPending) return;
    setAiPending(true);
    try {
      setDetail(await requestLoanRiskAssessment(accessToken, id));
    } catch {
      appToast.error({ title: t("actions.aiFailure") });
    } finally {
      setAiPending(false);
    }
  };

  const confirmOpenFunding = async () => {
    if (!accessToken || fundingPending) return;
    setFundingPending(true);
    try {
      await openLoanFunding(accessToken, id);
      appToast.success({ title: t("actions.successOpenFunding") });
      setFundingOpen(false);
      await load();
    } catch {
      appToast.error({ title: t("actions.openFundingFailure") });
    } finally {
      setFundingPending(false);
    }
  };

  const confirmDisbursement = async () => {
    if (!accessToken || !disbursementAction || disbursementPending) return;
    const reason = disbursementReason.trim();
    if (reason.length < 5) return;
    setDisbursementPending(true);
    try {
      if (disbursementAction === "approve") {
        await approveLoanDisbursement(accessToken, id, reason);
      } else if (disbursementAction === "retry") {
        await retryLoanDisbursement(accessToken, id, reason);
      } else {
        await orchestrateFundedLoan(accessToken, id, reason);
      }
      appToast.success({
        title: t(
          disbursementAction === "approve"
            ? "actions.successApproveDisbursement"
            : disbursementAction === "retry"
              ? "actions.successRetryDisbursement"
              : "actions.successFinancialOrchestration",
        ),
      });
      setDisbursementAction(null);
      await load();
    } catch (error) {
      appToast.error({
        title: t(
          disbursementAction === "orchestrate"
            ? "actions.financialOrchestrationFailure"
            : "actions.disbursementFailure",
        ),
        description: financialActionErrorMessage(
          error,
          "Không thể thực hiện thao tác tài chính. Vui lòng kiểm tra trạng thái khoản vay.",
        ),
      });
    } finally {
      setDisbursementPending(false);
      setDisbursementReason("");
    }
  };

  if (!canReview) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading) return <PageContainer><DetailCardsSkeleton /></PageContainer>;
  if (error || !detail) return <PageContainer><ErrorState message={error || t("error")} onAction={() => void load()} /></PageContainer>;

  const awaitingBorrowerSignature =
    detail.status === "PENDING_SIGNATURE" ||
    (detail.status === "SUBMITTED" && detail.applicationSignatureStatus !== "SIGNED");
  const canDecide =
    !awaitingBorrowerSignature &&
    detail.reviewReady &&
    detail.decision.requiresHumanDecision !== false &&
    !pending;
  // Any status past the staff decision keeps the summary view, so a loan that
  // already moved to funding or repayment never shows actionable buttons again.
  const decisionComplete = [
    "APPROVED",
    "REJECTED",
    "FUNDING",
    "FUNDED",
    "ACTIVE",
    "OVERDUE",
    "REPAID",
    "CANCELLED",
    "SETTLED",
    "CLOSED",
  ].includes(detail.status);
  const recentTimeline = detail.timeline.slice(-4);
  const disbursement = detail.disbursement;
  const openModal = (kind: ModalKind) => setActiveModal(kind);
  const openAiAssessment = () => {
    setActiveModal("ai");
    // The backend is idempotent for a real completed model result, but can
    // invalidate and rescore legacy persisted mock results in HTTP mode.
    // Always revalidate when opening a non-running assessment so an old
    // `COMPLETED` record cannot keep showing stale development output.
    if (detail.aiAssessment.scoringStatus !== "RUNNING") {
      void requestAiAssessment();
    }
  };

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden pt-1 xl:grid-cols-[minmax(0,1fr)_minmax(280px,320px)]">
        <main className="min-h-0 space-y-4 overflow-y-auto pr-1 scrollbar-thin">
          <Card className="shrink-0">
            <CardHeader className="space-y-1 pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.application")}</CardTitle><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("loan")} /></div><p className="text-xs text-muted-foreground">{formatProductName(detail.product.name, detail.product.id, t)}</p></CardHeader>
            <CardContent className="space-y-4"><div className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.principal")} value={formatMoney(detail.acceptedTerms.principal, detail.acceptedTerms.currency ?? "đ")} /><Metric emphasis label={t("detail.term")} value={t("termMonths", { count: detail.acceptedTerms.termMonths })} /><Metric emphasis label={t("detail.interestRate")} value={`${detail.acceptedTerms.annualInterestRate}%`} /></div><div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground"><span>{t("detail.purpose")}: {valueOrDash(detail.acceptedTerms.purpose)}</span><span>{t("detail.loanId")}: {detail.id}</span></div><div className="rounded-lg bg-primary/5 px-4 py-3"><p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t("detail.totalRepayment")}</p><p className="mt-1 text-2xl font-semibold tracking-tight">{detail.repaymentPreview?.totalRepayment === null || !detail.repaymentPreview ? t("detail.notAvailable") : formatMoney(detail.repaymentPreview.totalRepayment, detail.acceptedTerms.currency ?? "đ")}</p></div></CardContent>
          </Card>

          <Card className="shrink-0"><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.borrower")}</CardTitle><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("borrower")} /></div></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-base font-semibold">{detail.borrower.fullName}</p>{detail.borrowerProfile.phoneNumber ? <p className="mt-1 text-sm text-muted-foreground">{detail.borrowerProfile.phoneNumber}</p> : null}</div><Badge className={statusClass(detail.ekyc.status)} variant="outline">{detail.ekyc.status ? enumLabel(detail.ekyc.status, t) : t("detail.notAvailable")}</Badge></div><div className="grid gap-4 sm:grid-cols-3"><Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${enumLabel(detail.creditProfile.rating, t)}`} /><Metric label={t("detail.creditLimit")} value={detail.creditProfile.riskDataAvailable ? formatMoney(detail.creditProfile.maxLoanAmount, "đ") : t("detail.notAvailable")} /><Metric label={t("detail.email")} value={valueOrDash(detail.borrowerProfile.email)} /></div></CardContent></Card>

          <Card className="shrink-0 border-primary/20"><CardHeader className="space-y-1 pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.aiRisk")}</CardTitle><Button className="h-7 shrink-0 gap-1.5 px-2.5 text-xs font-medium" disabled={aiPending} onClick={openAiAssessment} size="sm" variant="outline"><BrainCircuit className="h-3.5 w-3.5 text-primary" />{detail.aiAssessment.scoringStatus === "COMPLETED" ? t("detail.viewAnalysis") : aiActionLabel(detail, t)}</Button></div><p className="text-xs text-muted-foreground">{t("detail.aiSupportCopy")}</p></CardHeader><CardContent>{detail.aiAssessment.scoringStatus === "COMPLETED" ? <div className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.probabilityOfDefault")} value={formatProbability(detail.aiAssessment.probabilityOfDefault)} /><Metric label={t("detail.aiRiskLevel")} value={<Badge className={riskClass(detail.aiAssessment.riskLevel)} variant="outline">{enumLabel(detail.aiAssessment.riskLevel, t)}</Badge>} /><Metric label={t("detail.scoredAt")} value={formatDate(detail.aiAssessment.scoredAt)} /></div> : <div className="flex items-center gap-3 rounded-lg bg-muted/30 p-3"><BrainCircuit className="h-5 w-5 text-primary" /><div><p className="text-sm font-medium">{aiStateMessage(detail, t)}</p><p className="mt-0.5 text-xs text-muted-foreground">{t("detail.aiDisclaimer")}</p></div></div>}</CardContent></Card>

          <Card className="shrink-0"><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.ekyc")}</CardTitle><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("ekyc")} /></div></CardHeader><CardContent className="grid gap-4 sm:grid-cols-4"><Metric label={t("detail.ekycStatus")} value={enumLabel(detail.ekyc.status, t)} /><Metric label={t("detail.maskedCitizenId")} value={valueOrDash(detail.ekyc.maskedCitizenId)} /><Metric label={t("detail.liveness")} value={detail.ekyc.livenessPassed === null ? t("detail.notAvailable") : detail.ekyc.livenessPassed ? t("detail.passed") : t("detail.notPassed")} /><Metric label={t("detail.faceMatch")} value={detail.ekyc.faceMatchScore === null ? t("detail.notAvailable") : detail.ekyc.faceMatchScore} /></CardContent></Card>

          <Card className="shrink-0"><CardHeader className="pb-3"><CardTitle>{t("detail.supportingDocuments")}</CardTitle></CardHeader><CardContent>{detail.supportingDocuments.length ? <div className="space-y-2">{detail.supportingDocuments.map((document) => <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-3" key={document.id}><div className="min-w-0"><p className="truncate text-sm font-medium">{document.originalFileName}</p><p className="mt-1 text-xs text-muted-foreground">{document.mimeType} · {formatFileSize(document.sizeBytes)} · {formatDate(document.uploadedAt)}</p></div>{document.viewUrl ? <Button asChild size="sm" variant="outline"><a href={document.viewUrl} rel="noreferrer" target="_blank"><Eye className="h-3.5 w-3.5" />{t("detail.viewDocument")}</a></Button> : null}</div>)}</div> : <p className="text-sm text-muted-foreground">{t("detail.noSupportingDocuments")}</p>}</CardContent></Card>

          <Card className="shrink-0"><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.financialSummary")}</CardTitle><ViewDetailsButton disabled={!detail.repaymentPreview && !detail.repaymentSummary} icon={<CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />} label={t("detail.viewSchedule")} onClick={() => openModal("schedule")} /></div></CardHeader><CardContent>{detail.repaymentSummary ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"><Metric label="Repayment type" value={detail.repaymentSummary.repaymentType} /><Metric label="Principal paid" value={formatMoney(detail.repaymentSummary.principalPaid, detail.acceptedTerms.currency ?? "đ")} /><Metric label="Interest paid" value={formatMoney(detail.repaymentSummary.interestPaid, detail.acceptedTerms.currency ?? "đ")} /><Metric label="Remaining" value={formatMoney(detail.repaymentSummary.remainingTotal, detail.acceptedTerms.currency ?? "đ")} /><Metric emphasis label="Total repayment" value={formatMoney(detail.repaymentSummary.totalRepayment, detail.acceptedTerms.currency ?? "đ")} /></div> : <p className="text-sm text-muted-foreground">{t("detail.noSchedule")}</p>}</CardContent></Card>

          <div className="grid shrink-0 gap-3 sm:grid-cols-2"><Card><CardContent className="flex items-center justify-between gap-3 p-3"><div><p className="text-xs font-semibold">{t("detail.blockchain")}</p><p className="mt-1 text-xs text-muted-foreground">{detail.blockchain.status ? enumLabel(detail.blockchain.status, t) : t("detail.noEvidence")}</p></div><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("blockchain")} /></CardContent></Card><Card><CardContent className="flex items-center justify-between gap-3 p-3"><div><p className="text-xs font-semibold">{t("detail.documents")}</p><p className="mt-1 text-xs text-muted-foreground">{detail.ekyc.images.length ? t("detail.secureDocuments") : t("detail.noDocuments")}</p></div><ViewDetailsButton label={t("detail.viewDetails")} onClick={() => openModal("ekyc")} /></CardContent></Card></div>
        </main>

        <aside className="min-h-0 space-y-4 overflow-y-auto pr-1 scrollbar-thin">
          <Card className="shrink-0 border-primary/20 shadow-sm"><CardHeader className="pb-3"><CardTitle>{t("detail.decision")}</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid grid-cols-3 gap-3"><Metric emphasis label={t("detail.creditScore")} value={valueOrDash(detail.creditProfile.score)} /><Metric label={t("detail.aiRiskLevel")} value={<Badge className={riskClass(detail.aiAssessment.riskLevel)} variant="outline">{enumLabel(detail.aiAssessment.riskLevel, t)}</Badge>} /><Metric label={t("detail.ekycStatus")} value={enumLabel(detail.ekyc.status, t)} /></div><div className="border-t border-border pt-3"><p className="text-xs text-muted-foreground">{t("detail.currentStatus")}</p><Badge className={`mt-2 ${statusClass(detail.status)}`} variant="outline">{t(`status.${detail.status}`)}</Badge></div><div className="rounded-lg border border-border/70 bg-muted/20 p-3 text-xs"><div className="grid gap-2 sm:grid-cols-2"><span><strong>Decision mode:</strong> {detail.decision.mode ?? "—"}</span><span><strong>Outcome:</strong> {detail.decision.outcome ?? "—"}</span><span><strong>Source:</strong> {detail.decision.source ?? "—"}</span><span><strong>Policy:</strong> {detail.decision.policyVersion ?? "—"}</span></div>{detail.decision.reasons.length ? <p className="mt-2"><strong>Reasons:</strong> {detail.decision.reasons.join(", ")}</p> : null}</div>{decisionComplete ? <><div className="rounded-lg bg-muted/50 p-3"><p className="text-sm font-medium">{detail.status === "REJECTED" ? t("detail.rejectedSummary") : t("detail.approvedSummary")}</p><p className="mt-2 text-xs text-muted-foreground">{t("detail.decisionActor")}: {valueOrDash(detail.status === "REJECTED" ? detail.decision.rejectedByName ?? detail.decision.rejectedBy : detail.decision.approvedByName ?? detail.decision.approvedBy)}</p><p className="text-xs text-muted-foreground">{t("detail.decisionAt")}: {formatDate(detail.decision.approvedAt ?? detail.decision.rejectedAt)}</p>{detail.decision.rejectionReason ? <p className="mt-2 text-sm text-destructive"><span className="font-semibold">{t("detail.rejectionReasonLabel")}: </span>{detail.decision.rejectionReason}</p> : null}</div>{detail.status === "APPROVED" ? <Button className="w-full" disabled={fundingPending} onClick={() => setFundingOpen(true)}><Rocket className="h-4 w-4" />{t("actions.openFunding")}</Button> : detail.status === "FUNDING" ? <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm font-medium text-success"><Rocket className="h-4 w-4 shrink-0" />{t("detail.fundingOpened")}</div> : null}</> : <div className="space-y-2"><Button className="w-full" hidden={awaitingBorrowerSignature} disabled={!canDecide} onClick={() => setApproveOpen(true)}><Check className="h-4 w-4" />{t("actions.approve")}</Button><Button className="w-full" hidden={awaitingBorrowerSignature} disabled={!canDecide} onClick={() => setRejectOpen(true)} variant="destructive"><X className="h-4 w-4" />{t("actions.reject")}</Button>{!detail.reviewReady ? <p className="text-xs text-muted-foreground">{t("detail.notReady")}</p> : null}</div>}</CardContent></Card>

          <Card className="shrink-0 border-primary/20 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle>{t("detail.disbursement")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Metric label={t("detail.disbursementMode")} value={enumLabel(disbursement.decisionMode, t)} />
                <Metric label={t("detail.disbursementApprovalStatus")} value={<Badge className={statusClass(disbursement.approvalStatus)} variant="outline">{enumLabel(disbursement.approvalStatus, t)}</Badge>} />
                <Metric label={t("detail.disbursementStatus")} value={<Badge className={statusClass(disbursement.status)} variant="outline">{enumLabel(disbursement.status, t)}</Badge>} />
                <Metric emphasis label={t("detail.principal")} value={formatMoney(disbursement.amount, detail.acceptedTerms.currency ?? "đ")} />
              </div>
              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.financialOrchestration")}</p>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                  <Metric label={t("detail.orchestrationStatus")} value={valueOrDash(disbursement.orchestrationStatus)} />
                  <Metric label={t("detail.orchestrationStep")} value={valueOrDash(disbursement.orchestrationStep)} />
                  <Metric label={t("detail.orchestrationRetries")} value={disbursement.orchestrationRetryCount} />
                  <Metric label={t("detail.orchestrationAttemptAt")} value={formatDate(disbursement.orchestrationAttemptAt)} />
                </div>
                {disbursement.orchestrationFailureCode ? (
                  <p className="mt-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
                    {disbursement.orchestrationFailureCode}
                  </p>
                ) : null}
              </div>
              {disbursement.thresholdSnapshot !== null ? (
                <p className="text-xs text-muted-foreground">
                  {t("detail.thresholdSnapshot")}: {formatMoney(disbursement.thresholdSnapshot, detail.acceptedTerms.currency ?? "đ")}
                </p>
              ) : null}
              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.disbursementGuards")}</p>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                  {([
                    ["fullyFunded", disbursement.guards.fullyFunded],
                    ["finalAgreementFinalized", disbursement.guards.finalAgreementFinalized],
                    ["borrowerSignatureExists", disbursement.guards.borrowerSignatureExists],
                    ["investorAcceptancesComplete", disbursement.guards.investorAcceptancesComplete],
                    ["settlementBackingValid", disbursement.guards.settlementBackingValid],
                    ["borrowerSavingsAccountExists", disbursement.guards.borrowerSavingsAccountExists],
                  ] as const).map(([key, valid]) => (
                    <span className="flex items-center gap-1.5" key={key}>
                      {valid ? <CircleCheck className="h-3.5 w-3.5 text-success" /> : <AlertTriangle className="h-3.5 w-3.5 text-warning" />}
                      <span>{t(`detail.${key}`)}</span>
                    </span>
                  ))}
                </div>
              </div>
              {disbursement.failureCode ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                  {disbursement.status === "RECONCILIATION_REQUIRED" ? t("detail.reconciliationRequired") : t("detail.disbursementFailed")} ({disbursement.failureCode})
                </p>
              ) : null}
              {disbursement.canApprove ? (
                <Button className="w-full" disabled={disbursementPending} onClick={() => openDisbursementAction("approve")}>
                  <Check className="h-4 w-4" />{t("actions.approveDisbursement")}
                </Button>
              ) : disbursement.canRetry ? (
                <Button className="w-full" disabled={disbursementPending} onClick={() => openDisbursementAction("retry")} variant="outline">
                  <RefreshCw className="h-4 w-4" />{t("actions.retryDisbursement")}
                </Button>
              ) : null}
              {detail.status === "FUNDED" && disbursement.orchestrationStatus !== "COMPLETED" ? (
                <Button className="w-full" disabled={disbursementPending} onClick={() => openDisbursementAction("orchestrate")} variant="outline">
                  <RefreshCw className="h-4 w-4" />
                  {disbursementPending ? t("values.processing") : t("actions.retryFinancialOrchestration")}
                </Button>
              ) : null}
              {disbursement.approvalStatus === "PENDING" && !disbursement.canApprove ? (
                <p className="text-xs text-muted-foreground">{t("detail.manualApprovalRequired")}</p>
              ) : detail.status === "FUNDED" && !disbursement.canApprove && !disbursement.canRetry ? (
                <p className="text-xs text-muted-foreground">{t("detail.disbursementAwaitingGuards")}</p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="shrink-0"><CardHeader className="flex-row items-center justify-between space-y-0 pb-3"><CardTitle>{t("detail.timeline")}</CardTitle>{detail.timeline.length > recentTimeline.length ? <ViewDetailsButton label={t("detail.viewAll")} onClick={() => openModal("timeline")} /> : null}</CardHeader><CardContent>{recentTimeline.length ? <ol className="space-y-3">{recentTimeline.map((entry) => <li className="flex gap-2.5" key={`${entry.event}-${entry.occurredAt}`}><div className="mt-0.5 rounded-full bg-primary/10 p-1.5 text-primary"><TimelineIcon event={entry.event} /></div><div className="min-w-0"><p className="truncate text-sm font-medium">{t(`timeline.${entry.event}`)}</p><p className="text-xs text-muted-foreground">{formatDate(entry.occurredAt)}</p></div></li>)}</ol> : <EmptyState message={t("detail.noTimeline")} />}</CardContent></Card>

          <Card className="shrink-0"><CardContent className="grid gap-2 p-3"><Button className="justify-start" onClick={() => openModal("loan")} variant="outline">{t("detail.loanDetails")}</Button><Button className="justify-start" onClick={() => openModal("borrower")} variant="outline">{t("detail.borrowerDetails")}</Button><Button className="justify-start" onClick={() => openModal("ekyc")} variant="outline">{t("detail.ekycDetails")}</Button><Button className="justify-start" onClick={() => openModal("schedule")} variant="outline" disabled={!detail.repaymentPreview && !detail.repaymentSummary}>{t("detail.scheduleDetails")}</Button><Button className="justify-start" onClick={() => openModal("blockchain")} variant="outline">{t("detail.blockchainDetails")}</Button><Button className="justify-start" onClick={() => openModal("timeline")} variant="outline">{t("detail.timelineDetails")}</Button></CardContent></Card>
        </aside>
      </div>

      <ReviewDetailDialog active={activeModal} aiPending={aiPending} detail={detail} onClose={() => setActiveModal(null)} onOpenBorrowerProfile={() => router.push(`/borrowers/${encodeURIComponent(detail.borrower.id)}`)} onPreviewDocument={setPreviewDocument} onRequestAiAssessment={() => void requestAiAssessment()} t={t} />
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogTitle>{t("actions.approve")}</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-muted-foreground">{t("actions.approveDescription")}</DialogDescription>
          {detail.aiAssessment.scoringStatus !== "COMPLETED" ? (
            <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 dark:text-amber-400">
              {t("detail.aiDecisionWarning")}
            </p>
          ) : null}
          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("detail.borrower")}</p>
                <p className="mt-0.5 text-sm font-semibold text-foreground">{detail.borrower.fullName}</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 rounded-md border border-border/60 bg-muted/30 p-2.5">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("detail.principal")}</p>
                  <p className="mt-0.5 text-xs font-semibold text-foreground">{formatMoney(detail.acceptedTerms.principal, detail.acceptedTerms.currency ?? "đ")}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("detail.term")}</p>
                  <p className="mt-0.5 text-xs font-semibold text-foreground">{t("termMonths", { count: detail.acceptedTerms.termMonths })}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("detail.aiRiskLevel")}</p>
                  <div className="mt-0.5">
                    <Badge className={`px-2 py-0.5 text-[11px] ${riskClass(detail.aiAssessment.riskLevel)}`} variant="outline">
                      {enumLabel(detail.aiAssessment.riskLevel, t)}
                    </Badge>
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("detail.probabilityOfDefault")}</p>
                  <p className="mt-0.5 text-xs font-semibold text-foreground">
                    {detail.aiAssessment.probabilityOfDefault !== null ? formatProbability(detail.aiAssessment.probabilityOfDefault) : t("detail.notAvailable")}
                  </p>
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("approvalModal.approvalSectionTitle")}</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                <div>
                  <p className="text-[11px] text-muted-foreground">{t("approvalModal.actor")}</p>
                  <p className="mt-0.5 font-semibold text-foreground truncate">{user?.fullName ?? user?.name ?? user?.email ?? t("detail.notAvailable")}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">{t("approvalModal.role")}</p>
                  <p className="mt-0.5 font-semibold text-foreground">
                    {user?.roles?.[0] ? t(`approvalModal.roles.${user.roles[0]}`, { defaultValue: user.roles[0] }) : t("detail.notAvailable")}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">{t("approvalModal.currentStatus")}</p>
                  <p className="mt-0.5 font-semibold text-foreground">{t(`status.${detail.status}`)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">{t("approvalModal.actionDecision")}</p>
                  <p className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">{t("approvalModal.approveDecision")}</p>
                </div>
                <div className="col-span-2 border-t border-border/50 pt-2">
                  <p className="text-[11px] text-muted-foreground">{t("approvalModal.recordedTime")}</p>
                  <p className="mt-0.5 text-xs italic text-muted-foreground">{t("approvalModal.recordedOnConfirm")}</p>
                </div>
              </div>
            </div>
            <p className="text-[11px] italic text-muted-foreground pt-0.5">{t("approvalModal.auditWarning")}</p>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose>
            <Button disabled={pending} onClick={() => void decide("approve")}>{t("actions.approve")}</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}><DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto"><DialogTitle>{t("actions.reject")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.rejectDescription")}</DialogDescription>{detail.aiAssessment.scoringStatus !== "COMPLETED" ? <p className="mt-4 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning">{t("detail.aiDecisionWarning")}</p> : null}<Textarea className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("actions.reasonPlaceholder")} minLength={5} maxLength={1000} /><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending || reason.trim().length < 5} onClick={() => void decide("reject")} variant="destructive">{t("actions.confirmReject")}</Button></div></DialogContent></Dialog>
      <Dialog open={fundingOpen} onOpenChange={setFundingOpen}><DialogContent className="sm:max-w-md"><DialogTitle>{t("actions.openFunding")}</DialogTitle><DialogDescription className="mt-1 text-sm text-muted-foreground">{t("actions.openFundingDescription")}</DialogDescription><div className="mt-4 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={fundingPending} onClick={() => void confirmOpenFunding()}><Rocket className="h-4 w-4" />{t("actions.confirmOpenFunding")}</Button></div></DialogContent></Dialog>
      <Dialog open={Boolean(disbursementAction)} onOpenChange={(open) => { if (!open) { setDisbursementAction(null); setDisbursementReason(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>
            {t(
              disbursementAction === "approve"
                ? "actions.confirmApproveDisbursement"
                : disbursementAction === "retry"
                  ? "actions.confirmRetryDisbursement"
                  : "actions.confirmRetryFinancialOrchestration",
            )}
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t(
              disbursementAction === "approve"
                ? "actions.disbursementApprovalDescription"
                : disbursementAction === "retry"
                  ? "actions.disbursementRetryDescription"
                  : "actions.financialOrchestrationDescription",
            )}
          </DialogDescription>
          <div className="mt-4 space-y-2">
            <label className="text-sm font-medium" htmlFor="loan-detail-disbursement-reason">
              {t("actions.financialActionReasonLabel")}
            </label>
            <Textarea
              id="loan-detail-disbursement-reason"
              value={disbursementReason}
              onChange={(event) => setDisbursementReason(event.target.value)}
              placeholder={t("actions.financialActionReasonPlaceholder")}
              minLength={5}
              maxLength={500}
              autoFocus
            />
            {disbursementReason.length > 0 && disbursementReason.trim().length < 5 ? (
              <p className="text-xs text-destructive">{t("actions.financialActionReasonMinLength")}</p>
            ) : null}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose>
            <Button disabled={disbursementPending || disbursementReason.trim().length < 5} onClick={() => void confirmDisbursement()}>
              {disbursementPending
                ? t("values.processing")
                : t(
                    disbursementAction === "approve"
                      ? "actions.approveDisbursement"
                      : disbursementAction === "retry"
                        ? "actions.retryDisbursement"
                        : "actions.retryFinancialOrchestration",
                  )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(previewDocument)} onOpenChange={(open) => { if (!open) setPreviewDocument(null); }}><DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto"><DialogTitle>{previewDocument ? documentSideLabel(previewDocument.side) : t("detail.ekyc")}</DialogTitle>{previewDocument ? <img alt={t("detail.documentPreview", { side: documentSideLabel(previewDocument.side) })} className="mt-4 max-h-[calc(100dvh-8rem)] w-full rounded-md object-contain" src={previewDocument.url} /> : null}</DialogContent></Dialog>
    </PageContainer>
  );
}
