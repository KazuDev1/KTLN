"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BotMessageSquare, Check, ChevronLeft, ChevronRight, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import {
  FilterCard,
  FilterSearch,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CopyableId } from "@/components/ui/copyable-id";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/features/auth/auth-context";
import { LoanAutoApprovalSettings } from "./loan-auto-approval-settings";
import { LoanBatchApproval } from "./loan-batch-approval";
import { formatProductName, formatProbability } from "@/features/loans/loan-formatters";
import {
  approveLoanReview,
  getLoanReviews,
  refreshPendingLoanAiRecommendations,
  regenerateLoanAiRecommendation,
  rejectLoanReview,
  requestLoanRiskAssessment,
} from "@/features/loans/services/loan-review-api";
import type { LoanReviewItem } from "@/features/loans/types";
import { hasApplicationConsent } from "../loan-signing";
import { formatDate, formatMoney } from "@/lib/business-format";
import { displayError } from "@/lib/display-error";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { semanticBadgeClass } from "@/lib/status-badge";
import { detail as englishLoanReviewDetail } from "@/i18n/messages/en/loan-review.json";

const PAGE_LIMIT = 15;

const RISK_LABELS: Record<string, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Rất cao",
};

const RATING_LABELS: Record<string, string> = {
  POOR: "Kém",
  BELOW_AVERAGE: "Dưới trung bình",
  FAIR: "Trung bình khá",
  AVERAGE: "Trung bình",
  GOOD: "Tốt",
  VERY_GOOD: "Rất tốt",
  EXCELLENT: "Xuất sắc",
};

const RECOMMENDATION_LABELS: Record<string, string> = {
  APPROVE: "Đề xuất duyệt",
  AUTO_APPROVE: "Đề xuất duyệt",
  RECOMMEND_APPROVE: "Đề xuất duyệt",
  REVIEW: "Cần xem xét",
  MANUAL_REVIEW: "Cần xem xét",
  ASSISTED_REVIEW: "Cần xem xét",
  REJECT: "Cảnh báo từ chối",
  HIGH_RISK: "Rủi ro cao",
};

function riskBadgeClass(risk: string | null, scoringStatus: string | null): string {
  if (risk) return semanticBadgeClass(risk);
  if (scoringStatus === "RUNNING") return semanticBadgeClass(null, "info");
  if (scoringStatus === "RETRY_REQUIRED" || scoringStatus === "FAILED") {
    return "border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-400";
  }
  return semanticBadgeClass(null);
}

function recommendationLabel(value: string | null, t: (key: string) => string): string {
  if (!value) return "—";
  const text = value.trim();
  const defaultRecommendation = Object.entries(englishLoanReviewDetail.aiRecommendations)
    .find(([, recommendation]) => recommendation === text);
  if (defaultRecommendation) return t(`detail.aiRecommendations.${defaultRecommendation[0]}`);
  const key = text.toUpperCase().replace(/[\s-]+/g, "_");
  return RECOMMENDATION_LABELS[key] ?? value;
}

