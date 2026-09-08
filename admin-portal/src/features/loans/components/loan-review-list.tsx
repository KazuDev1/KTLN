"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { appToast } from "@/lib/toast";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { ImportExcelButton } from "@/components/toolbar/filter-card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import {
  getLoanReviews,
  getLoanReviewSummary,
  getLoanRiskSettings,
  saveLoanRiskSettings,
  type LoanReviewQuery,
} from "../services/loan-review-api";
import type { LoanReviewItem, LoanReviewListResponse, LoanReviewSummary } from "../types";
import { cn } from "@/lib/utils";

const money = new Intl.NumberFormat("vi-VN");
const canonicalRoute = "/loan-applications";
const LOAN_STATUS_OPTIONS = [
  "SUBMITTED",
  "FUNDING",
  "FUNDED",
  "ACTIVE",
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

function dateValue(value: string | null) {
  return value ? new Date(value).toLocaleDateString() : "—";
}

function formatProbability(value: number | null) {
  return value === null ? "—" : (value * 100).toFixed(1) + "%";
}

function statusClass(status: string) {
  if (status === "FUNDING")
    return "border-info/30 bg-info/10 text-info font-semibold";
  if (status === "FUNDED" || status === "ACTIVE" || status === "APPROVED")
    return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "OVERDUE" || status === "REJECTED" || status === "CANCELLED")
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  if (status === "CREDIT_ASSESSMENT" || status === "SUBMITTED")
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
  AUTO: "values.auto",
  ASSISTED: "values.assisted",
  MANUAL: "values.manual",
  PENDING: "values.pending",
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

function formatProductName(name: string | null | undefined, fallbackId?: number | string, t?: (key: string) => string): string {
  if (!name) return fallbackId ? `#${fallbackId}` : "—";
  if (t) {
    try {
      const key = `products.${name}`;
      const translated = t(key);
      if (translated && translated !== key) return translated;
    } catch {
      // ignore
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
      item.submittedAt ? new Date(item.submittedAt).toLocaleDateString("vi-VN") : "",
    ]),
  );

  appToast.success({
    title: "Xuất file Excel thành công",
    description: `Đã lưu file danh_sach_ho_so_vay (${items.length} hồ sơ vay).`,
  });
}

