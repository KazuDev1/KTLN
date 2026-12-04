"use client";
import { loanStatusLabel, formatMoney } from "@/lib/business-format";
import { CREDIT_RATINGS } from "@/lib/credit-ratings";
import { formatDate } from "@/lib/business-format";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useEffect, useState, useMemo } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { appToast } from "@/lib/toast";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { ViDecimalInput, VndInput } from "@/components/ui/localized-number-input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { ImportExcelButton } from "@/components/toolbar/filter-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import {
  getLoanReviews,
  getLoanReviewSummary,
  getLoanRiskSettings,
  saveLoanRiskSettings,
  retryLoanDisbursement,
  type LoanReviewQuery,
} from "../services/loan-review-api";
import type { LoanReviewItem, LoanReviewListResponse, LoanReviewSummary } from "../types";
import { formatProbability, formatProductName } from "../loan-formatters";
import { cn } from "@/lib/utils";
import { financialActionErrorMessage } from "@/lib/financial-action-error";

const canonicalRoute = "/loan-applications";
const portfolioStatuses = new Set<string>([
  "FUNDING", "FUNDED", "ACTIVE", "RESCHEDULED", "OVERDUE", "REPAID", "SETTLED", "CLOSED",
]);
const LOAN_STATUS_OPTIONS = [
  "PENDING_SIGNATURE",
  "SUBMITTED",
  "FUNDING",
  "FUNDED",
  "ACTIVE",
  "RESCHEDULED",
  "OVERDUE",
  "REPAID",
  "REJECTED",
  "CANCELLED",
  // Legacy values remain available for old records.
  "DRAFT",
  "CREDIT_ASSESSMENT",
  "APPROVED",
  "SETTLED",
  "CLOSED",
] as const;
const REVIEW_SCOPE_OPTIONS = ["ALL", "NEEDS_REVIEW", "AUTO", "ASSISTED", "MANUAL"] as const;
const LOAN_TABLE_COLUMNS = [
  "loan",
  "product",
  "borrower",
  "amount",
  "term",
  "risk",
  "defaultProbability",
  "credit",
  "decisionMode",
  "disbursement",
  "status",
  "submitted",
] as const;
type LoanTableColumn = (typeof LOAN_TABLE_COLUMNS)[number];

const dateValue = formatDate;

function statusClass(status: string) {
  if (status === "FUNDING")
    return "border-info/30 bg-info/10 text-info font-semibold";
  if (status === "FUNDED" || status === "ACTIVE" || status === "APPROVED")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "FINALIZING_AGREEMENT" || status === "DISBURSING")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "DISBURSEMENT_FAILED" || status === "RECONCILIATION_REQUIRED")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "OVERDUE" || status === "REJECTED" || status === "CANCELLED")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "PENDING_SIGNATURE" || status === "CREDIT_ASSESSMENT" || status === "SUBMITTED")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