export function AiLoanAssessmentsPage() {
  const t = useTranslations("loan-review");
  const { accessToken, user } = useAuth();
  const canReview = Boolean(
    user?.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE"),
  );

  const [items, setItems] = useState<LoanReviewItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [busyLoanId, setBusyLoanId] = useState<string | null>(null);
  const [aiRefreshPending, setAiRefreshPending] = useState(false);
  const [aiNotice, setAiNotice] = useState<{
    tone: "info" | "success" | "warning";
    message: string;
  } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<LoanReviewItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [regeneratingLoanId, setRegeneratingLoanId] = useState<string | null>(null);

  const triggerReload = () => {
    setLoading(true);
    setError(null);
    setRefreshNonce((count) => count + 1);
  };

  useEffect(() => {
    if (!accessToken || !canReview) return;
    let active = true;
    getLoanReviews(accessToken, {
      reviewScope: "NEEDS_REVIEW",
      reviewReadyOnly: "true",
      sortBy: "status",
      sortOrder: "asc",
      page,
      limit: PAGE_LIMIT,
      search: appliedSearch || undefined,
      aiRiskLevel: riskFilter === "ALL" ? undefined : riskFilter,
    })
      .then((response) => {
        if (!active) return;
        setItems(response.items);
        setTotal(response.total);
        setTotalPages(Math.max(1, response.totalPages));
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(
          caught instanceof Error
            ? displayError(caught.message)
            : "Không thể tải danh sách hồ sơ chờ phê duyệt.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, appliedSearch, canReview, page, refreshNonce, riskFilter]);

  async function handleScore(item: LoanReviewItem) {
    if (!accessToken || busyLoanId) return;
    setBusyLoanId(item.id);
    try {
      const detail = await requestLoanRiskAssessment(accessToken, item.id);
      if (detail.aiAssessment.scoringStatus === "RUNNING") {
        toast.info("AI đang chấm điểm hồ sơ.");
      } else if (detail.aiAssessment.scoringStatus === "COMPLETED") {
        toast.success("Đã có kết quả chấm điểm AI.");
      } else {
        toast.error("Chưa có kết quả chấm điểm AI. Hãy kiểm tra chi tiết hồ sơ.");
      }
      triggerReload();
    } catch (caught) {
      toast.error(financialActionErrorMessage(caught, "Không thể yêu cầu chấm điểm AI."));
    } finally {
      setBusyLoanId(null);
    }
  }

  async function handleApprove(item: LoanReviewItem) {
    if (!accessToken || busyLoanId) return;
    setBusyLoanId(item.id);
    try {
      await approveLoanReview(accessToken, item.id);
      toast.success(`Đã phê duyệt hồ sơ ${item.referenceCode ?? item.id} chuyển sang gọi vốn.`);
      triggerReload();
    } catch (caught) {
      toast.error(
        financialActionErrorMessage(caught, "Không thể phê duyệt hồ sơ vay."),
      );
    } finally {
      setBusyLoanId(null);
    }
  }

  async function handleConfirmReject() {
    if (!accessToken || !rejectTarget || busyLoanId) return;
    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      toast.error("Vui lòng nhập lý do từ chối tối thiểu 5 ký tự.");
      return;
    }
    setBusyLoanId(rejectTarget.id);
    try {
      await rejectLoanReview(accessToken, rejectTarget.id, trimmed);
      toast.success(`Đã từ chối hồ sơ ${rejectTarget.referenceCode ?? rejectTarget.id}.`);
      setRejectTarget(null);
      setRejectReason("");
      triggerReload();
    } catch (caught) {
      toast.error(
        financialActionErrorMessage(caught, "Không thể từ chối hồ sơ vay."),
      );
    } finally {
      setBusyLoanId(null);
    }
  }

  async function handleRefreshGeminiRecommendations() {
    if (!accessToken || aiRefreshPending) return;
    setAiRefreshPending(true);
    setAiNotice(null);
    try {
      const result = await refreshPendingLoanAiRecommendations(accessToken, {
        limit: 10,
      });
      if (!result.configured) {
        setAiNotice({
          tone: "warning",
          message:
            "Chưa có AI Provider hoặc Credential nào đang bật. Hãy vào Cài đặt → Cấu hình AI để thiết lập.",
        });
        toast.info("Chưa cấu hình AI Provider trong Cài đặt → Cấu hình AI.");
        return;
      }
      if (result.quotaExceeded) {
        setAiNotice({
          tone: "warning",
          message: `Đã tạo khuyến nghị AI cho ${result.updated} hồ sơ; tạm dừng do chạm giới hạn quota (429), hãy thử lại sau.`,
        });
      } else if (result.updated === 0 && result.skipped > 0) {
        setAiNotice({
          tone: "info",
          message: `Tất cả ${result.skipped} hồ sơ chờ duyệt gần nhất đều đã có khuyến nghị AI riêng.`,
        });
      } else {
        setAiNotice({
          tone: "success",
          message: `Đã tạo khuyến nghị AI cho ${result.updated} hồ sơ (bỏ qua ${result.skipped} hồ sơ đã có khuyến nghị).`,
        });
      }
      if (result.updated > 0) {
        triggerReload();
      }
    } catch (caught) {
      toast.error(
        financialActionErrorMessage(caught, "Không thể tạo khuyến nghị AI."),
      );
    } finally {
      setAiRefreshPending(false);
    }
  }

  async function handleRegenerateRowRecommendation(item: LoanReviewItem) {
    if (!accessToken || regeneratingLoanId || busyLoanId) return;
    setRegeneratingLoanId(item.id);
    try {
      const result = await regenerateLoanAiRecommendation(accessToken, item.id);
      if (!result.configured) {
        toast.info("Chưa bật hoặc chưa có AI Credential. Hãy cấu hình tại Cài đặt → Cấu hình AI.");
        return;
      }
      if (result.source !== "fallback" && result.aiRecommendation) {
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id
              ? { ...entry, aiRecommendation: result.aiRecommendation }
              : entry,
          ),
        );
        toast.success(`Đã tạo lại khuyến nghị qua ${result.providerName || "AI"}.`);
      } else if (result.reason === "QUOTA_EXCEEDED") {
        toast.error("Các AI Credential đang chạm giới hạn quota (429), vui lòng thử lại sau.");
      } else {
        toast.error("Không thể gọi dịch vụ AI lúc này, vẫn giữ khuyến nghị hiện tại.");
      }
    } catch (caught) {
      toast.error(
        financialActionErrorMessage(caught, "Không thể tạo lại khuyến nghị AI."),
      );
    } finally {
      setRegeneratingLoanId(null);
    }
  }

  if (!canReview) {
    return (
      <PageContainer>
        <ErrorState message="Bạn không có quyền thẩm định hồ sơ vay." />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <PageHeader
        description="Hồ sơ vay đã ký đang chờ xử lý hoặc phê duyệt."
        title="Phê duyệt khoản vay"
      />

      <FilterCard
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setAppliedSearch(searchInput.trim());
        }}
      >
        <FilterSearch
          label="Tìm theo mã hồ sơ hoặc tên người vay"
          onChange={(value) => {
            setSearchInput(value);
            if (!value.trim() && appliedSearch) {
              setPage(1);
              setAppliedSearch("");
            }
          }}
          placeholder="Tìm mã hồ sơ hoặc tên người vay..."
          value={searchInput}
        />
        <Select
          onValueChange={(value) => {
            setPage(1);
            setRiskFilter(value);
          }}
          value={riskFilter}
        >
          <SelectTrigger className="h-9 w-full sm:w-[180px]">
            <SelectValue placeholder="Tất cả mức rủi ro AI" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Tất cả mức rủi ro AI</SelectItem>
            <SelectItem value="LOW">Thấp</SelectItem>
            <SelectItem value="MEDIUM">Trung bình</SelectItem>
            <SelectItem value="HIGH">Cao</SelectItem>
            <SelectItem value="CRITICAL">Rất cao</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" type="submit" variant="secondary">
          Lọc
        </Button>
        <RefreshToolbarButton loading={loading} onClick={triggerReload} />
        <LoanAutoApprovalSettings onSaved={() => { setPage(1); triggerReload(); }} />
        <LoanBatchApproval onApproved={() => { setPage(1); triggerReload(); }} />
        <Button
          className="h-9 gap-1.5 text-xs"
          disabled={aiRefreshPending || loading}
          onClick={() => void handleRefreshGeminiRecommendations()}
          size="sm"
          type="button"
          variant="outline"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {aiRefreshPending ? "Đang tạo khuyến nghị AI..." : "Tạo khuyến nghị Gemini AI"}
        </Button>
      </FilterCard>

      {aiNotice ? (
        <div
          role="status"
          className={
            aiNotice.tone === "warning"
              ? "rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300"
              : aiNotice.tone === "success"
                ? "rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300"
                : "rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-foreground"
          }
        >
          {aiNotice.message}
        </div>
      ) : null}

      {loading ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onAction={triggerReload} />
      ) : items.length === 0 ? (
        <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              message="Hiện không có hồ sơ vay nào đang chờ phê duyệt."
              title="Phê duyệt khoản vay"
            />
          </div>
        </Card>
      ) : (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex flex-col gap-3 p-3 md:hidden">
            {items.map((item) => {
              const rowBusy = busyLoanId === item.id;
              const canDecide = !busyLoanId && item.reviewReady && hasApplicationConsent(item);
              return (
                <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CopyableId id={item.referenceCode ?? item.id} label="mã hồ sơ" maxLength={18} prefixLength={10} suffixLength={6} />
                      <div className="mt-1 break-words font-medium text-foreground">{item.borrower.fullName}</div>
                    </div>
                    <Badge className={riskBadgeClass(item.aiRiskLevel, item.aiScoringStatus)} variant="outline">
                      <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" />
                      {item.aiRiskLevel
                        ? (RISK_LABELS[item.aiRiskLevel] ?? item.aiRiskLevel)
                        : item.aiScoringStatus === "RUNNING"
                          ? "Đang chấm điểm AI"
                          : item.aiScoringStatus === "RETRY_REQUIRED" || item.aiScoringStatus === "FAILED"
                            ? "Chưa có kết quả AI"
                            : "Chưa đánh giá"}
                    </Badge>
                  </div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">Sản phẩm vay</dt>
                    <dd>{formatProductName(item.product.name, item.product.id)}</dd>
                    <dt className="text-muted-foreground">Số tiền / Kỳ hạn</dt>
                    <dd className="tabular-nums">{formatMoney(item.amount, item.currency ?? "đ")} · {item.termMonths} tháng</dd>
                    <dt className="text-muted-foreground">Xác suất vỡ nợ</dt>
                    <dd className="tabular-nums">{formatProbability(item.aiProbabilityOfDefault)}</dd>
                    <dt className="text-muted-foreground">Khuyến nghị AI</dt>
                    <dd>{recommendationLabel(item.aiRecommendation, t)}</dd>
                    <dt className="text-muted-foreground">Ngày nộp</dt>
                    <dd>{formatDate(item.submittedAt)}</dd>
                  </dl>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/loans/${encodeURIComponent(item.id)}`}>Xem hồ sơ</Link>
                    </Button>
                    {item.status === "APPLICATION" && item.applicationStep === "RECEIVED" ? (
                      <Button disabled={Boolean(busyLoanId)} onClick={() => void handleScore(item)} size="sm" variant="default">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {rowBusy ? "Đang gửi…" : "Chấm điểm AI"}
                      </Button>
                    ) : (
                      <>
                        <Button disabled={!canDecide} onClick={() => void handleApprove(item)} size="sm" variant="default">
                          <Check className="h-3.5 w-3.5" />
                          {rowBusy ? "Đang xử lý…" : "Duyệt"}
                        </Button>
                        <Button disabled={!canDecide} onClick={() => { setRejectReason(""); setRejectTarget(item); }} size="sm" variant="destructive">
                          <X className="h-3.5 w-3.5" />
                          Từ chối
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden min-h-0 flex-1 overflow-auto md:block">
            <Table className="min-w-[1080px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 text-center">STT</TableHead>
                  <TableHead>Mã hồ sơ</TableHead>
                  <TableHead>Người vay</TableHead>
                  <TableHead>Sản phẩm vay</TableHead>
                  <TableHead className="text-right">Số tiền / Kỳ hạn</TableHead>
                  <TableHead>Mức rủi ro</TableHead>
                  <TableHead className="text-right">Xác suất vỡ nợ</TableHead>
                  <TableHead>Khuyến nghị AI</TableHead>
                  <TableHead>Ngày nộp</TableHead>
                  <TableHead className="bg-card text-right md:sticky md:right-0 md:z-20">
                    Thao tác
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, index) => {
                  const rowBusy = busyLoanId === item.id;
                  const canDecide =
                    !busyLoanId && item.reviewReady && hasApplicationConsent(item);
                  const ratingLabel = item.borrower.creditRating
                    ? (RATING_LABELS[item.borrower.creditRating] ??
                      item.borrower.creditRating)
                    : null;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                        {(page - 1) * PAGE_LIMIT + index + 1}
                      </TableCell>
                      <TableCell>
                        <CopyableId
                          id={item.referenceCode ?? item.id}
                          label="mã hồ sơ"
                          maxLength={18}
                          prefixLength={10}
                          suffixLength={6}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">
                          {item.borrower.fullName}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {item.borrower.creditScore != null
                            ? `${item.borrower.creditScore}${ratingLabel ? ` · ${ratingLabel}` : ""}`
                            : "Chưa có điểm tín dụng"}
                        </div>
                      </TableCell>
                      <TableCell>
                        {formatProductName(item.product.name, item.product.id)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-foreground">
                          {formatMoney(item.amount, item.currency ?? "đ")}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {item.termMonths} tháng
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={riskBadgeClass(item.aiRiskLevel, item.aiScoringStatus)}
                          variant="outline"
                        >
                          <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" />
                          {item.aiRiskLevel
                            ? (RISK_LABELS[item.aiRiskLevel] ?? item.aiRiskLevel)
                            : item.aiScoringStatus === "RUNNING"
                              ? "Đang chấm điểm AI"
                              : item.aiScoringStatus === "RETRY_REQUIRED" || item.aiScoringStatus === "FAILED"
                                ? "Chưa có kết quả AI"
                                : "Chưa đánh giá"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums">
                        {formatProbability(item.aiProbabilityOfDefault)}
                      </TableCell>
                      <TableCell className="text-sm text-foreground">
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 flex-1">
                            {recommendationLabel(item.aiRecommendation, t)}
                          </span>
                          {item.aiScoringStatus === "COMPLETED" &&
                          item.aiProbabilityOfDefault != null ? (
                            <Button
                              aria-label="Phân tích lại bằng Chatbot AI"
                              className="h-7 w-7 shrink-0 text-primary/75 hover:bg-primary/10 hover:text-primary"
                              disabled={
                                Boolean(busyLoanId) ||
                                Boolean(regeneratingLoanId) ||
                                aiRefreshPending
                              }
                              onClick={() =>
                                void handleRegenerateRowRecommendation(item)
                              }
                              size="icon"
                              title="Nhờ Chatbot AI phân tích lại hồ sơ này"
                              type="button"
                              variant="ghost"
                            >
                              {regeneratingLoanId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <BotMessageSquare className="h-4 w-4" />
                              )}
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(item.submittedAt)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap bg-card text-right md:sticky md:right-0">
                        <div className="flex items-center justify-end gap-2">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/loans/${encodeURIComponent(item.id)}`}>
                              Xem hồ sơ
                            </Link>
                          </Button>
                          {item.status === "APPLICATION" && item.applicationStep === "RECEIVED" ? (
                            <Button
                              disabled={Boolean(busyLoanId)}
                              onClick={() => void handleScore(item)}
                              size="sm"
                              variant="default"
                            >
                              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                              {rowBusy ? "Đang gửi…" : "Chấm điểm AI"}
                            </Button>
                          ) : (
                            <>
                            <Button
                              disabled={!canDecide}
                              onClick={() => void handleApprove(item)}
                              size="sm"
                              variant="default"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {rowBusy ? "Đang xử lý…" : "Duyệt"}
                            </Button>
                            <Button
                              disabled={!canDecide}
                              onClick={() => {
                                setRejectReason("");
                                setRejectTarget(item);
                              }}
                              size="sm"
                              variant="destructive"
                            >
                              <X className="h-3.5 w-3.5" />
                              Từ chối
                            </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              Tổng cộng <strong className="text-foreground">{total}</strong> hồ sơ chờ phê duyệt
            </span>
            {totalPages > 1 ? (
              <div className="flex items-center gap-1.5">
                <Button
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  size="sm"
                  variant="outline"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </Button>
                <span className="px-2 tabular-nums">
                  Trang {page} / {totalPages}
                </span>
                <Button
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  size="sm"
                  variant="outline"
                >
                  Sau
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : null}
          </div>
        </Card>
      )}

      <Dialog
        onOpenChange={(open) => {
          if (!open && !busyLoanId) {
            setRejectTarget(null);
            setRejectReason("");
          }
        }}
        open={Boolean(rejectTarget)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Từ chối hồ sơ vay</DialogTitle>
            <DialogDescription>
              Nhập lý do từ chối cho hồ sơ{" "}
              <strong className="text-foreground">
                {rejectTarget?.referenceCode ?? rejectTarget?.id}
              </strong>{" "}
              ({rejectTarget?.borrower.fullName}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Textarea
              aria-label="Lý do từ chối"
              disabled={Boolean(busyLoanId)}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Ví dụ: Tỷ lệ nợ trên thu nhập vượt ngưỡng an toàn (tối thiểu 5 ký tự)..."
              rows={3}
              value={rejectReason}
            />
          </div>
          <DialogFooter>
            <Button
              disabled={Boolean(busyLoanId)}
              onClick={() => {
                setRejectTarget(null);
                setRejectReason("");
              }}
              variant="outline"
            >
              Hủy
            </Button>
            <Button
              disabled={Boolean(busyLoanId) || rejectReason.trim().length < 5}
              onClick={() => void handleConfirmReject()}
              variant="destructive"
            >
              {busyLoanId ? "Đang xử lý…" : "Xác nhận từ chối"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
