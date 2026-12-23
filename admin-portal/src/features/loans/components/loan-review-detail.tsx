"use client";

/* eslint-disable @next/next/no-img-element -- eKYC previews use short-lived, authorized storage URLs. */
import { useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CalendarDays,
  CircleCheck,
  Clock,
  Clock3,
  Coins,
  CreditCard,
  ExternalLink,
  Eye,
  FileCheck,
  FileText,
  Landmark,
  RefreshCw,
  Rocket,
  ShieldCheck,
  User,
} from "lucide-react";

import { PageContainer } from "@/components/layout/page-container";
import { useSetBreadcrumbLabel } from "@/components/layout/breadcrumb-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableFooter,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { CopyableId } from "@/components/ui/copyable-id";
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
import { formatDate, formatMoney, loanStatusLabel } from "@/lib/business-format";
import { displayText } from "@/lib/display-labels";
import { displayError } from "@/lib/display-error";
import { startBoundedPoll } from "@/lib/bounded-poll";
import { BorrowingCapacityCard } from "@/components/cards/borrowing-capacity-card";
import { LoanOperationsCard } from "./loan-operations-card";
import { ContractSigningPanel } from "@/features/oversight/components/contract-signing-panel";
import { canRetryDisbursement, hasApplicationConsent, loanSigningState, loanTimeline } from "../loan-signing";
import {
  approveLoanReview,
  getLoanReviewDetail,
  openLoanFunding,
  regenerateLoanAiRecommendation,
  rejectLoanReview,
  requestLoanRiskAssessment,
  retryLoanDisbursement,
} from "../services/loan-review-api";
import type { LoanReviewDetail as LoanReviewDetailData } from "../types";
import { formatProbability, formatProductName } from "../loan-formatters";
import { getBlockchainEvidenceView } from "../blockchain-evidence";
import { detail as englishLoanReviewDetail } from "@/i18n/messages/en/loan-review.json";

type DisbursementAction = "retry";
type Translate = ReturnType<typeof useTranslations>;
type LoanTab = "overview" | "borrower" | "ai" | "schedule" | "activity";