function riskClass(risk: string | null) {
  if (risk === "LOW")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (risk === "MEDIUM")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (risk === "HIGH" || risk === "CRITICAL")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

const enumTranslationKeys: Record<string, string> = {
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
  APPROVED: "values.approved",
  AUTO_APPROVED: "values.autoApproved",
  MANUALLY_APPROVED: "values.manuallyApproved",
  PROCESSING: "values.processing",
  COMPLETED: "values.completed",
  FAILED: "values.failed",
  RECONCILIATION_REQUIRED: "values.reconciliationRequired",
  AUTO: "values.auto",
  ASSISTED: "values.assisted",
  MANUAL: "values.manual",
  PENDING: "values.pending",
  PENDING_SIGNATURE: "values.pendingSignature",
  SUBMITTED: "values.submitted",
  UNDER_REVIEW: "values.underReview",
  NOT_STARTED: "values.notStarted",
  REJECTED: "values.rejected",
};

function humanize(value: string) {
  return value
    .replace(/[._]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function enumLabel(value: string | null | undefined, t: (key: string) => string) {
  if (!value) return "—";
  const key = enumTranslationKeys[value];
  return key ? t(key) : humanize(value);
}

function TableSkeleton() {
  return (
    <Card className="flex-1 min-h-0 flex flex-col overflow-hidden border shadow-xs">
      <div className="space-y-3 p-4">
        {Array.from({ length: 10 }).map((_, index) => (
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

function exportLoanReviewsToExcel(items: LoanReviewItem[], t: (key: string) => string) {
  if (!items || !items.length) {
    appToast.error({ title: "Không có dữ liệu để xuất Excel" });
    return;
  }

  exportToExcel(
    `danh_sach_ho_so_vay_${new Date().toISOString().slice(0, 10)}`,
    ["STT", "Mã hồ sơ", "Người vay", "Sản phẩm vay", "Số tiền vay (VND)", "Kỳ hạn (Tháng)", "Mức rủi ro AI", "Xác suất vỡ nợ", "Điểm rủi ro AI", "Điểm tín dụng", "Hạng tín dụng", "Trạng thái hồ sơ", "Ngày nộp"],
    items.map((item, index) => [
      index + 1,
      item.id,
      item.borrower?.fullName ?? "",
      formatProductName(item.product?.name, item.product?.id || item.loanProductId, t),
      item.amount ?? 0,
      item.termMonths ?? 0,
      item.aiRiskLevel ?? "",
      formatProbability(item.aiProbabilityOfDefault),
      item.aiRiskScore ?? "",
      item.borrower?.creditScore ?? "",
      item.borrower?.creditRating ?? "",
      item.status ?? "",
      item.submittedAt ? formatDate(item.submittedAt) : "",
    ]),
  );

  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file danh_sach_ho_so_vay (${items.length} hồ sơ vay).`,
  });
}

export function LoanReviewList({ portfolio = false }: { portfolio?: boolean }) {
  const mutationLock = useRef(false);
  const [policyLoaded, setPolicyLoaded] = useState(false);
  const [policyAttempt, setPolicyAttempt] = useState(0);
  const [policyError, setPolicyError] = useState("");
  const router = useRouter();
  const t = useTranslations("loan-review");
  const { accessToken, user, hasPermission } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE")
  );
  const canManageLoanRisk = Boolean(
    user?.roles.includes("ADMIN") && user.permissions.includes("SYSTEM_CONFIG_MANAGE")
  );

  // This page is the complete lifecycle view; the review queue is a separate scope.
  const urlSearch = useSearchParams();
  const listRoute = portfolio ? "/loans" : canonicalRoute;
  const allStages = !portfolio && urlSearch.get("allStages") === "true";
  const query = useMemo<LoanReviewQuery>(() => {
    const result: LoanReviewQuery = { page: Math.max(1, Number(urlSearch.get("page")) || 1), limit: 10, reviewScope: "ALL" };
    if (!allStages) result.lifecycle = portfolio ? "PORTFOLIO" : "APPLICATION";
    for (const key of ["status", "reviewScope", "search", "aiRiskLevel", "creditRating", "fromDate", "toDate", "sortBy", "sortOrder", "repaymentStatus", "reviewReadyOnly", "overdueOnly", "servicingOverdueOnly", "upcomingDueOnly", "exactStatusOnly", "fundingDeadlineDays"] as const) {
      const value = urlSearch.get(key); if (value) Object.assign(result, { [key]: value });
    }
    const product = Number(urlSearch.get("loanProductId")); if (product > 0) result.loanProductId = product;
    return result;
  }, [allStages, portfolio, urlSearch]);
  const setQuery = useCallback((update: LoanReviewQuery | ((current: LoanReviewQuery) => LoanReviewQuery), includeAllStages = allStages) => {
    const next = typeof update === "function" ? update(query) : update;
    const params = new URLSearchParams(); for (const [key,value] of Object.entries(next)) if (value !== undefined && value !== "") params.set(key,String(value));
    params.delete("lifecycle");
    if (includeAllStages) params.set("allStages", "true");
    router.replace(`${listRoute}?${params}`);
  }, [allStages, listRoute, query, router]);
  const [draftSearch, setDraftSearch] = useState("");
  const [data, setData] = useState<LoanReviewListResponse | null>(null);
  const [summary, setSummary] = useState<LoanReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [autoApprovalThreshold, setAutoApprovalThreshold] = useState<number | null>(null);
  const [thresholdDraft, setThresholdDraft] = useState("");
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState(false);
  const [assistedReviewThreshold, setAssistedReviewThreshold] = useState<number | null>(null);
  const [maxAutoApprovalAmount, setMaxAutoApprovalAmount] = useState<number | null>(null);
  const [enabledDraft, setEnabledDraft] = useState(true);
  const [assistedThresholdDraft, setAssistedThresholdDraft] = useState("");
  const [maxAmountDraft, setMaxAmountDraft] = useState("");
  const [thresholdOpen, setThresholdOpen] = useState(false);
  const [thresholdSaving, setThresholdSaving] = useState(false);
  const [disbursementActionId, setDisbursementActionId] = useState<string | null>(null);
  const [disbursementReason, setDisbursementReason] = useState("");
  const [disbursementConfirmation, setDisbursementConfirmation] = useState<{
    item: LoanReviewItem;
    action: "retry";
  } | null>(null);
  const [visibleColumns, setVisibleColumns] = useState<LoanTableColumn[]>([
    "loan",
    "product",
    "borrower",
    "amount",
    "term",
    "risk",
    "defaultProbability",
    "credit",
    "status",
    "submitted",
  ]);

  useEffect(() => {
    if (!accessToken || !canManageLoanRisk) return;
    let cancelled = false;
    void getLoanRiskSettings(accessToken)
      .then((response) => {
        const percentage =
          Math.round(Number(response.value.autoApprovalThreshold) * 1000) / 10;
        if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) throw new Error("Dữ liệu chính sách không hợp lệ");
        if (!cancelled && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
          setAutoApprovalThreshold(percentage);
          setThresholdDraft(String(percentage));
        }
        if (!cancelled) {
          const enabled = response.value.autoApprovalEnabled !== false;
          const assisted = response.value.assistedReviewThreshold;
          const maxAmount = response.value.maxAutoApprovalAmount;
          setPolicyLoaded(true); setPolicyError("");
          setAutoApprovalEnabled(enabled);
          setEnabledDraft(enabled);
          setAssistedReviewThreshold(assisted == null ? null : Number(assisted) * 100);
          setAssistedThresholdDraft(assisted == null ? "" : String(Math.round(Number(assisted) * 1000) / 10));
          setMaxAutoApprovalAmount(maxAmount == null ? null : Number(maxAmount));
          setMaxAmountDraft(maxAmount == null ? "" : String(maxAmount));
        }
      })
      .catch(() => {
        if (!cancelled) { setPolicyLoaded(false); setPolicyError("Không tải được policy xét duyệt. Hãy thử lại trước khi lưu."); }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, canManageLoanRisk, policyAttempt]);

  const openThresholdDialog = () => {
    if (!policyLoaded) return;
    setThresholdDraft(autoApprovalThreshold == null ? "" : String(autoApprovalThreshold));
    setEnabledDraft(autoApprovalEnabled);
    setAssistedThresholdDraft(
      assistedReviewThreshold == null ? "" : String(assistedReviewThreshold),
    );
    setMaxAmountDraft(maxAutoApprovalAmount == null ? "" : String(maxAutoApprovalAmount));
    setThresholdOpen(true);
  };

  const saveThreshold = async () => {
    if (!accessToken || !canManageLoanRisk || !policyLoaded || mutationLock.current) return;
    const percentage = Number(thresholdDraft);
    const assistedPercentage = assistedThresholdDraft.trim() === ""
      ? null
      : Number(assistedThresholdDraft);
    const maxAmount = maxAmountDraft.trim() === "" ? null : Number(maxAmountDraft);
    if (
      thresholdDraft.trim() === "" ||
      !Number.isFinite(percentage) ||
      percentage < 0 ||
      percentage > 100 ||
      (assistedPercentage !== null &&
        (!Number.isFinite(assistedPercentage) ||
          assistedPercentage < percentage ||
          assistedPercentage > 100)) ||
      (maxAmount !== null && (!Number.isFinite(maxAmount) || maxAmount <= 0))
    ) {
      appToast.error({
        title: t("autoApproval.invalidTitle"),
        description: t("autoApproval.invalidDescription"),
      });
      return;
    }

    mutationLock.current = true;
    setThresholdSaving(true);
    try {
      const response = await saveLoanRiskSettings(accessToken!, {
        autoApprovalEnabled: enabledDraft,
        autoApprovalThreshold: percentage / 100,
        assistedReviewThreshold:
          assistedPercentage === null ? null : assistedPercentage / 100,
        maxAutoApprovalAmount: maxAmount,
      });
      setAutoApprovalThreshold(percentage);
      setAutoApprovalEnabled(enabledDraft);
      setAssistedReviewThreshold(assistedPercentage);
      setMaxAutoApprovalAmount(maxAmount);
      setThresholdOpen(false);
      await load();
      appToast.success({
        title: t("autoApproval.savedTitle"),
        description: t("autoApproval.savedDescription", {
          percentage,
          count: response.autoApprovedCount ?? 0,
        }),
      });
    } catch {
      appToast.error({
        title: t("autoApproval.saveErrorTitle"),
        description: t("autoApproval.saveErrorDescription"),
      });
    } finally {
      mutationLock.current = false;
      setThresholdSaving(false);
    }
  };

  const requestDisbursementAction = (
    item: LoanReviewItem,
    action: "retry",
  ) => {
    if (!accessToken || disbursementActionId || !hasPermission("DISBURSEMENT_RETRY")) return;
    setDisbursementReason("");
    setDisbursementConfirmation({ item, action });
  };

  const runDisbursementAction = async () => {
    if (!accessToken || !disbursementConfirmation || mutationLock.current || disbursementActionId || !hasPermission("DISBURSEMENT_RETRY")) return;
    const { item } = disbursementConfirmation;
    const reason = disbursementReason.trim();
    if (reason.length < 5) return;
    mutationLock.current = true;
    setDisbursementActionId(item.id);
    try {
      await retryLoanDisbursement(accessToken, item.id, reason);
      appToast.success({
        title: t("actions.successRetryDisbursement"),
      });
      await load();
    } catch (error) {
      appToast.error({
        title: t("actions.disbursementFailure"),
        description: financialActionErrorMessage(
          error,
          "Không thể thực hiện thao tác giải ngân. Vui lòng kiểm tra trạng thái khoản vay.",
        ),
      });
      await load();
    } finally {
      mutationLock.current = false;
      setDisbursementActionId(null);
      setDisbursementConfirmation(null);
      setDisbursementReason("");
    }
  };

  const toggleColumn = (column: LoanTableColumn) => {
    setVisibleColumns((current) =>
      current.includes(column)
        ? current.filter((item) => item !== column)
        : [...current, column],
    );
  };

  const renderColumnCell = (column: LoanTableColumn, item: LoanReviewItem) => {
    switch (column) {
      case "loan":
        return (
          <TableCell className="font-mono text-xs text-muted-foreground" key={column}>
            <span className="inline-block max-w-[140px] truncate align-middle font-medium text-foreground/80" title={item.id}>
              {item.referenceCode ?? item.id}
            </span>
          </TableCell>
        );
      case "product":
        return (
          <TableCell className="max-w-[200px]" key={column}>
            <p className="truncate text-sm font-medium text-foreground" title={formatProductName(item.product.name, item.loanProductId, t)}>
              {formatProductName(item.product.name, item.loanProductId, t)}
            </p>
            <p className="text-xs text-muted-foreground">#{item.loanProductId}</p>
          </TableCell>
        );
      case "borrower":
        return (
          <TableCell className="min-w-[140px]" key={column}>
            <div className="text-sm font-medium text-foreground">{item.borrower.fullName}</div>
            <div className="text-xs text-muted-foreground">eKYC {item.borrower.ekycStatus ? enumLabel(item.borrower.ekycStatus, t) : "—"}</div>
          </TableCell>
        );
      case "amount":
        return <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground" key={column}>{formatMoney(item.amount, item.currency ?? "VND")}</TableCell>;
      case "term":
        return <TableCell className="whitespace-nowrap text-foreground tabular-nums" key={column}>{t("termMonths", { count: item.termMonths })}</TableCell>;
      case "risk":
        return (
          <TableCell className="whitespace-nowrap" key={column}>
            <Badge className={cn(riskClass(item.aiRiskLevel), "whitespace-nowrap")} variant="outline">
              {enumLabel(item.aiRiskLevel ?? item.aiScoringStatus, t)}
            </Badge>
          </TableCell>
        );
      case "defaultProbability":
        return <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground" key={column}>{formatProbability(item.aiProbabilityOfDefault)}</TableCell>;
      case "credit":
        return (
          <TableCell className="whitespace-nowrap tabular-nums" key={column}>
            <span className="font-semibold text-foreground">{item.borrower.creditScore ?? "—"}</span>
            <span className="font-medium text-muted-foreground"> · {enumLabel(item.borrower.creditRating, t)}</span>
          </TableCell>
        );
      case "decisionMode":
        return (
          <TableCell className="whitespace-nowrap" key={column}>
            <Badge className="border-border bg-muted text-muted-foreground" variant="outline">{enumLabel(item.decisionMode, t)}</Badge>
          </TableCell>
        );
      case "disbursement":
        return (
          <TableCell className="min-w-[170px] whitespace-nowrap" key={column}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={cn(statusClass(item.disbursement?.operationalStatus ?? ""), "text-xs")} variant="outline">
                {enumLabel(item.disbursement?.operationalStatus ?? item.status, t)}
              </Badge>
            </div>
          </TableCell>
        );
      case "status":
        return (
          <TableCell className="whitespace-nowrap" key={column}>
            <Badge className={cn(statusClass(item.status), "whitespace-nowrap")} variant="outline">{loanStatusLabel(item.status, item.cancellationReason)}</Badge>
          </TableCell>
        );
      case "submitted":
        return <TableCell className="whitespace-nowrap text-xs text-muted-foreground" key={column}>{dateValue(item.submittedAt)}</TableCell>;
    }
  };

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true);
    setError("");
    try {
      const [reviews, totals] = await Promise.all([
        getLoanReviews(accessToken, query),
        getLoanReviewSummary(accessToken),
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
    void Promise.resolve().then(load);
  }, [load]);

  const updateFilter = (key: keyof LoanReviewQuery, value: string) => {
    setQuery((current) => {
      const newQuery = { ...current, [key]: value || undefined, page: 1 };
      if (key === "status") newQuery.exactStatusOnly = undefined;

      if (key === "fromDate" || key === "toDate") {
        if (newQuery.fromDate && newQuery.toDate && newQuery.fromDate > newQuery.toDate) {
          if (key === "fromDate") newQuery.toDate = undefined;
          if (key === "toDate") newQuery.fromDate = undefined;
        }
      }
      return newQuery;
    });
  };

  const applySummaryFilter = (status?: string, reviewScope: LoanReviewQuery["reviewScope"] = "ALL") => {
    setQuery((current) => ({
      ...current,
      status: status || undefined,
      reviewScope,
      page: 1,
    }), allStages || (!portfolio && Boolean(status && portfolioStatuses.has(status))));
  };

  if (!canReview) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  const totalAllLoans = !summary
    ? null
    : typeof summary.total === "number"
      ? summary.total
      : Object.entries(summary)
          .filter(([key]) => key !== "needsHumanReview" && key !== "total")
          .reduce((acc, [, val]) => acc + (typeof val === "number" ? val : 0), 0);

  const summaryCards = [
    {
      key: "total" as const,
      label: portfolio ? "Tổng khoản vay" : "Tổng hồ sơ vay",
      icon: FileText,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
      numClass: "text-foreground",
      onClick: () => setQuery({ page: 1, limit: query.limit ?? 10, reviewScope: "ALL" }, true),
    },
    {
      key: "needsHumanReview" as const,
      icon: ClipboardCheck,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter(undefined, "NEEDS_REVIEW"),
    },
    {
      key: "FUNDING" as const,
      icon: TrendingUp,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("FUNDING"),
    },
    {
      key: "FUNDED" as const,
      icon: CheckCircle2,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("FUNDED"),
    },
    {
      key: "ACTIVE" as const,
      icon: Activity,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("ACTIVE"),
    },
    {
      key: "OVERDUE" as const,
      icon: AlertTriangle,
      cardClass: "",
      iconClass: "text-destructive",
      iconBgClass: "rounded-lg border border-destructive/30 bg-destructive/10 p-2",
      numClass: "text-destructive",
      onClick: () => applySummaryFilter("OVERDUE"),
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader title={portfolio ? "Khoản vay" : t("title")} description={t("description")} />
      {policyError && <p role="alert">{policyError} <Button variant="outline" onClick={() => setPolicyAttempt((attempt) => attempt + 1)}>Thử lại</Button></p>}
      {query.upcomingDueOnly === "true" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/20 bg-primary/[0.03] px-3 py-2 text-sm">
          <span className="text-foreground">Đang lọc kỳ thanh toán đến hạn trong 3 ngày tới, gồm hôm nay.</span>
          <Button size="sm" variant="outline" onClick={() => updateFilter("upcomingDueOnly", "")}>Bỏ bộ lọc</Button>
        </div>
      )}
      {query.servicingOverdueOnly === "true" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/20 bg-destructive/[0.03] px-3 py-2 text-sm">
          <span className="text-foreground">Đang lọc khoản vay quá hạn theo snapshot lịch trả Fineract còn hiệu lực.</span>
          <Button size="sm" variant="outline" onClick={() => updateFilter("servicingOverdueOnly", "")}>Bỏ bộ lọc</Button>
        </div>
      )}
      <section
        className="shrink-0 grid gap-3.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-5"
        aria-label={t("summary.title")}
      >
        {summaryCards.filter(({ key }) => portfolio ? key !== "needsHumanReview" : key !== "OVERDUE").map((card) => {
          const { key, icon: Icon, cardClass, iconClass, iconBgClass, numClass, onClick } = card;
          const cardLabel = "label" in card && card.label ? card.label : t(`summary.${key}`);
          const rawValue = key === "total" ? totalAllLoans : summary?.[key];
          return (
            <SummaryCard key={key} label={cardLabel} className={cardClass} onClick={onClick}>
              <div className="flex items-center justify-between">
                <strong className={cn("text-2xl md:text-3xl font-bold tracking-tight tabular-nums", numClass)}>
                  {loading || rawValue == null ? "—" : rawValue.toLocaleString("vi-VN")}
                </strong>
                <div className={iconBgClass}>
                  <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
                </div>
              </div>
            </SummaryCard>
          );
        })}
      </section>

      <Card className="shrink-0">
        <CardContent className="p-4">
          <form onSubmit={(e) => { e.preventDefault(); updateFilter("search", draftSearch); }}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9 w-full"
                  value={draftSearch}
                  onChange={(event) => setDraftSearch(event.target.value)}
                  placeholder={t("filters.search")}
                />
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.reviewScope ?? "ALL"} onValueChange={(value) => updateFilter("reviewScope", value === "ALL" ? "ALL" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allReviewScopes")} />
                  </SelectTrigger>
                  <SelectContent>
                    {REVIEW_SCOPE_OPTIONS.map((scope) => (
                      <SelectItem key={scope} value={scope}>
                        {t(`filters.reviewScopes.${scope}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.status ?? "all"} onValueChange={(value) => updateFilter("status", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allStatuses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
                    {LOAN_STATUS_OPTIONS.filter((status) => allStages || status === "CANCELLED" || portfolioStatuses.has(status) === portfolio).map((status) => (
                      <SelectItem key={status} value={status}>
                        {t(`status.${status}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.loanProductId?.toString() ?? "all"} onValueChange={(value) => updateFilter("loanProductId", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allProducts")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allProducts")}</SelectItem>
                    {(data?.productOptions ?? []).map((product) => (
                      <SelectItem key={product.id} value={product.id.toString()}>
                        {formatProductName(product.name, product.id, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.aiRiskLevel ?? "all"} onValueChange={(value) => updateFilter("aiRiskLevel", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allRisks")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allRisks")}</SelectItem>
                    {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((risk) => (
                      <SelectItem key={risk} value={risk}>
                        {enumLabel(risk, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-[180px] grow sm:grow-0 shrink-0">
                <Select value={query.creditRating ?? "all"} onValueChange={(value) => updateFilter("creditRating", value === "all" ? "" : value)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allRatings")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allRatings")}</SelectItem>
                    {CREDIT_RATINGS.map((rating) => (
                      <SelectItem key={rating} value={rating}>
                        {enumLabel(rating, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5 border-t border-border pt-2.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.fromDate")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.fromDate ?? ""} onChange={(value) => updateFilter("fromDate", value)} />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.toDate")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.toDate ?? ""} onChange={(value) => updateFilter("toDate", value)} />
              </div>
              <Button size="sm" variant="outline" type="submit">
                {t("filters.apply")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => {
                  setDraftSearch("");
                  setQuery({ page: 1, limit: 10, reviewScope: "ALL" });
                }}
              >
                {t("filters.reset")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={loading}
                onClick={() => void load()}
                className="gap-1.5"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                {t("actions.refresh")}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" type="button" className="gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {t("actions.selectColumns")}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                  <DropdownMenuLabel>{t("actions.selectColumns")}</DropdownMenuLabel>
                  {LOAN_TABLE_COLUMNS.map((column) => (
                    <DropdownMenuItem
                      key={column}
                      onSelect={(event) => {
                        event.preventDefault();
                        toggleColumn(column);
                      }}
                    >
                      <span className="flex h-4 w-4 items-center justify-center rounded border border-border">
                        {visibleColumns.includes(column) ? <Check className="h-3 w-3 text-primary" /> : null}
                      </span>
                      <span>{t(`columns.${column}`)}</span>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setVisibleColumns([...LOAN_TABLE_COLUMNS])}>
                    {t("actions.showAllColumns")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {canManageLoanRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={!policyLoaded || thresholdSaving}
                  onClick={openThresholdDialog}
                  className="gap-1.5"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {autoApprovalThreshold == null
                    ? t("actions.autoApprovalSettings")
                    : t("actions.autoApprovalThreshold", { percentage: autoApprovalThreshold })}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={loading || !data?.items.length}
                onClick={() => exportLoanReviewsToExcel(data?.items ?? [], t)}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                {t("actions.exportExcel")}
              </Button>
              <ImportExcelButton
                entityLabel={t("title")}
                sampleRow={["LN-2026-0001", "Nguyễn Văn A", "Vay tiêu dùng P2P", 50000000, 12, "LOW", 85, 700, "GOOD", "SUBMITTED", "23/08/2026"]}
                templateFilename="mau_import_ho_so_vay"
                templateHeaders={["Mã hồ sơ", "Người vay", "Sản phẩm vay", "Số tiền vay (VND)", "Kỳ hạn (Tháng)", "Mức rủi ro AI", "Điểm rủi ro AI", "Điểm tín dụng", "Hạng tín dụng", "Trạng thái hồ sơ", "Ngày nộp"]}
                templateSheet="Hồ sơ vay"
              />
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : !data?.items.length ? (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 items-center justify-center p-8"><EmptyState message={t("empty")} /></div>
          </Card>
        ) : (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
              <Table className="min-w-[1280px]">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-12 text-center">STT</TableHead>
                    {LOAN_TABLE_COLUMNS.filter((column) => visibleColumns.includes(column)).map((column) => (
                      <TableHead
                        className={cn(
                          (column === "amount" || column === "defaultProbability") && "text-right",
                        )}
                        key={column}
                      >
                        {t(`columns.${column}`)}
                      </TableHead>
                    ))}
                    <TableHead className="sticky right-0 z-20 bg-card text-right">
                      {t("columns.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item, index) => (
                    <TableRow
                      key={item.id}
                      onClick={() => router.push(`${listRoute}/${encodeURIComponent(item.id)}`)}
                      className="group cursor-pointer"
                    >
                      <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">{((query.page ?? 1) - 1) * (query.limit ?? 10) + index + 1}</TableCell>
                      {LOAN_TABLE_COLUMNS
                        .filter((column) => visibleColumns.includes(column))
                        .map((column) => renderColumnCell(column, item))}
                      <TableCell className="sticky right-0 whitespace-nowrap bg-card text-right group-hover:bg-muted/40" onClick={(event) => event.stopPropagation()}>
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          {hasPermission("DISBURSEMENT_RETRY") && item.disbursement?.canRetry ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  aria-label={t("actions.retryDisbursement")}
                                  size="icon"
                                  variant="outline"
                                  className="size-8"
                                  disabled={Boolean(disbursementActionId)}
                                  onClick={() => requestDisbursementAction(item, "retry")}
                                >
                                  <RefreshCw className="size-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>{t("actions.retryDisbursement")}</TooltipContent>
                            </Tooltip>
                          ) : null}
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 px-3 text-xs font-medium"
                          >
                            <Link
                              href={`${listRoute}/${encodeURIComponent(item.id)}`}
                              className="inline-flex items-center gap-1.5"
                            >
                              {t("actions.view")}
                              <Eye className="size-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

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

                {getPaginationPages(data.page, Math.max(1, data.totalPages)).map((pageItem, idx) =>
                  typeof pageItem === "number" ? (
                    <Button
                      key={pageItem}
                      size="sm"
                      variant={pageItem === data.page ? "default" : "outline"}
                      onClick={() => setQuery((current) => ({ ...current, page: pageItem }))}
                      className={cn(
                        "h-8 min-w-8 px-2 text-xs font-medium",
                        pageItem === data.page
                          ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                          : "hover:bg-muted"
                      )}
                    >
                      {pageItem}
                    </Button>
                  ) : (
                    <span key={`ellipsis-${idx}`} className="px-1 text-xs text-muted-foreground select-none">
                      ...
                    </span>
                  )
                )}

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

      <Dialog
        open={Boolean(disbursementConfirmation)}
        onOpenChange={(open) => {
          if (!open && !disbursementActionId) setDisbursementConfirmation(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {disbursementConfirmation ? (
            <>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ClipboardCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <DialogTitle>
                    {t("actions.confirmRetryDisbursement")}
                  </DialogTitle>
                  <DialogDescription className="text-sm text-muted-foreground">
                    {t("actions.disbursementRetryDescription")}
                  </DialogDescription>
                </div>
              </div>
              <div className="mt-5 grid gap-3 rounded-lg border border-border/70 bg-muted/30 p-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{t("columns.loan")}</p>
                  <p className="mt-1 truncate text-sm font-medium" title={disbursementConfirmation.item.id}>
                    {disbursementConfirmation.item.referenceCode ?? disbursementConfirmation.item.id}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{t("columns.amount")}</p>
                  <p className="mt-1 text-sm font-semibold">
                    {formatMoney(disbursementConfirmation.item.amount, disbursementConfirmation.item.currency ?? "VND")}
                  </p>
                </div>
              </div>
              <div className="mt-5 space-y-2">
                <label className="text-sm font-medium" htmlFor="loan-list-disbursement-reason">
                  {t("actions.financialActionReasonLabel")}
                </label>
                <Textarea
                  id="loan-list-disbursement-reason"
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
                <Button
                  variant="outline"
                  disabled={Boolean(disbursementActionId)}
                  onClick={() => setDisbursementConfirmation(null)}
                >
                  {t("actions.cancel")}
                </Button>
                <Button
                  disabled={Boolean(disbursementActionId) || disbursementReason.trim().length < 5}
                  onClick={() => void runDisbursementAction()}
                >
                  {disbursementActionId ? t("values.processing") : t("actions.retryDisbursement")}
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {canManageLoanRisk ? (
        <Dialog open={thresholdOpen} onOpenChange={setThresholdOpen}>
          <DialogContent>
            <div className="space-y-1">
              <DialogTitle>{t("autoApproval.title")}</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                {t("autoApproval.description")}
              </DialogDescription>
            </div>
            <div className="space-y-2 py-4">
              <label className="flex items-center justify-between gap-4 rounded-lg border border-border/70 p-3 text-sm font-medium" htmlFor="auto-approval-enabled">
                <span>
                  {t("autoApproval.enabledLabel")}
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    {t("autoApproval.enabledHelper")}
                  </span>
                </span>
                <input
                  id="auto-approval-enabled"
                  type="checkbox"
                  checked={enabledDraft}
                  onChange={(event) => setEnabledDraft(event.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </label>
              <label className="text-sm font-medium" htmlFor="auto-approval-threshold">
                {t("autoApproval.fieldLabel")}
              </label>
              <div className="relative">
                <ViDecimalInput
                  id="auto-approval-threshold"
                  value={thresholdDraft.trim() === "" ? null : Number(thresholdDraft)}
                  onValueChange={(next) => setThresholdDraft(next == null ? "" : String(next))}
                  className="pr-10"
                  autoFocus
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                  %
                </span>
              </div>
              <label className="block space-y-2 text-sm font-medium" htmlFor="assisted-review-threshold">
                {t("autoApproval.assistedFieldLabel")}
                <div className="relative">
                  <ViDecimalInput
                    id="assisted-review-threshold"
                    value={assistedThresholdDraft.trim() === "" ? null : Number(assistedThresholdDraft)}
                    onValueChange={(next) => setAssistedThresholdDraft(next == null ? "" : String(next))}
                    placeholder={t("autoApproval.optional")}
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
                </div>
              </label>
              <label className="block space-y-2 text-sm font-medium" htmlFor="max-auto-approval-amount">
                {t("autoApproval.maxAmountFieldLabel")}
                <VndInput
                  id="max-auto-approval-amount"
                  value={maxAmountDraft.trim() === "" ? null : Number(maxAmountDraft)}
                  onValueChange={(next) => setMaxAmountDraft(next == null ? "" : String(next))}
                  placeholder={t("autoApproval.optional")}
                />
              </label>
              <p className="text-xs text-muted-foreground">{t("autoApproval.helper")}</p>
              <p className="text-xs text-muted-foreground">{t("autoApproval.assistedHelper")}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setThresholdOpen(false)} disabled={thresholdSaving}>
                {t("autoApproval.cancel")}
              </Button>
              <Button onClick={() => void saveThreshold()} disabled={thresholdSaving}>
                {thresholdSaving ? t("autoApproval.saving") : t("autoApproval.save")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </PageContainer>
  );
}
