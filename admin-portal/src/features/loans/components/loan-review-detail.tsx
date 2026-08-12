"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, X } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LoadingState } from "@/components/feedback/loading-state";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { approveLoanReview, getLoanReviewDetail, rejectLoanReview } from "../services/loan-review-api";
import type { LoanReviewDetail } from "../types";

const money = new Intl.NumberFormat("vi-VN");
const valueOrDash = (value: unknown) => value === null || value === undefined || value === "" ? "—" : String(value);

export function LoanReviewDetail() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const canReview = Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const [detail, setDetail] = useState<LoanReviewDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true); setError("");
    try { setDetail(await getLoanReviewDetail(accessToken, id)); } catch { setError(t("error")); } finally { setLoading(false); }
  }, [accessToken, canReview, id, t]);

  // This effect synchronizes the page with the route token/id.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const decide = async (decision: "approve" | "reject") => {
    if (!accessToken || pending) return;
    setPending(true);
    try {
      if (decision === "approve") { await approveLoanReview(accessToken, id); appToast.success({ title: t("actions.successApprove") }); setApproveOpen(false); }
      else { await rejectLoanReview(accessToken, id, reason); appToast.success({ title: t("actions.successReject") }); setRejectOpen(false); setReason(""); }
      await load();
    } catch { appToast.error({ title: t("actions.failure") }); } finally { setPending(false); }
  };

  if (!canReview) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading) return <PageContainer><LoadingState label={t("loading")} /></PageContainer>;
  if (error || !detail) return <PageContainer><ErrorState message={error || t("error")} onAction={() => void load()} /></PageContainer>;

  const canDecide = detail.reviewReady && !pending;
  const formatDate = (value: string | null) => value ? new Date(value).toLocaleString() : "—";
  return <PageContainer>
    <PageHeader title={t("detailTitle")} description={detail.id} actions={<Button asChild variant="outline"><Link href="/loans"><ArrowLeft className="h-4 w-4" />{t("actions.view")}</Link></Button>} />
    <div className="mt-5 grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Card><CardHeader><CardTitle>{t("detail.borrower")}</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2"><div><p className="text-xs text-muted-foreground">{t("columns.borrower")}</p><p className="font-medium">{detail.borrower.fullName}</p><p className="text-xs text-muted-foreground">{detail.borrower.id}</p></div><div><p className="text-xs text-muted-foreground">{t("detail.identity")}</p><p>eKYC: <Badge variant="outline">{valueOrDash(detail.ekyc.status)}</Badge></p><p className="text-sm">CCCD: {valueOrDash(detail.ekyc.maskedCitizenId)}</p><p className="text-sm">Credit Score: {valueOrDash(detail.borrower.creditScore)} · {valueOrDash(detail.borrower.creditRating)}</p></div></CardContent></Card>
        <Card><CardHeader><CardTitle>{t("detail.terms")}</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-3">{[[t("detail.principal"), `${money.format(detail.acceptedTerms.principal)} ${detail.acceptedTerms.currency ?? "VND"}`],[t("columns.term"), `${detail.acceptedTerms.termMonths} months`],[t("detail.platformFee"), money.format(detail.acceptedTerms.platformFee)],[t("columns.loan"), `${detail.product.name ?? "Product"} (#${detail.product.id})`],[t("detail.expectedDate"), formatDate(detail.acceptedTerms.expectedDisbursementDate)],[t("detail.actualDate"), detail.actualDisbursementDate ? formatDate(detail.actualDisbursementDate) : t("detail.actualDateValue")]].map(([label, value]) => <div key={label}><p className="text-xs text-muted-foreground">{label}</p><p className="text-sm font-medium">{value}</p></div>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>{t("detail.assessment")}</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-4"><div><p className="text-xs text-muted-foreground">{t("columns.risk")}</p><p className="font-medium">{valueOrDash(detail.aiAssessment.riskLevel)} · {valueOrDash(detail.aiAssessment.score)}</p></div><div><p className="text-xs text-muted-foreground">PD</p><p>{valueOrDash(detail.aiAssessment.probabilityOfDefault)}</p></div><div><p className="text-xs text-muted-foreground">{t("status.CREDIT_ASSESSMENT")}</p><p>{valueOrDash(detail.aiAssessment.recommendation)} · {valueOrDash(detail.aiAssessment.modelVersion)}</p></div><div><p className="text-xs text-muted-foreground">{t("detail.creditProfile")}</p><p>{valueOrDash(detail.creditProfile.rating)} · max {money.format(detail.creditProfile.maxLoanAmount)}</p></div></CardContent></Card>
        <Card><CardHeader><CardTitle>{t("detail.schedule")}</CardTitle></CardHeader><CardContent>{detail.repaymentPreview ? <><div className="mb-4 grid gap-3 sm:grid-cols-4">{[[t("detail.principal"), detail.repaymentPreview.totalPrincipal],[t("detail.interest"), detail.repaymentPreview.totalInterest],[t("detail.platformFee"), detail.repaymentPreview.platformFee],[t("detail.totalRepayment"), detail.repaymentPreview.totalRepayment]].map(([label, value]) => <div key={label as string}><p className="text-xs text-muted-foreground">{label}</p><p className="font-medium">{value === null ? "—" : money.format(Number(value))}</p></div>)}</div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-border"><tr><th className="py-2">{t("detail.installment")}</th><th className="py-2">{t("detail.dueDate")}</th><th className="py-2">{t("detail.principal")}</th><th className="py-2">{t("detail.interest")}</th><th className="py-2">{t("detail.totalRepayment")}</th></tr></thead><tbody className="divide-y divide-border">{detail.repaymentPreview.installments.map((installment) => <tr key={installment.installmentNumber}><td className="py-2">{installment.installmentNumber}</td><td className="py-2">{valueOrDash(installment.dueDate)}</td><td className="py-2">{money.format(installment.principal)}</td><td className="py-2">{money.format(installment.interest)}</td><td className="py-2">{money.format(installment.total)}</td></tr>)}</tbody></table></div></> : <p className="text-sm text-muted-foreground">{t("detail.noSchedule")}</p>}</CardContent></Card>
      </div>
      <div className="space-y-5"><Card><CardHeader><CardTitle>{t("detail.decision")}</CardTitle></CardHeader><CardContent className="space-y-3"><Badge variant="outline">{t(`status.${detail.status}`)}</Badge>{detail.decision.rejectionReason ? <p className="rounded-md bg-destructive/10 p-3 text-sm">{detail.decision.rejectionReason}</p> : null}<div className="grid gap-2"><Button disabled={!canDecide} onClick={() => setApproveOpen(true)}><Check className="h-4 w-4" />{t("actions.approve")}</Button><Button disabled={!canDecide} onClick={() => setRejectOpen(true)} variant="destructive"><X className="h-4 w-4" />{t("actions.reject")}</Button></div></CardContent></Card><Card><CardHeader><CardTitle>{t("columns.submitted")}</CardTitle></CardHeader><CardContent><p className="text-sm">{formatDate(detail.submittedAt)}</p></CardContent></Card></div>
    </div>
    <Dialog open={approveOpen} onOpenChange={setApproveOpen}><DialogContent><DialogTitle>{t("actions.approve")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.approveDescription")}</DialogDescription><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending} onClick={() => void decide("approve")}>{t("actions.approve")}</Button></div></DialogContent></Dialog>
    <Dialog open={rejectOpen} onOpenChange={setRejectOpen}><DialogContent><DialogTitle>{t("actions.reject")}</DialogTitle><DialogDescription className="mt-2 text-sm text-muted-foreground">{t("actions.rejectDescription")}</DialogDescription><Textarea className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t("actions.reasonPlaceholder")} minLength={5} maxLength={1000} /><div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">{t("actions.cancel")}</Button></DialogClose><Button disabled={pending || reason.trim().length < 5} onClick={() => void decide("reject")} variant="destructive">{t("actions.confirmReject")}</Button></div></DialogContent></Dialog>
  </PageContainer>;
}
