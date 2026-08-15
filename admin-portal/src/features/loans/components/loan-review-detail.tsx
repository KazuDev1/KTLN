/* eslint-disable @next/next/no-img-element -- eKYC previews use short-lived, authorized storage URLs. */
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Clock3,
  FileText,
  ShieldCheck,
  X,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LoadingState } from "@/components/feedback/loading-state";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { approveLoanReview, getLoanReviewDetail, rejectLoanReview } from "../services/loan-review-api";
import type { LoanReviewDetail as LoanReviewDetailData } from "../types";

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString() : "—";
}

function statusClass(status: string) {
  if (status === "APPROVED") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "REJECTED") return "border-rose-200 bg-rose-50 text-rose-700";
  if (status === "CREDIT_ASSESSMENT") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-slate-200 bg-slate-50 text-slate-700";
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-sm font-medium">{value}</p></div>;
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
  const documents = detail.ekyc.images;

  return (
    <PageContainer>
      <PageHeader
        title={t("detailTitle")}
        description={`${detail.borrower.fullName} · ${formatDate(detail.submittedAt)}`}
        actions={<Button asChild variant="outline"><Link href={canonicalRoute}><ArrowLeft className="h-4 w-4" />{t("actions.back")}</Link></Button>}
      />

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>{t("detail.application")}</CardTitle><Badge className={statusClass(detail.status)} variant="outline">{t(`status.${detail.status}`)}</Badge></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label={t("detail.product")} value={detail.product.name ?? `#${detail.product.id}`} />
              <Metric label={t("detail.principal")} value={`${money.format(detail.acceptedTerms.principal)} ${detail.acceptedTerms.currency ?? "VND"}`} />
              <Metric label={t("detail.term")} value={t("termMonths", { count: detail.acceptedTerms.termMonths })} />
              <Metric label={t("detail.purpose")} value={valueOrDash(detail.acceptedTerms.purpose)} />
              <Metric label={t("detail.interestRate")} value={`${detail.acceptedTerms.annualInterestRate}%`} />
              <Metric label={t("detail.interestRatePerPeriod")} value={detail.acceptedTerms.interestRatePerPeriod === null ? "—" : `${detail.acceptedTerms.interestRatePerPeriod}%`} />
              <Metric label={t("detail.repaymentFrequency")} value={detail.acceptedTerms.repaymentFrequencyType ?? "—"} />
              <Metric label={t("detail.numberOfRepayments")} value={valueOrDash(detail.acceptedTerms.expectedNumberOfRepayments)} />
              <Metric label={t("detail.interestMethod")} value={detail.acceptedTerms.interestType ?? "—"} />
              <Metric label={t("detail.amortizationMethod")} value={detail.acceptedTerms.amortizationType ?? "—"} />
              <Metric label={t("detail.createdAt")} value={formatDate(detail.createdAt)} />
              <Metric label={t("detail.submittedAt")} value={formatDate(detail.submittedAt)} />
              <Metric label={t("detail.expectedDate")} value={formatDate(detail.acceptedTerms.expectedDisbursementDate)} />
              <Metric label={t("detail.actualDate")} value={detail.actualDisbursementDate ? formatDate(detail.actualDisbursementDate) : t("detail.actualDateValue")} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("detail.borrower")}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Metric label={t("detail.fullName")} value={detail.borrower.fullName} />
              <Metric label={t("detail.phone")} value={valueOrDash(detail.borrowerProfile.phoneNumber)} />
              <Metric label={t("detail.email")} value={valueOrDash(detail.borrowerProfile.email)} />
              <Metric label={t("detail.dateOfBirth")} value={formatDate(detail.borrowerProfile.dateOfBirth)} />
              <Metric label={t("detail.address")} value={valueOrDash(detail.borrowerProfile.address)} />
              <Metric label={t("detail.employment")} value={[detail.borrowerProfile.employmentStatus, detail.borrowerProfile.employerName].filter(Boolean).join(" · ") || "—"} />
              <Metric label={t("detail.monthlyIncome")} value={detail.borrowerProfile.monthlyIncome === null ? "—" : `${money.format(detail.borrowerProfile.monthlyIncome)} VND`} />
              <Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} />
              <Metric label={t("detail.debtGroup")} value={valueOrDash(detail.creditProfile.debtGroup)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("detail.ekyc")}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label={t("detail.ekycStatus")} value={valueOrDash(detail.ekyc.status)} />
                <Metric label={t("detail.maskedCitizenId")} value={valueOrDash(detail.ekyc.maskedCitizenId)} />
                <Metric label={t("detail.liveness")} value={detail.ekyc.livenessPassed === null ? "—" : detail.ekyc.livenessPassed ? t("detail.passed") : t("detail.notPassed")} />
                <Metric label={t("detail.faceMatch")} value={valueOrDash(detail.ekyc.faceMatchScore)} />
                <Metric label={t("detail.ekycApprovedAt")} value={formatDate(detail.ekyc.approvedAt)} />
              </div>
              {documents.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{documents.map((document) => <button className="group overflow-hidden rounded-md border border-border bg-muted/20 text-left" key={`${document.side}-${document.url}`} onClick={() => setPreviewDocument(document)} type="button">{/* Signed private-storage URLs cannot be configured as static Next image domains. */}<img alt={t("detail.documentPreview", { side: document.side })} className="h-36 w-full object-cover transition-transform group-hover:scale-[1.02]" src={document.url} /><p className="truncate px-3 py-2 text-xs font-medium">{document.side}</p></button>)}</div> : <EmptyState message={t("detail.noDocuments")} />}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("detail.assessment")}</CardTitle></CardHeader>
            <CardContent className="space-y-4"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label={t("detail.riskLevel")} value={valueOrDash(detail.aiAssessment.riskLevel)} />
              <Metric label={t("detail.riskScore")} value={valueOrDash(detail.aiAssessment.score)} />
              <Metric label={t("detail.probabilityOfDefault")} value={valueOrDash(detail.aiAssessment.probabilityOfDefault)} />
              <Metric label={t("detail.recommendation")} value={valueOrDash(detail.aiAssessment.recommendation)} />
              <Metric label={t("detail.modelVersion")} value={valueOrDash(detail.aiAssessment.modelVersion)} />
              <Metric label={t("detail.scoredAt")} value={formatDate(detail.aiAssessment.scoredAt)} />
              <Metric label={t("detail.creditProfile")} value={`${valueOrDash(detail.creditProfile.rating)} · ${money.format(detail.creditProfile.maxLoanAmount)} VND`} />
            </div><p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">{t("detail.aiDisclaimer")}</p></CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("detail.schedule")}</CardTitle></CardHeader>
            <CardContent>{detail.repaymentPreview ? <><p className="mb-4 text-sm text-muted-foreground">{t("detail.acceptedQuotation")}</p><div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.principal")} value={valueOrDash(detail.repaymentPreview.totalPrincipal === null ? null : money.format(detail.repaymentPreview.totalPrincipal))} /><Metric label={t("detail.interest")} value={valueOrDash(detail.repaymentPreview.totalInterest === null ? null : money.format(detail.repaymentPreview.totalInterest))} /><Metric label={t("detail.totalFees")} value={valueOrDash(detail.repaymentPreview.totalFees === null ? null : money.format(detail.repaymentPreview.totalFees))} /><Metric label={t("detail.totalCost")} value={valueOrDash(detail.repaymentPreview.totalCost === null ? null : money.format(detail.repaymentPreview.totalCost))} /><Metric label={t("detail.platformFee")} value={money.format(detail.repaymentPreview.platformFee)} /><Metric label={t("detail.totalRepayment")} value={valueOrDash(detail.repaymentPreview.totalRepayment === null ? null : money.format(detail.repaymentPreview.totalRepayment))} /><Metric label={t("detail.previewFingerprint")} value={valueOrDash(detail.repaymentPreview.fingerprint)} /></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-border"><tr>{["installment", "dueDate", "principal", "interest", "totalRepayment"].map((column) => <th className="py-2 pr-3 font-medium" key={column}>{t(`detail.${column}`)}</th>)}</tr></thead><tbody className="divide-y divide-border">{detail.repaymentPreview.installments.map((installment) => <tr key={installment.installmentNumber}><td className="py-2 pr-3">{installment.installmentNumber}</td><td className="py-2 pr-3">{valueOrDash(installment.dueDate)}</td><td className="py-2 pr-3">{money.format(installment.principal)}</td><td className="py-2 pr-3">{money.format(installment.interest)}</td><td className="py-2 pr-3">{money.format(installment.total)}</td></tr>)}</tbody></table></div></> : <EmptyState message={t("detail.noSchedule")} />}</CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("detail.blockchain")}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.blockchainStatus")} value={valueOrDash(detail.blockchain.status)} /><Metric label={t("detail.eventId")} value={valueOrDash(detail.blockchain.eventId)} /><Metric label={t("detail.transactionId")} value={valueOrDash(detail.blockchain.transactionId)} /><Metric label={t("detail.blockNumber")} value={valueOrDash(detail.blockchain.blockNumber)} /><Metric label={t("detail.recordedAt")} value={formatDate(detail.blockchain.recordedAt)} /></CardContent>
          </Card>
        </div>

        <aside className="space-y-5 xl:sticky xl:top-5 xl:self-start">
          <Card>
            <CardHeader><CardTitle>{t("detail.reviewSnapshot")}</CardTitle></CardHeader>
            <CardContent className="grid gap-3"><Metric label={t("detail.principal")} value={`${money.format(detail.amount)} ${detail.currency ?? "VND"}`} /><Metric label={t("detail.creditScore")} value={`${valueOrDash(detail.creditProfile.score)} · ${valueOrDash(detail.creditProfile.rating)}`} /><Metric label={t("detail.riskLevel")} value={valueOrDash(detail.aiAssessment.riskLevel)} /><Metric label={t("detail.ekycStatus")} value={valueOrDash(detail.ekyc.status)} /><Metric label={t("detail.blockchainStatus")} value={valueOrDash(detail.blockchain.status)} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("detail.decision")}</CardTitle></CardHeader>
            <CardContent className="space-y-3"><Badge className={statusClass(detail.status)} variant="outline">{t(`status.${detail.status}`)}</Badge><div className="grid gap-3"><Metric label={t("detail.decisionActor")} value={valueOrDash(detail.decision.approvedBy ?? detail.decision.rejectedBy)} /><Metric label={t("detail.decisionAt")} value={formatDate(detail.decision.approvedAt ?? detail.decision.rejectedAt)} /></div>{detail.decision.rejectionReason ? <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{detail.decision.rejectionReason}</p> : null}<Button className="w-full" disabled={!canDecide} onClick={() => setApproveOpen(true)}><Check className="h-4 w-4" />{t("actions.approve")}</Button><Button className="w-full" disabled={!canDecide} onClick={() => setRejectOpen(true)} variant="destructive"><X className="h-4 w-4" />{t("actions.reject")}</Button>{!detail.reviewReady ? <p className="text-xs text-muted-foreground">{t("detail.notReady")}</p> : null}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("detail.timeline")}</CardTitle></CardHeader>
            <CardContent>{detail.timeline.length ? <ol className="space-y-4">{detail.timeline.map((entry) => <li className="flex gap-3" key={`${entry.event}-${entry.occurredAt}`}><div className="mt-0.5 rounded-full bg-primary/10 p-1.5 text-primary">{entry.event === "APPROVED" ? <CircleCheck className="h-3.5 w-3.5" /> : entry.event === "BLOCKCHAIN_EVIDENCE_RECORDED" ? <ShieldCheck className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}</div><div><p className="text-sm font-medium">{t(`timeline.${entry.event}`)}</p><p className="text-xs text-muted-foreground">{formatDate(entry.occurredAt)}</p></div></li>)}</ol> : <EmptyState message={t("detail.noTimeline")} />}</CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("detail.documents")}</CardTitle></CardHeader>
            <CardContent className="flex items-start gap-3 text-sm text-muted-foreground"><FileText className="mt-0.5 h-5 w-5" /><p>{documents.length ? t("detail.secureDocuments") : t("detail.noDocuments")}</p></CardContent>
          </Card>
        </aside>
      </div>

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}><DialogContent><DialogTitle>{t("actions.approve")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.approveDescription")}</DialogDescription><div className="mt-4 grid gap-3 rounded-md bg-muted/50 p-3"><Metric label={t("detail.borrower")} value={detail.borrower.fullName} /><Metric label={t("detail.principal")} value={`${money.format(detail.amount)} ${detail.currency ?? "VND"}`} /><Metric label={t("detail.term")} value={t("termMonths", { count: detail.termMonths })} /><Metric label={t("detail.riskLevel")} value={valueOrDash(detail.aiAssessment.riskLevel)} /></div><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending} onClick={() => void decide("approve")}>{t("actions.approve")}</Button></div></DialogContent></Dialog>
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}><DialogContent><DialogTitle>{t("actions.reject")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.rejectDescription")}</DialogDescription><Textarea className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("actions.reasonPlaceholder")} minLength={5} maxLength={1000} /><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending || reason.trim().length < 5} onClick={() => void decide("reject")} variant="destructive">{t("actions.confirmReject")}</Button></div></DialogContent></Dialog>
      <Dialog open={Boolean(previewDocument)} onOpenChange={(open) => { if (!open) setPreviewDocument(null); }}><DialogContent className="max-w-3xl"><DialogTitle>{previewDocument?.side ?? t("detail.ekyc")}</DialogTitle>{previewDocument ? <img alt={t("detail.documentPreview", { side: previewDocument.side })} className="mt-4 max-h-[70vh] w-full rounded-md object-contain" src={previewDocument.url} /> : null}</DialogContent></Dialog>
    </PageContainer>
  );
}