const enumTranslationKeys: Record<string, string> = {
  "periodFrequencyType.months": "values.monthly",
  "interestType.declining.balance": "values.decliningBalance",
  "amortizationType.equal.principal": "values.equalPrincipal",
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
  DRAFT: "values.draft",
  SIGNATURE: "values.signature",
  RECEIVED: "values.received",
  STOPPED: "values.stopped",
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

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function formatFileSize(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function documentSideLabel(side: string | null | undefined) {
  if (!side) return "—";
  const normalized = side.toUpperCase().trim();
  if (normalized === "FRONT" || normalized === "FRONT_ID" || normalized === "IDCARD_FRONT") return "Mặt trước";
  if (normalized === "BACK" || normalized === "BACK_ID" || normalized === "IDCARD_BACK") return "Mặt sau";
  if (normalized === "SELFIE" || normalized === "FACE" || normalized === "PORTRAIT" || normalized === "LIVENESS") return "Khuôn mặt";
  return side;
}

function statusClass(status: string | null) {
  if (status === "FUNDING") return "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold";
  if (status === "FUNDED" || status === "ACTIVE") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold";
  if (status === "COMPLETED") return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "FINALIZING_AGREEMENT" || status === "DISBURSING") return "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold";
  if (status === "DISBURSEMENT_FAILED" || status === "RECONCILIATION_REQUIRED" || status === "OVERDUE" || status === "STOPPED" || status === "DEFAULTED") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "APPLICATION" || status === "PENDING" || status === "UNDER_REVIEW" || status === "IN_PROGRESS") return "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

function riskClass(risk: string | null) {
  if (risk === "LOW") return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold";
  if (risk === "MEDIUM") return "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold";
  if (risk === "HIGH" || risk === "CRITICAL") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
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

function notifyAiAssessmentResult(detail: LoanReviewDetailData, t: Translate) {
  if (detail.aiAssessment.scoringStatus === "COMPLETED") {
    appToast.success({ title: t("actions.aiAssessmentSucceeded") });
    return;
  }
  if (detail.aiAssessment.scoringStatus === "FAILED" || detail.aiAssessment.scoringStatus === "RETRY_REQUIRED") {
    appToast.error({
      title: t("actions.aiAssessmentFailed"),
      description: detail.aiAssessment.scoringFailureCode === "LOAN_AI_INPUT_INCOMPLETE"
        ? t("detail.aiInputIncomplete")
        : t("detail.aiUnavailable"),
    });
  }
}

function isDefaultAiRecommendation(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed) return true;
  if (["APPROVE", "REVIEW", "REJECT", "MANUAL_REVIEW"].includes(trimmed.toUpperCase())) {
    return true;
  }
  return Object.values(englishLoanReviewDetail.aiRecommendations).includes(trimmed);
}

function formatAiRecommendation(aiAssessment: LoanReviewDetailData["aiAssessment"], t: Translate) {
  const { recommendation, riskLevel } = aiAssessment;
  if (isDefaultAiRecommendation(recommendation) && riskLevel && ["LOW", "MEDIUM", "HIGH"].includes(riskLevel)) {
    try {
      const key = `detail.aiRecommendations.${riskLevel}`;
      const translated = t(key);
      if (translated && translated !== key) return translated;
    } catch {
      // ignore
    }
  }
  return recommendation?.trim() || t("detail.notAvailable");
}

function Metric({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className={emphasis ? "mt-0.5 break-words text-lg font-semibold tracking-tight text-foreground" : "mt-0.5 break-words text-base font-medium text-foreground"}>
        {value}
      </div>
    </div>
  );
}

function BlockchainEvidenceCard({
  blockchain,
  t,
}: {
  blockchain: LoanReviewDetailData["blockchain"] | null | undefined;
  t: Translate;
}) {
  const evidence = getBlockchainEvidenceView(blockchain);
  const statusLabels = {
    notRecorded: t("detail.blockchainEvidence.status.notRecorded"),
    pending: t("detail.blockchainEvidence.status.pending"),
    confirmed: t("detail.blockchainEvidence.status.confirmed"),
    failed: t("detail.blockchainEvidence.status.failed"),
    skipped: t("detail.blockchainEvidence.status.skipped"),
    unknown: t("detail.blockchainEvidence.status.unknown"),
  };
  const statusClasses = {
    notRecorded: "border-border bg-muted text-muted-foreground",
    pending: "border-warning/30 bg-warning/10 text-warning",
    confirmed: "border-success/30 bg-success/10 text-success",
    failed: "border-destructive/30 bg-destructive/10 text-destructive",
    skipped: "border-border bg-muted text-muted-foreground",
    unknown: "border-warning/30 bg-warning/10 text-warning",
  };
  const evidenceTypeLabel = evidence.evidenceType
    ? t(`detail.blockchainEvidence.type.${evidence.evidenceType}`)
    : "—";

  return (
    <Card className="border-border/80">
      <CardHeader className="border-b border-border/60 px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          {t("detail.blockchainEvidence.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 p-4">
        <Metric
          label={t("detail.blockchainEvidence.statusLabel")}
          value={(
            <Badge variant="outline" className={statusClasses[evidence.status]}>
              {statusLabels[evidence.status]}
            </Badge>
          )}
        />
        {evidence.status === "notRecorded" ? (
          <p className="rounded-md border border-border/70 bg-muted/20 p-3 text-sm text-muted-foreground">
            {t("detail.blockchainEvidence.noEvidence")}
          </p>
        ) : null}
        {evidence.status === "unknown" ? (
          <p className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
            {t("detail.blockchainEvidence.unknownStatus")}
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-border/70 bg-muted/20 p-3 text-sm sm:grid-cols-2">
          <Metric label={t("detail.blockchainEvidence.typeLabel")} value={evidenceTypeLabel} />
          <Metric
            label={t("detail.blockchainEvidence.transactionLabel")}
            value={evidence.transactionId ? (
              <CopyableId id={evidence.transactionId} label={t("detail.blockchainEvidence.transactionLabel")} prefixLength={12} suffixLength={8} />
            ) : "—"}
          />
          <Metric
            label={t("detail.blockchainEvidence.eventLabel")}
            value={evidence.eventId ? (
              <CopyableId id={evidence.eventId} label={t("detail.blockchainEvidence.eventLabel")} prefixLength={16} suffixLength={8} />
            ) : "—"}
          />
          <Metric label={t("detail.blockchainEvidence.blockLabel")} value={evidence.blockNumber ?? "—"} />
          <Metric
            label={t("detail.blockchainEvidence.recordedAtLabel")}
            value={evidence.recordedAt ? formatDate(evidence.recordedAt) : "—"}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {t("detail.blockchainEvidence.storedStatusNotice")}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("detail.blockchainEvidence.scopeNotice")}
        </p>
      </CardContent>
    </Card>
  );
}

function TimelineIcon({ event }: { event: string }) {
  if (event === "PARTY_SIGNED" || event === "SIGNING_STARTED") return <FileCheck className="h-3.5 w-3.5" />;
  if (event === "DISBURSED") return <Coins className="h-3.5 w-3.5" />;
  if (event === "APPROVED") return <CircleCheck className="h-3.5 w-3.5" />;
  if (event === "BLOCKCHAIN_EVIDENCE_RECORDED") return <ShieldCheck className="h-3.5 w-3.5" />;
  return <Clock3 className="h-3.5 w-3.5" />;
}

export function LoanReviewDetail() {
  const t = useTranslations("loan-review");
  const { accessToken, user, hasPermission } = useAuth();
  const mutationLock = useRef(false);
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const canReview = hasPermission("FINANCIAL_DATA_READ") && Boolean(user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"));
  const canMakeDecision = canReview && hasPermission("LOAN_DECIDE");
  const canViewIdentityImages = hasPermission("USER_READ") && hasPermission("EKYC_CITIZEN_ID_READ");

  const [detail, setDetail] = useState<LoanReviewDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [aiPending, setAiPending] = useState(false);
  const [aiNotePending, setAiNotePending] = useState(false);
  const [activeTab, setActiveTab] = useState<LoanTab>("overview");

  // Modals
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [fundingOpen, setFundingOpen] = useState(false);
  const [fundingPending, setFundingPending] = useState(false);
  const [disbursementAction, setDisbursementAction] = useState<DisbursementAction | null>(null);
  const [disbursementReason, setDisbursementReason] = useState("");
  const [disbursementPending, setDisbursementPending] = useState(false);
  const [reason, setReason] = useState("");
  const [previewDocument, setPreviewDocument] = useState<{ side: string; url: string } | null>(null);

  useSetBreadcrumbLabel(
    detail?.borrower.fullName ?? null,
  );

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
    const refresh = () => void load();
    window.addEventListener("pera:copilot-change", refresh);
    return () => window.removeEventListener("pera:copilot-change", refresh);
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const openDisbursementAction = (action: DisbursementAction) => {
    setDisbursementReason("");
    setDisbursementAction(action);
  };

  useEffect(() => {
    if (detail?.aiAssessment.scoringStatus !== "RUNNING" || !accessToken) return;
    return startBoundedPoll({
      fetch: () => getLoanReviewDetail(accessToken, id),
      running: (result) => result.aiAssessment.scoringStatus === "RUNNING",
      onValue: (result) => {
        setDetail(result);
        notifyAiAssessmentResult(result, t);
      },
      onError: (caught) => setError(caught instanceof Error ? displayError(caught.message) : "Không tải được trạng thái AI."),
      onTimeout: () => setError("Đánh giá AI chưa hoàn tất. Hãy tải lại để kiểm tra."),
    });
  }, [detail?.aiAssessment.scoringStatus, accessToken, id, t]);

  const decide = async (decision: "approve" | "reject") => {
    if (!accessToken || !canMakeDecision || pending || mutationLock.current) return;
    mutationLock.current = true;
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
      mutationLock.current = false;
      setPending(false);
    }
  };

  const requestAiAssessment = async () => {
    if (!accessToken || aiPending || mutationLock.current) return;
    mutationLock.current = true;
    setAiPending(true);
    try {
      const updatedDetail = await requestLoanRiskAssessment(accessToken, id);
      setDetail(updatedDetail);
      if (updatedDetail.aiAssessment.scoringStatus === "RUNNING") {
        appToast.info({ title: t("actions.aiAssessmentRunning") });
      } else {
        notifyAiAssessmentResult(updatedDetail, t);
      }
    } catch {
      appToast.error({ title: t("actions.aiFailure") });
    } finally {
      mutationLock.current = false;
      setAiPending(false);
    }
  };

  const regenerateAiNote = async () => {
    if (!accessToken || aiNotePending || mutationLock.current) return;
    mutationLock.current = true;
    setAiNotePending(true);
    try {
      const res = await regenerateLoanAiRecommendation(accessToken, id);
      if (!res.configured) {
        appToast.info({
          title:
            "Chưa có AI Provider hoặc Credential đang bật. Hãy vào Cài đặt → Cấu hình AI để thiết lập.",
        });
      } else if (res.source !== "fallback" && res.aiRecommendation) {
        const providerLabel = res.providerName || "AI";
        appToast.success({ title: `Đã tạo khuyến nghị bằng ${providerLabel}.` });
        await load();
      } else if (res.reason === "QUOTA_EXCEEDED") {
        appToast.error({ title: "AI Provider đang chạm giới hạn quota (429), vui lòng thử lại sau." });
      } else {
        appToast.error({ title: "Không thể gọi dịch vụ AI lúc này, vẫn giữ khuyến nghị hiện tại." });
      }
    } catch {
      appToast.error({ title: "Không thể tạo khuyến nghị AI." });
    } finally {
      mutationLock.current = false;
      setAiNotePending(false);
    }
  };

  const confirmOpenFunding = async () => {
    if (!accessToken || fundingPending || mutationLock.current) return;
    mutationLock.current = true;
    setFundingPending(true);
    try {
      await openLoanFunding(accessToken, id);
      appToast.success({ title: t("actions.successOpenFunding") });
      setFundingOpen(false);
      await load();
    } catch {
      appToast.error({ title: t("actions.openFundingFailure") });
    } finally {
      mutationLock.current = false;
      setFundingPending(false);
    }
  };

  const confirmDisbursement = async () => {
    if (!accessToken || !disbursementAction || mutationLock.current || !hasPermission("DISBURSEMENT_RETRY") || !detail || !canRetryDisbursement(detail)) return;
    const r = disbursementReason.trim();
    if (r.length < 5) return;
    mutationLock.current = true;
    setDisbursementPending(true);
    try {
      await retryLoanDisbursement(accessToken, id, r);
      appToast.success({ title: t("actions.successRetryDisbursement") });
      setDisbursementAction(null);
      await load();
    } catch (err) {
      appToast.error({
        title: t("actions.disbursementFailure"),
        description: financialActionErrorMessage(
          err,
          "Không thể thực hiện thao tác tài chính. Vui lòng kiểm tra trạng thái khoản vay.",
        ),
      });
    } finally {
      mutationLock.current = false;
      setDisbursementPending(false);
      setDisbursementReason("");
    }
  };

  if (!canReview) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  if (loading) {
    return (
      <PageContainer>
        <DetailCardsSkeleton />
      </PageContainer>
    );
  }

  if (error || !detail) {
    return (
      <PageContainer>
        <ErrorState message={error || t("error")} onAction={() => void load()} />
      </PageContainer>
    );
  }

  const signingState = loanSigningState(detail);
  const signingLabel = signingState ? t(`signing.${signingState}`) : null;
  const timeline = loanTimeline(detail);
  const awaitingConsent =
    detail.status === "APPLICATION" &&
    (detail.applicationStep === "DRAFT" ||
      detail.applicationStep === "SIGNATURE" ||
      !hasApplicationConsent(detail));
  const canDecide =
    !awaitingConsent &&
    canMakeDecision &&
    detail.status === "APPLICATION" &&
    detail.applicationStep === "REVIEW" &&
    detail.decision.outcome !== "APPROVED" &&
    detail.decision.outcome !== "REJECTED" &&
    !pending;

  const decisionComplete = [
    "FUNDING",
    "FUNDED",
    "ACTIVE",
    "OVERDUE",
    "COMPLETED",
    "STOPPED",
  ].includes(detail.status);

  const disbursement = detail.disbursement;
  const productName = formatProductName(detail.product.name, detail.product.id, t);
  const principalFormatted = formatMoney(detail.acceptedTerms.principal, detail.acceptedTerms.currency ?? "đ");
  const scheduleTotals = (detail.repaymentPreview?.installments ?? []).reduce(
    (totals, installment) => ({
      principal: totals.principal + installment.principal,
      interest: totals.interest + installment.interest,
      payable: totals.payable + installment.total,
    }),
    { principal: 0, interest: 0, payable: 0 },
  );

  // Outstanding / remaining calculation
  const isSettled = detail.status === "COMPLETED";
  const canOpenFunding =
    detail.status === "FUNDING" &&
    !detail.fundingStartedAt &&
    !detail.funding?.startedAt;
  const remainingExposureDisplay = isSettled
    ? "0 đ"
    : detail.repaymentSummary
      ? formatMoney(detail.repaymentSummary.remainingTotal, detail.acceptedTerms.currency ?? "đ")
      : principalFormatted;

  return (
    <PageContainer className="space-y-4 pb-12">
      {(disbursement.guards.finalAgreementFinalized || detail.signing) && hasPermission("FINANCIAL_DATA_READ") && (
        <div className="flex justify-end">
          <Button asChild size="sm" variant="outline">
            <Link href={`/contracts?loanId=${encodeURIComponent(id)}`}>
              {t("detail.viewContracts")}
            </Link>
          </Button>
        </div>
      )}
      {/* Action buttons */}
      {(canOpenFunding || (canRetryDisbursement(detail) && hasPermission("DISBURSEMENT_RETRY"))) ? (
        <div className="flex justify-end">
          <div className="flex flex-wrap items-center gap-2">
            {/* Contextual Action Buttons */}
            {canOpenFunding ? (
              <Button
                size="sm"
                className="h-9 gap-1.5 px-3 text-sm font-medium bg-primary text-primary-foreground shadow-xs"
                disabled={fundingPending}
                onClick={() => setFundingOpen(true)}
              >
                <Rocket className="h-3.5 w-3.5" />
                Mở gọi vốn
              </Button>
            ) : null}

            {canRetryDisbursement(detail) && hasPermission("DISBURSEMENT_RETRY") ? (
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 px-3 text-sm font-medium border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                disabled={disbursementPending}
                onClick={() => openDisbursementAction("retry")}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Thử lại giải ngân
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 3. Financial KPI Summary Cards (4 Cards) */}
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Gốc khoản vay */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/25">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Số tiền vay</span>
            <Coins className="h-4 w-4 text-primary shrink-0" />
          </div>
          <div className="mt-2 break-words text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {principalFormatted}
          </div>
          <div className="mt-1 break-words text-sm text-muted-foreground">
            Kỳ hạn: {detail.acceptedTerms.termMonths} tháng ({displayText(detail.acceptedTerms.repaymentType)})
          </div>
        </div>

        {/* Card 2: Lãi suất & Chi phí */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/25">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Lãi suất năm</span>
            <Activity className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2 break-words text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {detail.acceptedTerms.annualInterestRate != null ? `${detail.acceptedTerms.annualInterestRate}%/năm` : "—"}
          </div>
          <div className="mt-1 break-words text-sm text-muted-foreground">
            Phí nền tảng: {detail.acceptedTerms.platformFee ? formatMoney(detail.acceptedTerms.platformFee) : "0 đ"}
          </div>
        </div>

        {/* Card 3: Tiến độ huy động vốn */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/25">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Tiến độ gọi vốn</span>
            <Landmark className="h-4 w-4 text-blue-500 shrink-0" />
          </div>
          <div className="mt-2 break-words text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {detail.funding?.percentage != null
              ? `${detail.funding.percentage.toFixed(1)}%`
              : isSettled || detail.status === "ACTIVE"
                ? "100%"
                : "—"}
          </div>
          <div className="mt-1 break-words text-sm text-muted-foreground">
            {detail.funding?.investorCount ?? 0} nhà đầu tư · Đã gọi {formatMoney(detail.funding?.fundedAmount ?? detail.acceptedTerms.principal)}
          </div>
        </div>

        {/* Card 4: Dư nợ & Nghĩa vụ hiện tại */}
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-primary/25">
          <div className="flex items-center justify-between text-sm font-medium text-muted-foreground">
            <span>Dư nợ còn lại</span>
            <CreditCard className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2 break-words text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {remainingExposureDisplay}
          </div>
          <div className="mt-1 break-words text-sm text-muted-foreground">
            {isSettled
              ? "Đã tất toán toàn bộ"
              : detail.servicing?.overdueDays
                ? `Quá hạn ${detail.servicing.overdueDays} ngày`
                : "Đang thanh toán đúng hạn"}
          </div>
        </div>
      </div>

      {/* 4. Tab Navigation Bar */}
      <nav aria-label="Mục chi tiết hồ sơ vay" role="tablist" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card px-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setActiveTab("overview")}
          role="tab"
          aria-selected={activeTab === "overview"}
          className={`relative h-auto shrink-0 gap-2 border-b-2 px-2.5 py-2.5 text-sm font-semibold sm:px-3 sm:py-3 sm:text-base transition-colors ${activeTab === "overview" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <FileText className="h-4 w-4" />
          Tổng quan & Điều khoản
          {activeTab === "overview" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setActiveTab("borrower")}
          role="tab"
          aria-selected={activeTab === "borrower"}
          className={`relative h-auto shrink-0 gap-2 border-b-2 px-2.5 py-2.5 text-sm font-semibold sm:px-3 sm:py-3 sm:text-base transition-colors ${activeTab === "borrower" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <User className="h-4 w-4" />
          Người vay & eKYC
          {activeTab === "borrower" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setActiveTab("ai")}
          role="tab"
          aria-selected={activeTab === "ai"}
          className={`relative h-auto shrink-0 gap-2 border-b-2 px-2.5 py-2.5 text-sm font-semibold sm:px-3 sm:py-3 sm:text-base transition-colors ${activeTab === "ai" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <BrainCircuit className="h-4 w-4" />
          Đánh giá Rủi ro AI & Blockchain
          {activeTab === "ai" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setActiveTab("schedule")}
          role="tab"
          aria-selected={activeTab === "schedule"}
          className={`relative h-auto shrink-0 gap-2 border-b-2 px-2.5 py-2.5 text-sm font-semibold sm:px-3 sm:py-3 sm:text-base transition-colors ${activeTab === "schedule" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <CalendarDays className="h-4 w-4" />
          Kế hoạch trả nợ
          {activeTab === "schedule" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => setActiveTab("activity")}
          role="tab"
          aria-selected={activeTab === "activity"}
          className={`relative h-auto shrink-0 gap-2 border-b-2 px-2.5 py-2.5 text-sm font-semibold sm:px-3 sm:py-3 sm:text-base transition-colors ${activeTab === "activity" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          <Activity className="h-4 w-4" />
          {t("detail.activityTab")}
          {activeTab === "activity" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </Button>
      </nav>

      {/* 5. Tab Content Sections */}

      {/* TAB 1: TỔNG QUAN & ĐIỀU KHOẢN */}
      {activeTab === "overview" ? (
        <div className="space-y-4">
          {detail.signing && (
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileCheck className="size-4 text-primary" />
                  {t("signing.title")}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <ContractSigningPanel signing={detail.signing} refresh={load} />
              </CardContent>
            </Card>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {/* Thẻ 1: Điều khoản hồ sơ vay */}
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  Điều khoản khoản vay đã chốt
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                  <Metric label="Mã khoản vay" value={<CopyableId id={detail.id} label="mã khoản vay" prefixLength={8} suffixLength={4} />} />
                  <Metric label="Sản phẩm" value={productName} />
                  <Metric label="Số tiền vay gốc" value={principalFormatted} emphasis />
                  <Metric label="Kỳ hạn cho vay" value={`${detail.acceptedTerms.termMonths} tháng`} emphasis />
                  <Metric label="Lãi suất năm" value={detail.acceptedTerms.annualInterestRate != null ? `${detail.acceptedTerms.annualInterestRate}%` : "—"} />
                  <Metric label="Lãi suất theo kỳ" value={detail.acceptedTerms.interestRatePerPeriod != null ? `${detail.acceptedTerms.interestRatePerPeriod}%` : "—"} />
                  <Metric label="Hình thức trả nợ" value={displayText(detail.acceptedTerms.repaymentType)} />
                  <Metric label="Phương thức tính lãi" value={enumLabel(detail.acceptedTerms.interestType, t)} />
                  <Metric label="Phương thức khấu hao" value={enumLabel(detail.acceptedTerms.amortizationType, t)} />
                  <Metric label="Số kỳ dự kiến" value={valueOrDash(detail.acceptedTerms.expectedNumberOfRepayments)} />
                  <Metric label="Ngày giải ngân dự kiến" value={formatDate(detail.acceptedTerms.expectedDisbursementDate)} />
                  <Metric label="Ngày giải ngân thực tế" value={detail.actualDisbursementDate ? formatDate(detail.actualDisbursementDate) : "Chưa giải ngân"} />
                  {detail.contractFlowVersion === 2 && (
                    <Metric label={t("signing.consent")} value={formatDate(detail.applicationConsentAt)} />
                  )}
                  <div className="col-span-2 border-t border-border/50 pt-2">
                    <Metric label="Mục đích vay" value={valueOrDash(detail.acceptedTerms.purpose)} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Thẻ 2: Thông tin Quyết định & Phê duyệt */}
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Quyết định & Xét duyệt nhân viên
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                  <Metric label="Cách xét duyệt" value={detail.decision.mode === "MANUAL" ? "Nhân viên xét duyệt" : detail.decision.mode === "ASSISTED" ? "Nhân viên xét duyệt với kết quả AI hỗ trợ" : detail.decision.mode === "AUTO" ? "Hệ thống xét duyệt tự động" : "—"} />
                  <Metric label="Trạng thái xét duyệt" value={detail.decision.outcome === "PENDING" && (detail.decision.mode === "MANUAL" || detail.decision.mode === "ASSISTED") ? "Chờ nhân viên xét duyệt" : displayText(detail.decision.outcome ?? "—")} />
                  <Metric label="Nguồn ghi nhận trạng thái" value={detail.decision.source === "SYSTEM_POLICY" ? "Hệ thống áp dụng chính sách xét duyệt" : detail.decision.source === "STAFF" ? "Nhân viên xét duyệt" : "—"} />
                  <Metric label="Phiên bản chính sách" value={detail.decision.policyVersion ?? "—"} />
                </div>

                {decisionComplete ? (
                  <div className="space-y-2 rounded-md border border-border/70 bg-muted/30 p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        {detail.decision.outcome === "REJECTED"
                          ? "Hồ sơ đã bị từ chối"
                          : detail.status === "STOPPED"
                            ? signingLabel ?? loanStatusLabel(detail.status, detail.cancellationReason, {
                                applicationStep: detail.applicationStep,
                                decisionOutcome: detail.decision.outcome,
                                fundingStartedAt: detail.fundingStartedAt ?? detail.funding?.startedAt,
                                rescheduleCount: detail.rescheduleCount,
                              })
                            : "Hồ sơ đã được phê duyệt"}
                      </span>
                      <Badge variant="outline" className={statusClass(signingState === "AWAITING_SIGNATURE" ? "APPLICATION" : detail.status)}>
                        {signingLabel ?? loanStatusLabel(detail.status, detail.cancellationReason, {
                          applicationStep: detail.applicationStep,
                          decisionOutcome: detail.decision.outcome,
                          fundingStartedAt: detail.fundingStartedAt ?? detail.funding?.startedAt,
                          rescheduleCount: detail.rescheduleCount,
                        })}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground">
                      Người thực hiện: <span className="font-medium text-foreground">{valueOrDash(detail.decision.outcome === "REJECTED" ? detail.decision.rejectedByName ?? detail.decision.rejectedBy : detail.decision.approvedByName ?? detail.decision.approvedBy)}</span>
                    </p>
                    <p className="text-muted-foreground">
                      Thời điểm quyết định: <span className="font-medium text-foreground">{formatDate(detail.decision.approvedAt ?? detail.decision.rejectedAt)}</span>
                    </p>
                    {detail.decision.rejectionReason ? (
                      <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-destructive font-medium">
                        Lý do từ chối: {detail.decision.rejectionReason}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                    <p className="font-semibold">Hồ sơ đang chờ quyết định của nhân viên</p>
                    <p className="mt-1">
                      {awaitingConsent
                        ? detail.contractFlowVersion === 2 ? t("signing.pendingConsent") : t("detail.waitingForBorrowerSignature")
                        : canDecide
                          ? "Có thể duyệt thủ công hoặc từ chối hồ sơ. Kết quả AI là thông tin hỗ trợ thẩm định."
                          : !canMakeDecision ? "Bạn chỉ có quyền xem hồ sơ này." : "Chưa đủ dữ liệu thẩm định."}
                    </p>
                    {canDecide ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => setApproveOpen(true)}>{t("detail.approveApplication")}</Button>
                        <Button size="sm" variant="destructive" onClick={() => setRejectOpen(true)}>Từ chối</Button>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Điều kiện giải ngân (Disbursement Guards) */}
                <div className="border-t border-border/50 pt-3 space-y-2">
                  <p className="text-sm font-semibold text-muted-foreground">
                    Điều kiện giải ngân an toàn (Guards)
                  </p>
                  <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                    {([
                      ["fullyFunded", disbursement.guards.fullyFunded, "Đã gọi đủ 100% vốn"],
                      ["finalAgreementFinalized", disbursement.guards.finalAgreementFinalized, "Đã chốt hợp đồng cuối"],
                      ["borrowerSignatureExists", disbursement.guards.borrowerSignatureExists, "Chữ ký người vay hợp lệ"],
                      ["investorAcceptancesComplete", disbursement.guards.investorAcceptancesComplete, detail.contractFlowVersion === 2 ? t("signing.investors") : "Đủ chấp thuận NĐT"],
                      ["settlementBackingValid", disbursement.guards.settlementBackingValid, "Đủ nguồn settlement"],
                      ["borrowerSavingsAccountExists", disbursement.guards.borrowerSavingsAccountExists, "Tài khoản TK sẵn sàng"],
                    ] as const).map(([key, valid, label]) => (
                      <div className="flex items-center gap-1.5" key={key}>
                        {valid ? (
                          <CircleCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        )}
                        <span className={valid ? "text-foreground" : "text-muted-foreground"}>{label}</span>
                      </div>
                    ))}
                  </div>

                  {disbursement.failureCode ? (
                    <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-sm text-destructive">
                      Lỗi giải ngân: {disbursement.failureCode}
                    </p>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Vận hành gọi vốn & dịch vụ nợ */}
          <div className="grid gap-4 2xl:grid-cols-2">
            <LoanOperationsCard key={id} id={id} funding={detail.funding} servicing={detail.servicing} reload={load} signingLabel={signingLabel} />
          </div>
        </div>
      ) : null}

      {/* TAB 2: NGƯỜI VAY & EKYC */}
      {activeTab === "borrower" ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Hồ sơ cá nhân người vay */}
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <User className="h-4 w-4 text-primary" />
                    Hồ sơ cá nhân người vay
                  </span>
                  <Button variant="ghost" size="sm" asChild className="h-7 px-2 text-xs text-primary gap-1">
                    <Link href={`/borrowers/${encodeURIComponent(detail.borrower.id)}`}>
                      Xem trang người vay
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                  <Metric label="Họ và tên" value={detail.borrower.fullName} emphasis />
                  <Metric label="Số điện thoại" value={valueOrDash(detail.borrowerProfile.phoneNumber)} />
                  <Metric label="Email liên hệ" value={valueOrDash(detail.borrowerProfile.email)} />
                  <Metric label="Ngày sinh" value={formatDate(detail.borrowerProfile.dateOfBirth)} />
                  <Metric label="Tình trạng việc làm" value={valueOrDash(detail.borrowerProfile.employmentStatus)} />
                  <Metric label="Đơn vị công tác" value={valueOrDash(detail.borrowerProfile.employerName)} />
                  <Metric label="Thu nhập hàng tháng" value={detail.borrowerProfile.monthlyIncome != null ? formatMoney(detail.borrowerProfile.monthlyIncome, "đ") : "—"} emphasis />
                  <Metric label="Địa chỉ cư trú" value={valueOrDash(detail.borrowerProfile.address)} />
                </div>

                <div className="mt-4 border-t border-border/50 pt-3">
                  <p className="mb-2 text-sm font-semibold text-muted-foreground">
                    Hồ sơ tín dụng nội bộ & CIC
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Metric label="Điểm tín dụng" value={valueOrDash(detail.creditProfile.score)} emphasis />
                    <Metric label="Xếp hạng" value={detail.creditProfile.rating ?? "—"} emphasis />
                    <Metric label="Nhóm nợ hiện tại" value={`Nhóm ${detail.creditProfile.debtGroup ?? 1}`} />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Xác thực eKYC */}
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Xác thực định danh eKYC
                  </span>
                  <Badge variant="outline" className={statusClass(detail.ekyc.status)}>
                    {detail.ekyc.status ? enumLabel(detail.ekyc.status, t) : "Chưa thực hiện"}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                  <Metric label="Số CCCD / Hộ chiếu" value={valueOrDash(detail.ekyc.maskedCitizenId)} emphasis />
                  <Metric label="Họ tên trên giấy tờ" value={valueOrDash(detail.ekyc.fullName)} />
                  <Metric label="Kiểm tra thực thể sống (Liveness)" value={detail.ekyc.livenessPassed === null ? "—" : detail.ekyc.livenessPassed ? "Đạt yêu cầu" : "Không đạt"} />
                  <Metric label="Điểm khớp khuôn mặt (FaceMatch)" value={detail.ekyc.faceMatchScore != null ? `${detail.ekyc.faceMatchScore}%` : "—"} />
                  <Metric label="Thời điểm duyệt eKYC" value={formatDate(detail.ekyc.approvedAt)} />
                  <Metric label="Mã hồ sơ eKYC" value={detail.ekyc.profileId ? <CopyableId id={detail.ekyc.profileId} label="mã eKYC" prefixLength={8} suffixLength={4} /> : "—"} />
                </div>

                {/* Danh sách ảnh eKYC */}
                {canViewIdentityImages && detail.ekyc.images.length ? (
                  <div className="border-t border-border/50 pt-3">
                    <p className="mb-3 text-sm font-semibold text-muted-foreground">
                      Ảnh tài liệu eKYC bảo mật
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {detail.ekyc.images.map((img, idx) => (
                        <div
                          key={idx}
                          className="group relative cursor-pointer overflow-hidden rounded-md border border-border bg-muted/20 p-3 text-center transition hover:border-primary"
                          onClick={() => setPreviewDocument({ side: img.side, url: img.url })}
                        >
                          <img
                            src={img.url}
                            alt={img.side}
                            className="h-36 w-full rounded border border-border bg-background object-contain"
                          />
                          <p className="mt-2 text-sm font-medium text-muted-foreground truncate">
                            {documentSideLabel(img.side)}
                          </p>
                          <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100 text-white text-xs font-medium">
                            Phóng to
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 border-t border-border/50 pt-3">
                    <p className="text-sm font-semibold text-muted-foreground">Ảnh tài liệu eKYC bảo mật</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {[
                        { label: "Mặt trước", icon: CreditCard },
                        { label: "Mặt sau", icon: CreditCard },
                        { label: "Khuôn mặt", icon: User },
                      ].map(({ label, icon: Icon }) => (
                        <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/20 text-muted-foreground" key={label}>
                          <Icon className="h-12 w-12 text-primary/35" strokeWidth={1.25} />
                          <span className="text-sm">{label}</span>
                          <span className="text-xs">Chưa có ảnh được cấp quyền truy cập</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Tài liệu chứng minh mục đích vay */}
          <Card className="border-border/80">
            <CardHeader className="border-b border-border/60 px-4 py-3">
              <CardTitle className="text-base flex items-center gap-2">
                <FileCheck className="h-4 w-4 text-primary" />
                Tài liệu chứng minh mục đích vay ({detail.supportingDocuments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {detail.supportingDocuments.length ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {detail.supportingDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground" title={doc.originalFileName}>
                          {doc.originalFileName}
                        </p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {formatFileSize(doc.sizeBytes)} · {formatDate(doc.uploadedAt)}
                        </p>
                      </div>
                      {doc.viewUrl ? (
                        <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 px-3 text-sm">
                          <a href={doc.viewUrl} target="_blank" rel="noreferrer">
                            <Eye className="h-3 w-3" />
                            Xem
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground py-2">
                  Người vay chưa tải lên tài liệu bổ sung chứng minh mục đích vay.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: ĐÁNH GIÁ RỦI RO AI & BLOCKCHAIN */}
      {activeTab === "ai" ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Kết quả chấm điểm AI */}
            <Card className="border-border/80">
              <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <BrainCircuit className="h-4 w-4 text-primary" />
                  Mô hình Trí tuệ Nhân tạo chấm điểm
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  {detail.aiAssessment.scoringStatus === "COMPLETED" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      disabled={aiNotePending || aiPending}
                      onClick={() => void regenerateAiNote()}
                    >
                      {aiNotePending ? "Đang tạo khuyến nghị..." : "Tạo lại khuyến nghị AI"}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs"
                    disabled={aiPending}
                    onClick={() => void requestAiAssessment()}
                  >
                    {aiActionLabel(detail, t)}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                {detail.aiAssessment.scoringStatus === "COMPLETED" ? (
                  <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Metric label="Mức rủi ro" value={<Badge className={riskClass(detail.aiAssessment.riskLevel)} variant="outline">{enumLabel(detail.aiAssessment.riskLevel, t)}</Badge>} />
                      <Metric label="Xác suất vỡ nợ (PD)" value={formatProbability(detail.aiAssessment.probabilityOfDefault)} emphasis />
                      <Metric label="Điểm rủi ro AI" value={valueOrDash(detail.aiAssessment.score)} emphasis />
                    </div>

                    <div className="space-y-1.5 rounded-md border border-border/70 bg-muted/20 p-3 text-sm">
                      {detail.aiAssessment.modelVersion === "xgboost-credit-risk-v1" &&
                        detail.aiAssessment.riskLevel === "HIGH" &&
                        detail.aiAssessment.probabilityOfDefault != null &&
                        detail.aiAssessment.probabilityOfDefault >= 0.25 && (
                          <>
                            <p className="font-semibold text-foreground">Vì sao được xếp rủi ro cao?</p>
                            <p className="text-muted-foreground">
                              Xác suất vỡ nợ dự báo là {formatProbability(detail.aiAssessment.probabilityOfDefault)}. Mô hình xếp mức Cao từ 25% trở lên.
                            </p>
                          </>
                        )}
                      {isDefaultAiRecommendation(detail.aiAssessment.recommendation) ? (
                        <p className="text-muted-foreground">Kết quả hiện tại chưa cho biết yếu tố nào đóng góp nhiều nhất vào dự báo của hồ sơ này.</p>
                      ) : null}
                      <p className="font-semibold text-foreground">Gợi ý kiểm tra hồ sơ</p>
                      <p className="text-muted-foreground leading-relaxed">
                        {formatAiRecommendation(detail.aiAssessment, t)}
                      </p>
                      <div className="border-t border-border/50 pt-1.5 text-muted-foreground flex justify-between">
                        <span>Phiên bản mô hình: {detail.aiAssessment.modelVersion ?? "v1.0"}</span>
                        <span>Thời điểm chấm: {formatDate(detail.aiAssessment.scoredAt)}</span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border border-border/70 bg-muted/20 p-4">
                    <BrainCircuit className="h-6 w-6 text-primary shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium text-foreground">{aiStateMessage(detail, t)}</p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Hệ thống tự động phân tích dữ liệu eKYC, thu nhập và lịch sử tín dụng khi hồ sơ được nộp.
                      </p>
                    </div>
                  </div>
                )}

                {/* Các biến số thiếu hoặc cần lưu ý */}
                {detail.aiAssessment.missingInputs && detail.aiAssessment.missingInputs.length > 0 ? (
                  <div className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                    <p className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Một số dữ liệu đầu vào chưa đầy đủ:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5">
                      {detail.aiAssessment.missingInputs.map((item, idx) => (
                        <li key={idx}>
                          {item.label} (Nguồn: {item.source})
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <BlockchainEvidenceCard blockchain={detail.blockchain} t={t} />
          </div>
        </div>
      ) : null}

      {/* TAB 4: KẾ HOẠCH TRẢ NỢ & LỊCH SỬ THU NỢ */}
      {activeTab === "schedule" ? (
        <div className="space-y-4">
          {/* Tóm tắt trả nợ */}
          {detail.repaymentSummary ? (
            <Card className="border-border/80">
              <CardHeader className="border-b border-border/60 px-4 py-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Coins className="h-4 w-4 text-primary" />
                  Tóm tắt tình trạng trả nợ (Từ hệ thống lõi Fineract)
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                  <Metric label="Hình thức trả nợ" value={displayText(detail.repaymentSummary.repaymentType)} />
                  <Metric label="Gốc đã thanh toán" value={formatMoney(detail.repaymentSummary.principalPaid, detail.acceptedTerms.currency ?? "đ")} />
                  <Metric label="Lãi đã thanh toán" value={formatMoney(detail.repaymentSummary.interestPaid, detail.acceptedTerms.currency ?? "đ")} />
                  <Metric label="Dư nợ còn lại" value={formatMoney(detail.repaymentSummary.remainingTotal, detail.acceptedTerms.currency ?? "đ")} emphasis />
                  <Metric label="Tổng nghĩa vụ hoàn trả" value={formatMoney(detail.repaymentSummary.totalRepayment, detail.acceptedTerms.currency ?? "đ")} emphasis />
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Bảng chi tiết từng kỳ trả nợ */}
          <Card className="border-border/80 overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 px-4 py-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                Lịch biểu các kỳ thanh toán
              </CardTitle>
              {detail.repaymentPreview?.installments?.length ? (
                <span className="text-sm text-muted-foreground">
                  Tổng cộng {detail.repaymentPreview.installments.length} kỳ
                </span>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              {detail.repaymentPreview?.installments?.length ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-16 text-center">Kỳ #</TableHead>
                        <TableHead>Ngày đến hạn</TableHead>
                        <TableHead className="text-right">Tiền gốc</TableHead>
                        <TableHead className="text-right">Tiền lãi</TableHead>
                        <TableHead className="text-right">Tổng phải trả</TableHead>
                        <TableHead className="text-center">Trạng thái kỳ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.repaymentPreview.installments.map((inst) => (
                        <TableRow key={inst.installmentNumber}>
                          <TableCell className="text-center font-mono text-xs font-medium text-muted-foreground tabular-nums">
                            {inst.installmentNumber}
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-medium text-foreground">
                            {formatDate(inst.dueDate)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums text-foreground">
                            {formatMoney(inst.principal, detail.acceptedTerms.currency ?? "đ")}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums text-foreground">
                            {formatMoney(inst.interest, detail.acceptedTerms.currency ?? "đ")}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-bold tabular-nums text-foreground">
                            {formatMoney(inst.total, detail.acceptedTerms.currency ?? "đ")}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-center">
                            <Badge variant="outline" className="border-border text-muted-foreground">
                              {isSettled ? "Đã thanh toán" : "Theo lịch"}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="hover:bg-transparent">
                        <TableHead scope="row" colSpan={2} className="font-semibold text-foreground">
                          {t("detail.scheduleTotal")}
                        </TableHead>
                        <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                          {formatMoney(scheduleTotals.principal.toFixed(2), detail.acceptedTerms.currency ?? "đ")}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">
                          {formatMoney(scheduleTotals.interest.toFixed(2), detail.acceptedTerms.currency ?? "đ")}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-bold tabular-nums">
                          {formatMoney(scheduleTotals.payable.toFixed(2), detail.acceptedTerms.currency ?? "đ")}
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              ) : (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  Chưa có lịch trả nợ xem trước từ hệ thống lõi Fineract.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Khả năng vay hiện tại */}
          <BorrowingCapacityCard capacity={detail.capacity} />
        </div>
      ) : null}

      {activeTab === "activity" ? (
        <div className="space-y-4">
          {/* Dòng thời gian Timeline */}
          <Card className="border-border/80">
            <CardHeader className="border-b border-border/60 px-4 py-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                {t("signing.timeline", { count: timeline.length })}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {timeline.length ? (
                <ol className="relative border-l border-border/70 ml-3 space-y-4">
                  {timeline.map((entry, idx) => (
                    <li className="ml-4" key={`${entry.event}-${idx}`}>
                      <span className="absolute -left-2 mt-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary/20 text-primary ring-4 ring-card">
                        <TimelineIcon event={entry.event} />
                      </span>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">
                          {t.has(`timeline.${entry.event}`) ? t(`timeline.${entry.event}`, { name: entry.name ?? "—" }) : humanize(entry.event)}
                        </p>
                        <time className="text-sm text-muted-foreground">{formatDate(entry.occurredAt)}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState message={t("detail.noTimeline")} />
              )}
            </CardContent>
          </Card>

        </div>
      ) : null}

      {/* 6. MODALS FOR ACTIONS */}

      {/* Modal Duyệt khoản vay */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogTitle>{t("actions.approve")}</DialogTitle>
          <DialogDescription className="mt-1 text-xs text-muted-foreground">
            {t("actions.approveDescription")}
          </DialogDescription>
          {detail.aiAssessment.scoringStatus !== "COMPLETED" ? (
            <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 dark:text-amber-400">
              {t("detail.aiDecisionWarning")}
            </p>
          ) : null}
          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("detail.borrower")}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-foreground">{detail.borrower.fullName}</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5 rounded-md border border-border/60 bg-muted/30 p-2.5">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("detail.principal")}</p>
                  <p className="text-sm font-bold text-foreground">{principalFormatted}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground uppercase">Kỳ hạn</p>
                  <p className="text-sm font-bold text-foreground">{detail.acceptedTerms.termMonths} tháng</p>
                </div>
              </div>
            </div>
            <p className="text-[11px] italic text-muted-foreground pt-0.5">{t("approvalModal.auditWarning")}</p>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{t("actions.cancel")}</Button>
            </DialogClose>
            <Button disabled={pending} onClick={() => void decide("approve")}>
              {t("actions.approve")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Từ chối khoản vay */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogTitle>{t("actions.reject")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("actions.rejectDescription")}
          </DialogDescription>
          {detail.aiAssessment.scoringStatus !== "COMPLETED" ? (
            <p className="mt-4 rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
              {t("detail.aiDecisionWarning")}
            </p>
          ) : null}
          <Textarea
            className="mt-4"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t("actions.reasonPlaceholder")}
            minLength={5}
            maxLength={1000}
          />
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{t("actions.cancel")}</Button>
            </DialogClose>
            <Button
              disabled={pending || reason.trim().length < 5}
              onClick={() => void decide("reject")}
              variant="destructive"
            >
              {t("actions.confirmReject")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Mở gọi vốn */}
      <Dialog open={fundingOpen} onOpenChange={setFundingOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>{t("actions.openFunding")}</DialogTitle>
          <DialogDescription className="mt-1 text-sm text-muted-foreground">
            {t("actions.openFundingDescription")}
          </DialogDescription>
          <div className="mt-4 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{t("actions.cancel")}</Button>
            </DialogClose>
            <Button disabled={fundingPending} onClick={() => void confirmOpenFunding()}>
              <Rocket className="h-4 w-4 mr-1.5" />
              {t("actions.confirmOpenFunding")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Thử lại giải ngân */}
      <Dialog
        open={Boolean(disbursementAction)}
        onOpenChange={(open) => {
          if (!open) {
            setDisbursementAction(null);
            setDisbursementReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogTitle>{t("actions.confirmRetryDisbursement")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("actions.disbursementRetryDescription")}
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
            <DialogClose asChild>
              <Button variant="outline">{t("actions.cancel")}</Button>
            </DialogClose>
            <Button
              disabled={disbursementPending || disbursementReason.trim().length < 5}
              onClick={() => void confirmDisbursement()}
            >
              {disbursementPending ? t("values.processing") : t("actions.retryDisbursement")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Xem ảnh tài liệu eKYC */}
      <Dialog
        open={Boolean(canViewIdentityImages && previewDocument)}
        onOpenChange={(open) => {
          if (!open) setPreviewDocument(null);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
          <DialogTitle>{previewDocument ? documentSideLabel(previewDocument.side) : t("detail.ekyc")}</DialogTitle>
          {previewDocument ? (
            <img
              alt={t("detail.documentPreview", { side: documentSideLabel(previewDocument.side) })}
              className="mt-4 max-h-[calc(100dvh-8rem)] w-full rounded-md object-contain"
              src={previewDocument.url}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
