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
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { ImportExcelButton } from "@/components/toolbar/filter-card";
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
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
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import {
  getLoanReviews,
  getLoanReviewSummary,
  retryLoanDisbursement,
  type LoanReviewQuery,
} from "../services/loan-review-api";
import type { LoanReviewItem, LoanReviewListResponse, LoanReviewSummary } from "../types";
import { formatProbability, formatProductName } from "../loan-formatters";
import { canRetryDisbursement, loanSigningState } from "../loan-signing";
import { getLoanStatusGroup, LOAN_STATUS_GROUP_OPTIONS, LOAN_STATUS_GROUPS, type LoanStatusGroup } from "../loan-status-group";
import { cn } from "@/lib/utils";
import { financialActionErrorMessage } from "@/lib/financial-action-error";

const listRoute = "/loans";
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
  if (status === "FUNDED" || status === "ACTIVE" || status === "COMPLETED")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "AWAITING_SIGNATURE" || status === "FINALIZING_AGREEMENT" || status === "DISBURSING" || status === "APPLICATION")
    return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "SIGNING_DECLINED" || status === "SIGNING_EXPIRED" || status === "DISBURSEMENT_FAILED" || status === "RECONCILIATION_REQUIRED" || status === "OVERDUE" || status === "STOPPED")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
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
  DISBURSEMENT_FAILED: "status.DISBURSEMENT_FAILED",
  DISBURSING: "status.DISBURSING",
  FINALIZING_AGREEMENT: "status.FINALIZING_AGREEMENT",
  RECONCILIATION_REQUIRED: "values.reconciliationRequired",
  AUTO: "values.auto",
  ASSISTED: "values.assisted",
  MANUAL: "values.manual",
  PENDING: "values.pending",
  APPLICATION: "status.APPLICATION",
  DRAFT: "values.draft",
  SIGNATURE: "values.signature",
  RECEIVED: "values.received",
  REVIEW: "values.underReview",
  STOPPED: "values.stopped",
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
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-10" key={index}>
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
      loanSigningState(item) ? t(`signing.${loanSigningState(item)}`) : item.status ?? "",
      item.submittedAt ? formatDate(item.submittedAt) : "",
    ]),
  );

  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file danh_sach_ho_so_vay (${items.length} hồ sơ vay).`,
  });
}

export function LoanReviewList() {
  const mutationLock = useRef(false);
  const router = useRouter();
  const t = useTranslations("loan-review");
  const { accessToken, user, hasPermission } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE")
  );
  // Unified lifecycle view covering applications through servicing/repayment.
  const urlSearch = useSearchParams();
  const query = useMemo<LoanReviewQuery>(() => {
    const result: LoanReviewQuery = { page: Math.max(1, Number(urlSearch.get("page")) || 1), limit: 10, reviewScope: "ALL" };
    for (const key of ["status", "statusGroup", "reviewScope", "search", "aiRiskLevel", "creditRating", "fromDate", "toDate", "sortBy", "sortOrder", "repaymentStatus", "reviewReadyOnly", "overdueOnly", "servicingOverdueOnly", "upcomingDueOnly", "exactStatusOnly", "fundingDeadlineDays"] as const) {
      const value = urlSearch.get(key); if (value) Object.assign(result, { [key]: value });
    }
    const product = Number(urlSearch.get("loanProductId")); if (product > 0) result.loanProductId = product;
    return result;
  }, [urlSearch]);
  const setQuery = useCallback((update: LoanReviewQuery | ((current: LoanReviewQuery) => LoanReviewQuery)) => {
    const next = typeof update === "function" ? update(query) : update;
    const params = new URLSearchParams(); for (const [key,value] of Object.entries(next)) if (value !== undefined && value !== "") params.set(key,String(value));
    params.delete("lifecycle");
    router.replace(`${listRoute}?${params}`);
  }, [query, router]);
  const [draftSearch, setDraftSearch] = useState("");
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [data, setData] = useState<LoanReviewListResponse | null>(null);
  const [summary, setSummary] = useState<LoanReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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

  const requestDisbursementAction = (
    item: LoanReviewItem,
    action: "retry",
  ) => {
    if (!accessToken || disbursementActionId || !hasPermission("DISBURSEMENT_RETRY") || !canRetryDisbursement(item)) return;
    setDisbursementReason("");
    setDisbursementConfirmation({ item, action });
  };

  const runDisbursementAction = async () => {
    if (!accessToken || !disbursementConfirmation || mutationLock.current || disbursementActionId || !hasPermission("DISBURSEMENT_RETRY")) return;
    const { item } = disbursementConfirmation;
    if (!canRetryDisbursement(item)) return;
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
      case "disbursement": {
        const signing = loanSigningState(item);
        return (
          <TableCell className="min-w-[170px] whitespace-nowrap" key={column}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge className={cn(statusClass(signing ?? item.disbursement?.operationalStatus ?? ""), "text-xs")} variant="outline">
                {signing ? t(`signing.${signing}`) : enumLabel(item.disbursement?.operationalStatus ?? item.status, t)}
              </Badge>
            </div>
          </TableCell>
        );
      }
      case "status": {
        const group = getLoanStatusGroup(item.status);
        const signing = loanSigningState(item);
        const disbursement = item.disbursement;
        const operation = disbursement?.operationalStatus;
        const displayOperation = item.status === "FUNDED" && operation && operation !== "FUNDED" ? operation : null;
        const showFailure = displayOperation === "DISBURSEMENT_FAILED" || displayOperation === "RECONCILIATION_REQUIRED";
        const failureCode = disbursement?.failureCode ?? disbursement?.orchestrationFailureCode;
        const detailLabel = displayOperation || signing === "AWAITING_SIGNATURE" ? t("detail.fullyFunded") : loanStatusLabel(item.status, item.cancellationReason, {
          applicationStep: item.applicationStep,
          decisionOutcome: item.decisionOutcome,
          fundingStartedAt: item.fundingStartedAt,
          rescheduleCount: item.rescheduleCount,
        });
        const label = signing ? t(`signing.${signing}`) : displayOperation ? enumLabel(displayOperation, t) : group ? t(`statusGroup.${group}`) : detailLabel;
        return (
          <TableCell className="whitespace-nowrap" key={column}>
            <Badge className={cn(statusClass(signing ?? displayOperation ?? item.status), "whitespace-nowrap")} variant="outline">{label}</Badge>
            {label !== detailLabel && <div className="mt-1 text-xs text-muted-foreground">{detailLabel}</div>}
            {showFailure && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-1 h-auto p-0 text-xs text-primary hover:bg-transparent hover:underline"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {t("disbursementError.view")}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-80 space-y-2 text-sm"
                  onClick={(event) => event.stopPropagation()}
                >
                  <p className="font-semibold">{label}</p>
                  <p className="text-muted-foreground">
                    {financialActionErrorMessage({ code: failureCode }, t("disbursementError.unknown"))}
                  </p>
                  {disbursement?.failureStage && (
                    <p>{t("disbursementError.stage", { step: t(`disbursementError.stages.${disbursement.failureStage}`) })}</p>
                  )}
                  {disbursement?.lastAttemptAt && (
                    <p>{t("disbursementError.at", { time: formatDate(disbursement.lastAttemptAt) })}</p>
                  )}
                  {failureCode && (
                    <p className="break-all font-mono text-xs text-muted-foreground">{failureCode}</p>
                  )}
                </PopoverContent>
              </Popover>
            )}
          </TableCell>
        );
      }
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
    const refresh = () => void load();
    window.addEventListener("pera:copilot-change", refresh);
    return () => window.removeEventListener("pera:copilot-change", refresh);
  }, [load]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const updateFilter = (key: keyof LoanReviewQuery, value: string) => {
    setQuery((current) => {
      const newQuery = { ...current, [key]: value || undefined, page: 1 };
      if (key === "statusGroup") {
        newQuery.status = undefined;
        newQuery.exactStatusOnly = undefined;
      }

      if (key === "fromDate" || key === "toDate") {
        if (newQuery.fromDate && newQuery.toDate && newQuery.fromDate > newQuery.toDate) {
          if (key === "fromDate") newQuery.toDate = undefined;
          if (key === "toDate") newQuery.fromDate = undefined;
        }
      }
      return newQuery;
    });
  };

  const applySummaryFilter = (statusGroup?: LoanStatusGroup, reviewScope: LoanReviewQuery["reviewScope"] = "ALL") => {
    setQuery((current) => ({
      ...current,
      status: undefined,
      statusGroup,
      exactStatusOnly: undefined,
      reviewScope,
      page: 1,
    }));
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
      icon: FileText,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
      numClass: "text-foreground",
      onClick: () => setQuery({ page: 1, limit: query.limit ?? 10, reviewScope: "ALL" }),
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
      key: "FUNDRAISING" as const,
      icon: TrendingUp,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("FUNDRAISING"),
    },
    {
      key: "AWAITING_DISBURSEMENT" as const,
      icon: CheckCircle2,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("AWAITING_DISBURSEMENT"),
    },
    {
      key: "REPAYING" as const,
      icon: Activity,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("REPAYING"),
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
      <PageHeader title="Khoản vay" description={t("description")} />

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
        className="shrink-0 grid gap-3.5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        aria-label={t("summary.title")}
      >
        {summaryCards.map((card) => {
          const { key, icon: Icon, cardClass, iconClass, iconBgClass, numClass, onClick } = card;
          const cardLabel = key === "total" ? "Tổng khoản vay"
            : key === "needsHumanReview" ? t("summary.needsHumanReview")
            : t(`statusGroup.${key}`);
          const rawValue = key === "total" ? totalAllLoans
            : key === "needsHumanReview" ? summary?.needsHumanReview
            : summary && LOAN_STATUS_GROUPS[key].reduce((count, status) => count + (summary[status] ?? 0), 0);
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
              <div className="relative w-full grow shrink basis-[260px] sm:w-auto xl:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9 w-full"
                  value={draftSearch}
                  onChange={(event) => setDraftSearch(event.target.value)}
                  placeholder={t("filters.search")}
                />
              </div>
              <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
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
              <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
                <Select value={query.status ? `exact:${query.status}` : query.statusGroup ?? "all"} onValueChange={(value) => {
                  if (!value.startsWith("exact:")) updateFilter("statusGroup", value === "all" ? "" : value);
                }}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={t("filters.allStatuses")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("filters.allStatuses")}</SelectItem>
                    {query.status && (
                      <SelectItem value={`exact:${query.status}`}>{enumLabel(query.status, t)}</SelectItem>
                    )}
                    {LOAN_STATUS_GROUP_OPTIONS.map((group) => (
                      <SelectItem key={group} value={group}>
                        {t(`statusGroup.${group}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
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
              <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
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
              <div className="w-full shrink-0 sm:w-auto sm:min-w-[180px]">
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

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5 sm:hidden">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                aria-expanded={filtersExpanded}
                onClick={() => setFiltersExpanded((v) => !v)}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {filtersExpanded ? "Thu gọn bộ lọc" : "Ngày & công cụ"}
              </Button>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="outline" type="submit" className="h-8 text-xs">
                  {t("filters.apply")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={loading}
                  onClick={() => void load()}
                  className="h-8 gap-1 text-xs"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                </Button>
              </div>
            </div>

            <div className={cn("mt-2.5 flex-wrap items-center gap-2.5 border-t border-border pt-2.5", filtersExpanded ? "flex" : "hidden sm:flex")}>
              <div className="flex flex-wrap items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-[13px] text-muted-foreground whitespace-nowrap">{t("filters.fromDate")}</span>
                <AdminDatePicker className="h-8 w-[130px] text-[13px]" value={query.fromDate ?? ""} onChange={(value) => updateFilter("fromDate", value)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
            <div className="flex flex-col gap-3 p-3 md:hidden">
              {data.items.map((item) => {
                const group = getLoanStatusGroup(item.status);
                const signing = loanSigningState(item);
                const statusText = signing ? t(`signing.${signing}`) : group
                  ? t(`statusGroup.${group}`)
                  : loanStatusLabel(item.status, item.cancellationReason, {
                    applicationStep: item.applicationStep,
                    decisionOutcome: item.decisionOutcome,
                    fundingStartedAt: item.fundingStartedAt,
                    rescheduleCount: item.rescheduleCount,
                  });
                return (
                  <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-all font-mono text-xs text-muted-foreground">{item.referenceCode ?? item.id}</div>
                        <div className="break-words text-sm font-medium text-foreground">{item.borrower.fullName}</div>
                      </div>
                      <Badge className={cn(statusClass(signing ?? item.status), "whitespace-nowrap")} variant="outline">{statusText}</Badge>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-muted-foreground">{t("columns.product")}</dt>
                      <dd className="min-w-0 break-words">{formatProductName(item.product.name, item.loanProductId, t)}</dd>
                      <dt className="text-muted-foreground">{t("columns.amount")}</dt>
                      <dd className="font-semibold tabular-nums">{formatMoney(item.amount, item.currency ?? "VND")} · {t("termMonths", { count: item.termMonths })}</dd>
                      <dt className="text-muted-foreground">{t("columns.risk")}</dt>
                      <dd><Badge className={cn(riskClass(item.aiRiskLevel), "whitespace-nowrap")} variant="outline">{enumLabel(item.aiRiskLevel ?? item.aiScoringStatus, t)}</Badge></dd>
                      <dt className="text-muted-foreground">{t("columns.submitted")}</dt>
                      <dd>{dateValue(item.submittedAt)}</dd>
                    </dl>
                    <div className="flex flex-wrap items-center gap-2">
                      {hasPermission("DISBURSEMENT_RETRY") && canRetryDisbursement(item) ? (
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
                      ) : null}
                      <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 px-3 text-xs font-medium">
                        <Link href={`${listRoute}/${encodeURIComponent(item.id)}`} className="inline-flex items-center gap-1.5">
                          {t("actions.view")}
                          <Eye className="size-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="hidden min-h-0 flex-1 overflow-auto scrollbar-thin md:block">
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
                    <TableHead className="bg-card text-right md:sticky md:right-0 md:z-20">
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
                      <TableCell className="whitespace-nowrap bg-card text-right group-hover:bg-muted/40 md:sticky md:right-0" onClick={(event) => event.stopPropagation()}>
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          {hasPermission("DISBURSEMENT_RETRY") && canRetryDisbursement(item) ? (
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

                <PaginationPageButtons
                  onPageChange={(pageItem) => setQuery((current) => ({ ...current, page: pageItem }))}
                  page={data.page}
                  totalPages={Math.max(1, data.totalPages)}
                />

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
              <DialogFooter className="mt-5">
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
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

    </PageContainer>
  );
}
