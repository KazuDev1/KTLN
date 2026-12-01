"use client";

import { displayError } from "@/lib/display-error";
import { displayText } from "@/lib/display-labels";
import { createLatestRequest } from "@/lib/latest-request";
import { formatMoney, formatDate, formatCents } from "@/lib/business-format";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  Layers,
  PieChart,
  RefreshCw,
  ShieldCheck,
  Users,
  Vote,
  Wallet,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyableId } from "@/components/ui/copyable-id";
import { useAuth } from "@/features/auth/auth-context";
import {
  getStaffInvestorSettlementDetail,
  getStaffInvestorSettlementRequests,
  reconcileStaffInvestorSettlement,
} from "../services/oversight-api";
import type { InvestorSettlementDetail, InvestorSettlementRequestItem } from "../types";

const recoverable = (status: string) =>
  ["SETTLING", "RECONCILIATION_REQUIRED", "FAILED", "STALE_REQUIRES_REVIEW"].includes(status);

function settlementStatusTone(status: string) {
  switch (status) {
    case "COMPLETED":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold";
    case "INVESTOR_VOTING":
      return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold";
    case "WAITING_BORROWER":
    case "SETTLING":
    case "RECONCILIATION_REQUIRED":
    case "STALE_REQUIRES_REVIEW":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-semibold";
    case "BORROWER_REJECTED":
    case "REJECTED_BY_INVESTORS":
    case "FAILED":
    case "CANCELLED":
    case "EXPIRED":
      return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400 font-semibold";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

export function InvestorSettlementsPage() {
  const { accessToken, hasPermission } = useAuth();
  const [items, setItems] = useState<InvestorSettlementRequestItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const latestRequest = useRef(createLatestRequest());
  const mutationLock = useRef(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<InvestorSettlementDetail | null>(null);
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const result = await getStaffInvestorSettlementRequests(accessToken, status || undefined);
      setItems(result);
      setSelectedId((current) =>
        current && result.some((item) => item.id === current) ? current : result[0]?.id ?? ""
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? displayError(caught.message) : "Không tải được danh sách đề nghị tất toán."
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, status]);

  const loadDetail = useCallback(async (id: string) => {
    const isCurrent = latestRequest.current.begin(id);
    setDetail(null);
    setReason("");
    if (!accessToken || !id) return;
    setDetailLoading(true);
    try {
      const response = await getStaffInvestorSettlementDetail(accessToken, id);
      if (isCurrent()) setDetail(response);
    } catch (caught) {
      if (isCurrent())
        setError(caught instanceof Error ? displayError(caught.message) : "Không tải được chi tiết.");
    } finally {
      if (isCurrent()) setDetailLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void Promise.resolve().then(loadList);
  }, [loadList]);

  useEffect(() => {
    const gate = latestRequest.current;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) return loadDetail(selectedId);
    });
    return () => {
      cancelled = true;
      gate.invalidate();
    };
  }, [loadDetail, selectedId]);

  const reconcile = async () => {
    if (
      !accessToken ||
      !selectedId ||
      detail?.id !== selectedId ||
      detailLoading ||
      mutationLock.current ||
      !hasPermission("INVESTOR_RETURN_RECONCILE") ||
      reason.trim().length < 5
    )
      return;
    mutationLock.current = true;
    setBusy(true);
    setError("");
    try {
      await reconcileStaffInvestorSettlement(accessToken, selectedId, reason);
      await Promise.all([loadList(), loadDetail(selectedId)]);
      setReason("");
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không thể tiếp tục đối soát.");
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const quote = detail?.quoteSnapshot ?? detail?.previewSnapshot ?? {};

  // Voting metrics calculation
  const approvedPct = detail?.votingSummary?.approvedVotingPowerPercent ?? 0;
  const totalOwnershipCents = detail?.votingSummary?.totalOutstandingOwnershipCents ?? "0";
  const approvedOwnershipCents = detail?.votingSummary?.approvedOutstandingOwnershipCents ?? "0";

  return (
    <PageContainer>
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Đề nghị tất toán sớm</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi đề nghị của nhà đầu tư, kết quả biểu quyết và phân bổ thanh toán.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground shadow-2xs focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="">Tất cả trạng thái</option>
            {[
              "INVESTOR_VOTING",
              "WAITING_BORROWER",
              "BORROWER_REJECTED",
              "REJECTED_BY_INVESTORS",
              "SETTLING",
              "COMPLETED",
              "CANCELLED",
              "EXPIRED",
              "FAILED",
              "STALE_REQUIRES_REVIEW",
              "RECONCILIATION_REQUIRED",
            ].map((item) => (
              <option key={item} value={item}>
                {displayText(item)}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadList()}
            disabled={loading}
            className="h-9 gap-1.5 shadow-2xs"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Tải lại
          </Button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {/* Master-Detail 2-column layout */}
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] xl:grid-cols-[minmax(340px,400px)_minmax(0,1fr)] items-start">
        {/* Left column: Request Master List */}
        <Card className="shadow-xs">
          <CardHeader className="py-3.5 px-4 border-b border-border">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">
                Danh sách đề nghị ({items.length})
              </CardTitle>
              {status ? (
                <Badge variant="outline" className="text-[11px]">
                  {displayText(status)}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="p-2 space-y-1.5 max-h-[calc(100vh-14rem)] overflow-y-auto scrollbar-thin">
            {loading ? (
              <div className="py-12 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <RefreshCw className="size-5 animate-spin text-primary" />
                <span>Đang tải danh sách đề nghị…</span>
              </div>
            ) : null}

            {!loading && items.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                <p>Không có đề nghị tất toán sớm nào.</p>
              </div>
            ) : null}

            {items.map((item) => {
              const isSelected = selectedId === item.id;
              const itemQuote = item.quoteSnapshot ?? item.previewSnapshot ?? {};
              const estimatedPayable = itemQuote.totalBorrowerPayable ?? itemQuote.estimatedSettlementAmount;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    latestRequest.current.select(item.id);
                    setDetail(null);
                    setReason("");
                    setSelectedId(item.id);
                  }}
                  className={`w-full rounded-lg border p-3 text-left transition-all duration-150 ${
                    isSelected
                      ? "border-primary bg-primary/10 shadow-xs ring-1 ring-primary/20"
                      : "border-border/70 hover:border-border hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-foreground truncate" title={item.loanId}>
                      Khoản vay: <span className="font-mono">{item.loanId.length > 14 ? `${item.loanId.slice(0, 10)}…` : item.loanId}</span>
                    </span>
                    <Badge variant="outline" className={`text-[11px] shrink-0 ${settlementStatusTone(item.status)}`}>
                      {displayText(item.status)}
                    </Badge>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Người đề nghị</p>
                      <p className="text-xs font-mono font-medium text-foreground truncate max-w-[140px]" title={item.initiatorInvestorId}>
                        {item.initiatorInvestorId.length > 12 ? `${item.initiatorInvestorId.slice(0, 8)}…` : item.initiatorInvestorId}
                      </p>
                    </div>
                    {estimatedPayable ? (
                      <div className="text-right">
                        <p className="text-[11px] text-muted-foreground">Dự toán tất toán</p>
                        <p className="text-xs font-bold text-foreground">{formatMoney(estimatedPayable)}</p>
                      </div>
                    ) : null}
                  </div>

                  {item.votingSummary ? (
                    <div className="mt-2 pt-1.5 border-t border-border/40 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Biểu quyết:</span>
                      <span className="font-semibold text-foreground">{item.votingSummary.approvedVotingPowerPercent}% đồng ý</span>
                    </div>
                  ) : null}

                  <p className="mt-1 text-[10px] text-muted-foreground text-right">
                    Tạo lúc {formatDate(item.createdAt)}
                  </p>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Right column: Detail View */}
        <div className="space-y-4">
          {!detail || detail.id !== selectedId || detailLoading || !selected ? (
            <Card className="min-h-[28rem] flex items-center justify-center p-8 text-center text-muted-foreground shadow-xs">
              {detailLoading ? (
                <div className="flex flex-col items-center gap-2">
                  <RefreshCw className="size-6 animate-spin text-primary" />
                  <p className="text-sm">Đang tải chi tiết đề nghị tất toán…</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Chọn một đề nghị bên danh sách để xem chi tiết</p>
                  <p className="text-xs text-muted-foreground">Thông tin biểu quyết, dự toán tài chính, quyền sở hữu và phân bổ sẽ hiển thị tại đây.</p>
                </div>
              )}
            </Card>
          ) : (
            <>
              {/* Section 1: Overview Banner Card */}
              <Card className="overflow-hidden shadow-xs border-border">
                <div className="bg-primary-soft/40 border-b border-border/70 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                        <Wallet className="size-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-lg font-bold text-foreground">
                            Đề nghị tất toán sớm
                          </h2>
                          <Badge variant="outline" className={`text-xs ${settlementStatusTone(detail.status)}`}>
                            {displayText(detail.status)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Tạo ngày {formatDate(detail.createdAt)} · Hết hạn: {formatDate(detail.expiresAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Mã đề nghị:</span>
                      <CopyableId id={detail.id} label="mã đề nghị" prefixLength={10} suffixLength={6} maxLength={18} />
                    </div>
                  </div>

                  {/* 4 Financial Highlight Metrics */}
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border/50">
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">{detail.payment?.status === "COMPLETED" ? "Người vay đã thanh toán" : "Dự toán người vay phải trả"}</p>
                      <p className="mt-1 text-base font-bold text-foreground">
                        {formatMoney(detail.payment?.status === "COMPLETED" ? detail.payment.amount : quote.totalBorrowerPayable ?? quote.estimatedSettlementAmount)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Dư nợ gốc tất toán</p>
                      <p className="mt-1 text-base font-semibold text-foreground">
                        {formatMoney(quote.principal ?? quote.outstandingPrincipal)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Phí tất toán sớm</p>
                      <p className="mt-1 text-base font-semibold text-foreground">
                        {formatMoney(quote.earlySettlementFee)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Quyết định người vay</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <Badge variant="outline" className="text-xs">
                          {displayText(String(detail.borrowerDecision?.decision ?? "PENDING"))}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Associated Entities Row */}
                  <div className="mt-3 pt-3 border-t border-border/40 grid gap-2 sm:grid-cols-3 text-xs">
                    <div className="flex items-center justify-between sm:justify-start gap-1.5">
                      <span className="text-muted-foreground">Khoản vay:</span>
                      <CopyableId id={detail.loanId} label="mã khoản vay" prefixLength={8} suffixLength={4} />
                      <Button asChild size="sm" variant="ghost" className="h-6 w-6 p-0">
                        <Link href={`/loans/${encodeURIComponent(detail.loanId)}`} title="Mở chi tiết khoản vay">
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex items-center justify-between sm:justify-start gap-1.5">
                      <span className="text-muted-foreground">Người đề nghị:</span>
                      <CopyableId id={detail.initiatorInvestorId} label="mã người đề nghị" prefixLength={8} suffixLength={4} />
                      <Button asChild size="sm" variant="ghost" className="h-6 w-6 p-0">
                        <Link href={`/investors/${encodeURIComponent(detail.initiatorInvestorId)}`} title="Mở hồ sơ nhà đầu tư">
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex items-center justify-between sm:justify-start gap-1.5">
                      <span className="text-muted-foreground">Người vay:</span>
                      <CopyableId id={detail.borrowerId} label="mã người vay" prefixLength={8} suffixLength={4} />
                      <Button asChild size="sm" variant="ghost" className="h-6 w-6 p-0">
                        <Link href={`/borrowers/${encodeURIComponent(detail.borrowerId)}`} title="Mở hồ sơ người vay">
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Section 2: Voting Results (High Prominence) */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Vote className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">Kết quả biểu quyết từ các nhà đầu tư</h3>
                    </div>
                    <Badge variant="outline" className={approvedPct >= 50 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-semibold" : "border-border text-muted-foreground"}>
                      {approvedPct}% Tỷ lệ chấp thuận
                    </Badge>
                  </div>

                  {/* Voting Power Progress Bar */}
                  <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">Trọng số biểu quyết đã đồng ý:</span>
                      <span className="font-bold text-foreground">
                        {formatCents(approvedOwnershipCents)} / {formatCents(totalOwnershipCents)} ({approvedPct}%)
                      </span>
                    </div>
                    <div className="h-3 w-full rounded-full bg-muted overflow-hidden border border-border/40">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(0, approvedPct))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground italic">
                      * Trọng số biểu quyết được tính dựa trên tỷ lệ sở hữu trên dư nợ gốc hiện tại tại thời điểm ghi nhận theo quy chế hệ thống.
                    </p>
                  </div>

                  {/* Voters Table */}
                  <div className="space-y-1.5 pt-1">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      Danh sách biểu quyết ({detail.voters.length})
                    </p>
                    {detail.voters.length ? (
                      <div className="overflow-x-auto rounded-lg border border-border">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-muted/40 border-b border-border font-semibold text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2">Nhà đầu tư</th>
                              <th className="px-3 py-2">Dư nợ sở hữu</th>
                              <th className="px-3 py-2">Tỷ lệ biểu quyết</th>
                              <th className="px-3 py-2">Quyết định</th>
                              <th className="px-3 py-2">Thời điểm</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {detail.voters.map((voter, index) => {
                              const decision = String(voter.decision ?? "PENDING");
                              const isApproved = decision === "APPROVE" || decision === "APPROVED";
                              const isRejected = decision === "REJECT" || decision === "REJECTED";
                              return (
                                <tr key={`${String(voter.investorId)}-${index}`} className="hover:bg-muted/25 transition-colors">
                                  <td className="px-3 py-2">
                                    <CopyableId id={String(voter.investorId)} label="mã nhà đầu tư" prefixLength={8} suffixLength={4} maxLength={14} />
                                  </td>
                                  <td className="px-3 py-2 font-medium">{formatCents(voter.outstandingOwnershipCents)}</td>
                                  <td className="px-3 py-2 font-semibold">{String(voter.votingPowerPercent ?? "—")}%</td>
                                  <td className="px-3 py-2">
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] ${
                                        isApproved
                                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-semibold"
                                          : isRejected
                                          ? "border-rose-500/30 bg-rose-500/10 text-rose-600 font-semibold"
                                          : "border-border text-muted-foreground"
                                      }`}
                                    >
                                      {displayText(decision)}
                                    </Badge>
                                  </td>
                                  <td className="px-3 py-2 text-muted-foreground">{formatDate(voter.votedAt)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic py-2">Chưa có lượt biểu quyết nào được ghi nhận.</p>
                    )}
                  </div>
                </div>

                {/* Section 3: Financial Obligations Breakdown */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PieChart className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">Dự toán tài chính & Nghĩa vụ thanh toán</h3>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <span className="text-xs text-muted-foreground">Tiền gốc:</span>
                      <p className="text-sm font-bold text-foreground">{formatMoney(quote.principal ?? quote.outstandingPrincipal)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <span className="text-xs text-muted-foreground">Tiền lãi thường:</span>
                      <p className="text-sm font-semibold text-foreground">{formatMoney(quote.normalInterest)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <span className="text-xs text-muted-foreground">Phí phạt quá hạn:</span>
                      <p className="text-sm font-semibold text-foreground">{formatMoney(quote.overdueObligations)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <span className="text-xs text-muted-foreground">Phí tất toán trước hạn:</span>
                      <p className="text-sm font-semibold text-foreground">{formatMoney(quote.earlySettlementFee)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-3 space-y-1">
                      <span className="text-xs text-muted-foreground">Phí nền tảng đã nộp:</span>
                      <p className="text-sm font-semibold text-foreground">{formatMoney(quote.borrowerPlatformFee)}</p>
                    </div>
                    <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 space-y-1">
                      <span className="text-xs font-semibold text-primary">Tổng người vay phải trả:</span>
                      <p className="text-base font-bold text-foreground">
                        {formatMoney(quote.totalBorrowerPayable ?? quote.estimatedSettlementAmount)}
                      </p>
                    </div>
                  </div>

                  {/* Payment settlement record */}
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">Ghi nhận thanh toán tất toán:</span>
                      <Badge variant="outline" className={detail.payment?.status === "COMPLETED" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-semibold" : "border-border text-muted-foreground"}>
                        {detail.payment?.status ? displayText(detail.payment.status) : "Chưa có dữ liệu thanh toán"}
                      </Badge>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 pt-1 border-t border-border/40">
                      <div>Số tiền thanh toán: <strong>{formatMoney(detail.payment?.amount)}</strong></div>
                      <div>Phí tất toán ghi nhận: <strong>{formatMoney(detail.payment?.earlySettlementFeeAmount)}</strong></div>
                      <div className="flex items-center gap-1.5">
                        <span>Mã thanh toán:</span>
                        {detail.payment?.id || detail.paymentId ? (
                          <CopyableId id={detail.payment?.id ?? detail.paymentId ?? ""} label="mã thanh toán" prefixLength={8} suffixLength={4} maxLength={16} />
                        ) : (
                          <span>—</span>
                        )}
                      </div>
                      <div>
                        Trạng thái phân bổ: <strong>{displayText(detail.payment?.allocationStatus ?? "—")}</strong>
                      </div>
                      {detail.payment?.providerSubmissionStartedAt ? (
                        <div className="sm:col-span-2 text-muted-foreground">
                          Gửi sang Core Banking Fineract lúc: {formatDate(detail.payment.providerSubmissionStartedAt)}
                        </div>
                      ) : null}
                    </div>
                    {detail.failureCode ? (
                      <div className="mt-2 rounded-md bg-rose-500/10 border border-rose-500/20 p-2 text-rose-700 dark:text-rose-400 font-medium">
                        Lỗi: {displayText(detail.failureCode)} · {detail.failureMessageSafe}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Section 4: Eligibility & Time Window */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">Điều kiện thời hạn theo kỳ hạn gốc</h3>
                    </div>
                    {detail.timeWindowSnapshot?.createdWithinAllowedWindow === true ? (
                      <Badge className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-semibold">
                        Tạo trong thời hạn cho phép
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">
                        Chưa có bằng chứng xác nhận
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-muted-foreground">Ngày giải ngân</p>
                      <p className="mt-1 font-semibold">{formatDate(detail.timeWindowSnapshot?.actualDisbursementAt)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-muted-foreground">Ngày đáo hạn gốc</p>
                      <p className="mt-1 font-semibold">{formatDate(detail.timeWindowSnapshot?.originalMaturityAt)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-muted-foreground">Hạn cuối tạo đề nghị</p>
                      <p className="mt-1 font-semibold">{formatDate(detail.timeWindowSnapshot?.requestCutoffAt)}</p>
                    </div>
                    <div className="rounded-lg border border-border p-2.5">
                      <p className="text-muted-foreground">Hết hạn đề nghị</p>
                      <p className="mt-1 font-semibold">{formatDate(detail.expiresAt)}</p>
                    </div>
                  </div>
                </div>

                {/* Section 5: Ownership Snapshot Table */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Layers className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">
                        Quyền sở hữu tại thời điểm ghi nhận ({detail.ownershipSnapshot.length})
                      </h3>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-border max-h-56 scrollbar-thin">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/40 border-b border-border font-semibold text-muted-foreground sticky top-0">
                        <tr>
                          <th className="px-3 py-2">Nhà đầu tư</th>
                          <th className="px-3 py-2">Khoản đầu tư</th>
                          <th className="px-3 py-2">Trạng thái</th>
                          <th className="px-3 py-2">Dư nợ sở hữu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {detail.ownershipSnapshot.map((row, index) => (
                          <tr key={`${String(row.investmentId)}-${index}`} className="hover:bg-muted/25 transition-colors">
                            <td className="px-3 py-2">
                              <CopyableId id={String(row.investorId)} label="mã nhà đầu tư" prefixLength={8} suffixLength={4} maxLength={14} />
                            </td>
                            <td className="px-3 py-2">
                              <CopyableId id={String(row.investmentId)} label="mã đầu tư" prefixLength={8} suffixLength={4} maxLength={14} />
                            </td>
                            <td className="px-3 py-2">
                              <Badge variant="outline" className="text-[10px]">
                                {displayText(row.status)}
                              </Badge>
                            </td>
                            <td className="px-3 py-2 font-semibold">
                              {formatCents(row.outstandingOwnershipCents)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Section 6: Platform Fee Allocation */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">Phí nền tảng & Phân bổ cho nhà đầu tư</h3>
                    </div>
                    <Badge variant="outline" className="text-xs font-semibold">
                      Tổng phí: {formatMoney(detail.platformFeeTotal)}
                    </Badge>
                  </div>

                  <div className="rounded-lg border border-border p-3 text-xs flex flex-wrap items-center justify-between gap-2 bg-muted/20">
                    <span>
                      Ghi nhận phí gốc người vay đã trả: <strong>{displayText(detail.platformFeeLedger?.status ?? "MISSING")}</strong>
                    </span>
                    <span>Số tiền: <strong>{formatMoney(detail.platformFeeLedger?.feeAmount)}</strong></span>
                    {detail.platformFeeLedger?.lastFailureCode ? (
                      <span className="text-destructive font-medium">Lỗi: {detail.platformFeeLedger.lastFailureCode}</span>
                    ) : null}
                  </div>

                  {detail.platformFeeAllocations.length ? (
                    <div className="overflow-x-auto rounded-lg border border-border max-h-56 scrollbar-thin">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 border-b border-border font-semibold text-muted-foreground sticky top-0">
                          <tr>
                            <th className="px-3 py-2">Nhà đầu tư nhận phí</th>
                            <th className="px-3 py-2">Số tiền</th>
                            <th className="px-3 py-2">Trạng thái</th>
                            <th className="px-3 py-2">Mã giao dịch</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {detail.platformFeeAllocations.map((row, index) => (
                            <tr key={`${String(row.investorId)}-${index}`} className="hover:bg-muted/25 transition-colors">
                              <td className="px-3 py-2">
                                <CopyableId id={String(row.investorId)} label="mã nhà đầu tư" prefixLength={8} suffixLength={4} maxLength={14} />
                              </td>
                              <td className="px-3 py-2 font-semibold">{formatMoney(row.amount)}</td>
                              <td className="px-3 py-2">
                                <Badge variant="outline" className="text-[10px]">
                                  {displayText(String(row.status))}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                                {String(row.movementId ?? "—")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic py-1">Chưa có phân bổ phí nền tảng.</p>
                  )}
                </div>

                {/* Section 7: Principal & Interest Settlement Allocations */}
                <div className="p-4 sm:p-5 border-b border-border/70 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Wallet className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">Phân bổ gốc và lãi khi tất toán</h3>
                    </div>
                  </div>

                  {detail.payment?.settlementAllocations?.length ? (
                    <div className="overflow-x-auto rounded-lg border border-border max-h-56 scrollbar-thin">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 border-b border-border font-semibold text-muted-foreground sticky top-0">
                          <tr>
                            <th className="px-3 py-2">Khoản đầu tư</th>
                            <th className="px-3 py-2">Nhà đầu tư thụ hưởng</th>
                            <th className="px-3 py-2">Tiền gốc</th>
                            <th className="px-3 py-2">Lãi phát sinh</th>
                            <th className="px-3 py-2">Bù đắp tất toán</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {detail.payment.settlementAllocations.map((row, index) => (
                            <tr key={index} className="hover:bg-muted/25 transition-colors">
                              <td className="px-3 py-2">
                                <CopyableId id={String(row.investmentId)} label="mã đầu tư" prefixLength={8} suffixLength={4} maxLength={14} />
                              </td>
                              <td className="px-3 py-2">
                                {row.beneficiaryInvestorId ? (
                                  <CopyableId id={String(row.beneficiaryInvestorId)} label="mã thụ hưởng" prefixLength={8} suffixLength={4} maxLength={14} />
                                ) : (
                                  <span>—</span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-semibold">{formatMoney(row.principal)}</td>
                              <td className="px-3 py-2">{formatMoney(row.interest)}</td>
                              <td className="px-3 py-2 font-medium text-emerald-600 dark:text-emerald-400">
                                {formatMoney(row.compensation)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      Chưa phát sinh dữ liệu phân bổ (chờ hoàn tất thanh toán từ phía người vay).
                    </div>
                  )}
                </div>

                {/* Section 8: Financial Movements */}
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <History className="size-4 text-primary" />
                      <h3 className="text-sm font-semibold text-foreground">
                        Biến động tài chính ({detail.movements.length})
                      </h3>
                    </div>
                  </div>

                  {detail.movements.length ? (
                    <div className="space-y-2">
                      {detail.movements.map((row) => (
                        <div
                          key={row.id}
                          className="grid gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:grid-cols-[1fr_auto] items-center"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 font-semibold">
                              <span>{displayText(row.type)}</span>
                              <Badge variant="outline" className={`text-[10px] ${settlementStatusTone(row.status)}`}>
                                {displayText(row.status)}
                              </Badge>
                              <CopyableId id={row.id} label="mã giao dịch" prefixLength={8} suffixLength={4} maxLength={16} />
                            </div>
                            <p className="text-muted-foreground">
                              <span title={row.fromUserId ?? "Tài khoản lưu ký"}>
                                {row.fromUserId ? `${row.fromUserId.slice(0, 8)}…` : "Tài khoản lưu ký"}
                              </span>{" "}
                              →{" "}
                              <span title={row.toUserId ?? "Tài khoản lưu ký"}>
                                {row.toUserId ? `${row.toUserId.slice(0, 8)}…` : "Tài khoản lưu ký"}
                              </span>
                              {row.idempotencyKey ? ` · Khóa chống trùng: ${row.idempotencyKey.slice(0, 10)}…` : ""}
                            </p>
                            <p className="text-muted-foreground text-[11px]">
                              Mã nguồn Core: {row.fineractTransactionId ?? "—"} · {row.errorCode ?? "Không có lỗi"}
                            </p>
                          </div>
                          <strong className="text-sm sm:text-right font-bold text-foreground">
                            {formatMoney(row.amount)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                      Chưa có giao dịch biến động tài chính ghi nhận.
                    </div>
                  )}
                </div>

                {/* Section 9: Technical & Audit Collapsible */}
                <div className="border-t border-border/80 px-4 sm:px-5 py-3 bg-muted/15">
                  <button
                    type="button"
                    onClick={() => setShowTechnicalDetails((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <span>Thông tin kỹ thuật và bằng chứng kiểm toán</span>
                    <ChevronDown className={`size-4 transition-transform duration-200 ${showTechnicalDetails ? "rotate-180" : ""}`} />
                  </button>

                  {showTechnicalDetails ? (
                    <div className="mt-3 space-y-3 pt-3 border-t border-border/40 text-xs">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã đề nghị:</span>
                          <CopyableId id={detail.id} label="mã đề nghị" prefixLength={10} suffixLength={6} maxLength={18} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã khoản vay:</span>
                          <CopyableId id={detail.loanId} label="mã khoản vay" prefixLength={10} suffixLength={6} maxLength={18} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã người đề nghị:</span>
                          <CopyableId id={detail.initiatorInvestorId} label="mã người đề nghị" prefixLength={10} suffixLength={6} maxLength={18} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã người vay:</span>
                          <CopyableId id={detail.borrowerId} label="mã người vay" prefixLength={10} suffixLength={6} maxLength={18} />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã khoản đầu tư khởi tạo:</span>
                          <CopyableId id={detail.initiatingInvestmentId} label="mã đầu tư khởi tạo" prefixLength={10} suffixLength={6} maxLength={18} />
                        </div>
                      </div>

                      {/* Agreement Evidence */}
                      {detail.agreementEvidence.length ? (
                        <div className="pt-2 border-t border-border/30 space-y-1">
                          <p className="font-semibold text-muted-foreground">Bằng chứng thỏa thuận:</p>
                          {detail.agreementEvidence.map((ev, index) => {
                            const hash = String(ev.quoteHash ?? ev.termsHash ?? "");
                            return (
                              <div key={index} className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                                <span>{displayText(String(ev.event))} · {formatDate(ev.at)}</span>
                                <span className="font-mono">
                                  {hash ? `${hash.slice(0, 10)}…${hash.slice(-6)}` : "—"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Section 10: Staff Reconciliation Action Card */}
                {recoverable(detail.status) ? (
                  <div className="p-4 sm:p-5 border-t border-amber-500/20 bg-amber-500/5 space-y-3">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-semibold text-sm">
                      <ShieldCheck className="size-4" />
                      <h4>Khu vực đối soát chống xử lý trùng cho nhân viên</h4>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Không biểu quyết thay nhà đầu tư. Khi thử lại, hệ thống sử dụng dự toán và mã chống xử lý trùng của giao dịch ban đầu.
                    </p>
                    <div className="space-y-2">
                      <label htmlFor="settlement-reconcile-reason" className="text-xs font-semibold">
                        Lý do tiếp tục đối soát <span className="text-destructive">*</span>
                      </label>
                      <input
                        id="settlement-reconcile-reason"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Nêu rõ kiểm tra đã thực hiện (tối thiểu 5 ký tự)"
                        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </div>
                    <Button
                      onClick={() => void reconcile()}
                      disabled={
                        busy ||
                        detailLoading ||
                        detail?.id !== selectedId ||
                        !hasPermission("INVESTOR_RETURN_RECONCILE") ||
                        reason.trim().length < 5
                      }
                      size="sm"
                      className="gap-1.5 text-xs"
                    >
                      {busy ? "Đang xử lý đối soát…" : "Tiếp tục đối soát chống xử lý trùng"}
                    </Button>
                  </div>
                ) : null}
              </Card>
            </>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