export function LoanReviewList() {
  const router = useRouter();
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE")
  );
  const canManageLoanRisk = Boolean(
    user?.roles.includes("ADMIN") && user.permissions.includes("SYSTEM_CONFIG_MANAGE")
  );

  // This page is the complete lifecycle view; the review queue is a separate scope.
  const [query, setQuery] = useState<LoanReviewQuery>({
    page: 1,
    limit: 10,
    reviewScope: "ALL",
  });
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

  useEffect(() => {
    if (!accessToken || !canManageLoanRisk) return;
    let cancelled = false;
    void getLoanRiskSettings(accessToken)
      .then((response) => {
        const percentage =
          Math.round(Number(response.value.autoApprovalThreshold) * 1000) / 10;
        if (!cancelled && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
          setAutoApprovalThreshold(percentage);
          setThresholdDraft(String(percentage));
        }
        if (!cancelled) {
          const enabled = response.value.autoApprovalEnabled !== false;
          const assisted = response.value.assistedReviewThreshold;
          const maxAmount = response.value.maxAutoApprovalAmount;
          setAutoApprovalEnabled(enabled);
          setEnabledDraft(enabled);
          setAssistedReviewThreshold(assisted == null ? null : Number(assisted) * 100);
          setAssistedThresholdDraft(assisted == null ? "" : String(Math.round(Number(assisted) * 1000) / 10));
          setMaxAutoApprovalAmount(maxAmount == null ? null : Number(maxAmount));
          setMaxAmountDraft(maxAmount == null ? "" : String(maxAmount));
        }
      })
      .catch(() => {
        // Keep the safe default when the setting has not been stored yet.
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, canManageLoanRisk]);

  const openThresholdDialog = () => {
    setThresholdDraft(autoApprovalThreshold == null ? "" : String(autoApprovalThreshold));
    setEnabledDraft(autoApprovalEnabled);
    setAssistedThresholdDraft(
      assistedReviewThreshold == null ? "" : String(assistedReviewThreshold),
    );
    setMaxAmountDraft(maxAutoApprovalAmount == null ? "" : String(maxAutoApprovalAmount));
    setThresholdOpen(true);
  };

  const saveThreshold = async () => {
    const percentage = Number(thresholdDraft);
    const assistedPercentage = assistedThresholdDraft.trim() === ""
      ? null
      : Number(assistedThresholdDraft);
    const maxAmount = maxAmountDraft.trim() === "" ? null : Number(maxAmountDraft);
    if (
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
      setThresholdSaving(false);
    }
  };

  const load = useCallback(async () => {
    if (!accessToken || !canReview) return;
    setLoading(true);
    setError("");
    try {
      const [reviews, totals] = await Promise.all([
        getLoanReviews(accessToken, query),
        getLoanReviewSummary(accessToken).catch(() => null),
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
    // Data loading synchronizes the review list with the current query.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const updateFilter = (key: keyof LoanReviewQuery, value: string) => {
    setQuery((current) => {
      const newQuery = { ...current, [key]: value || undefined, page: 1 };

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
    }));
  };

  if (!canReview) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  const summaryCards = [
    {
      key: "needsHumanReview" as const,
      icon: ClipboardCheck,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter(undefined, "NEEDS_REVIEW"),
    },
    {
      key: "FUNDING" as const,
      icon: TrendingUp,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("FUNDING"),
    },
    {
      key: "FUNDED" as const,
      icon: CheckCircle2,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("FUNDED"),
    },
    {
      key: "ACTIVE" as const,
      icon: Activity,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
      numClass: "text-foreground",
      onClick: () => applySummaryFilter("ACTIVE"),
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      {/* Summary Cards with Semantic Visual Identity */}
      <section
        className="shrink-0 grid gap-3.5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        aria-label={t("summary.title")}
      >
        {summaryCards.map(({ key, icon: Icon, cardClass, iconClass, iconBgClass, numClass, onClick }) => (
          <SummaryCard key={key} label={t(`summary.${key}`)} className={cardClass} onClick={onClick}>
            <div className="flex items-center justify-between">
              <strong className={cn("text-2xl md:text-3xl font-bold tracking-tight tabular-nums", numClass)}>
                {loading ? "—" : (summary?.[key] ?? 0)}
              </strong>
              <div className={iconBgClass}>
                <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
              </div>
            </div>
          </SummaryCard>
        ))}
      </section>

      {/* Filters Area */}
      <Card className="shrink-0">
        <CardContent className="p-4">
          <form onSubmit={(e) => { e.preventDefault(); updateFilter("search", draftSearch); }}>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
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
                    {LOAN_STATUS_OPTIONS.map((status) => (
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
                    {["POOR", "BELOW_AVERAGE", "FAIR", "AVERAGE", "GOOD", "VERY_GOOD", "EXCELLENT", "A", "B", "C", "D", "E"].map((rating) => (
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
              {canManageLoanRisk ? (
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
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

      {/* Main Table Container */}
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
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
            <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
              <table className={cn(
                "w-full min-w-[1280px] border-collapse text-left text-sm"
              )}>
                <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/70 backdrop-blur-sm">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground text-center w-12">STT</th>
                    {["loan", "product", "borrower", "amount", "term", "risk", "defaultProbability", "credit", "decisionMode", "status", "submitted", "actions"].map((column) => (
                      <th
                        className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground"
                        key={column}
                      >
                        {t(`columns.${column}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((item, index) => (
                    <tr
                      key={item.id}
                      onClick={() => router.push(`${canonicalRoute}/${encodeURIComponent(item.id)}`)}
                      className="group cursor-pointer transition-colors duration-150 hover:bg-primary-soft/25"
                    >
                      <td className="px-4 py-3.5 text-center font-mono text-xs text-muted-foreground font-medium">{((query.page ?? 1) - 1) * (query.limit ?? 10) + index + 1}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                        <span
                          className="inline-block max-w-[140px] truncate align-middle font-medium text-foreground/80 font-mono"
                          title={item.id}
                        >
                          {item.referenceCode ?? item.id}
                        </span>
                      </td>
                      <td className="max-w-[200px] px-4 py-3.5">
                        <p
                          className="truncate font-medium text-sm text-foreground"
                          title={formatProductName(item.product.name, item.loanProductId, t)}
                        >
                          {formatProductName(item.product.name, item.loanProductId, t)}
                        </p>
                        <p className="text-xs text-muted-foreground">#{item.loanProductId}</p>
                      </td>
                      <td className="min-w-[140px] px-4 py-3.5">
                        <div className="font-medium text-sm text-foreground">{item.borrower.fullName}</div>
                        <div className="text-xs text-muted-foreground">eKYC {item.borrower.ekycStatus ? enumLabel(item.borrower.ekycStatus, t) : "—"}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 font-semibold text-sm text-foreground">
                        {money.format(item.amount)} {item.currency ?? "VND"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-foreground">
                        {t("termMonths", { count: item.termMonths })}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Badge
                          className={cn(riskClass(item.aiRiskLevel), "whitespace-nowrap text-xs px-2.5 py-0.5")}
                          variant="outline"
                        >
                          {enumLabel(item.aiRiskLevel ?? item.aiScoringStatus, t)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm font-semibold text-foreground">
                        {formatProbability(item.aiProbabilityOfDefault)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm">
                        <span className="font-semibold text-foreground">{item.borrower.creditScore ?? "—"}</span>
                        <span className="text-muted-foreground font-medium"> · {enumLabel(item.borrower.creditRating, t)}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm">
                        <Badge className="border-border bg-muted text-muted-foreground" variant="outline">
                          {enumLabel(item.decisionMode, t)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Badge
                          className={cn(statusClass(item.status), "whitespace-nowrap text-xs px-2.5 py-0.5")}
                          variant="outline"
                        >
                          {t(`status.${item.status}`)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground font-medium">
                        {dateValue(item.submittedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <Button
                          asChild
                          size="sm"
                          variant="outline"
                          className="h-8 px-3 text-xs font-medium gap-1.5 hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150"
                        >
                          <Link href={`${canonicalRoute}/${encodeURIComponent(item.id)}`} className="group flex items-center gap-1.5">
                            {t("actions.view")}
                            <Eye className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Server-Side Pagination Controls */}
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
                <Input
                  id="auto-approval-threshold"
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={thresholdDraft}
                  onChange={(event) => setThresholdDraft(event.target.value)}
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
                  <Input
                    id="assisted-review-threshold"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={assistedThresholdDraft}
                    onChange={(event) => setAssistedThresholdDraft(event.target.value)}
                    placeholder={t("autoApproval.optional")}
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
                </div>
              </label>
              <label className="block space-y-2 text-sm font-medium" htmlFor="max-auto-approval-amount">
                {t("autoApproval.maxAmountFieldLabel")}
                <Input
                  id="max-auto-approval-amount"
                  type="number"
                  min="1"
                  step="1"
                  value={maxAmountDraft}
                  onChange={(event) => setMaxAmountDraft(event.target.value)}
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
