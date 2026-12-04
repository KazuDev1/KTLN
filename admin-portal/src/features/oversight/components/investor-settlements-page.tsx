"use client";

import { displayError } from "@/lib/display-error";
import { displayText } from "@/lib/display-labels";
import { createLatestRequest } from "@/lib/latest-request";
import { formatMoney, formatDate, formatCents } from "@/lib/business-format";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Layers,
  PieChart,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Vote,
  Wallet,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyableId } from "@/components/ui/copyable-id";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  const listRequest = useRef(createLatestRequest());
  const detailTrigger = useRef<HTMLButtonElement | null>(null);
  const mutationLock = useRef(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<InvestorSettlementDetail | null>(null);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    const isCurrent = listRequest.current.begin(status);
    setLoading(true);
    setError("");
    try {
      const result = await getStaffInvestorSettlementRequests(accessToken, status || undefined);
      if (isCurrent()) setItems(result);
    } catch (caught) {
      if (!isCurrent()) return;
      setError(
        caught instanceof Error ? displayError(caught.message) : "Không tải được danh sách đề nghị tất toán."
      );
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [accessToken, status]);

  const loadDetail = useCallback(async (id: string) => {
    const isCurrent = latestRequest.current.begin(id);
    setDetail(null);
    setReason("");
    setDetailError("");
    if (!accessToken || !id) {
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    try {
      const response = await getStaffInvestorSettlementDetail(accessToken, id);
      if (isCurrent()) setDetail(response);
    } catch (caught) {
      if (isCurrent())
        setDetailError(caught instanceof Error ? displayError(caught.message) : "Không tải được chi tiết.");
    } finally {
      if (isCurrent()) setDetailLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void Promise.resolve().then(loadList);
    const gate = listRequest.current;
    return () => gate.invalidate();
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
    setDetailError("");
    try {
      await reconcileStaffInvestorSettlement(accessToken, selectedId, reason);
      await Promise.all([loadList(), loadDetail(selectedId)]);
      setReason("");
    } catch (caught) {
      setDetailError(caught instanceof Error ? displayError(caught.message) : "Không thể tiếp tục đối soát.");
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visibleItems = query
    ? items.filter((item) => [item.id, item.loanId, item.borrowerName, item.initiatorName, item.loanReferenceCode, item.loanPurpose]
        .some((value) => value?.toLowerCase().includes(query)))
    : items;
  const quote = detail?.quoteSnapshot ?? detail?.previewSnapshot ?? {};
  const participantName = (id: unknown) => detail?.participantNames?.[String(id)] || "Chưa có tên";
  const investmentReference = (id: unknown) => detail?.investmentReferenceCodes?.[String(id)] || "—";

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

      <Card className="min-w-0 gap-0 overflow-hidden border-border py-0 shadow-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-semibold">Danh sách đề nghị</CardTitle>
            <Badge variant="secondary" aria-live="polite">{visibleItems.length}</Badge>
          </div>
          <div className="relative w-full sm:max-w-72">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Tìm đề nghị tất toán"
              placeholder="Tìm tên, mã khoản vay…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
        </CardHeader>
        <Table aria-label="Danh sách đề nghị tất toán sớm" aria-busy={loading} className="min-w-[960px]">
          <TableHeader className="bg-muted/55">
            <TableRow>
              <TableHead>Người vay</TableHead>
              <TableHead>Khoản vay</TableHead>
              <TableHead>Nhà đầu tư đề nghị</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Dự toán tất toán</TableHead>
              <TableHead className="text-right">Tỷ lệ đồng ý</TableHead>
              <TableHead>Ngày tạo</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading || error || visibleItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-32 text-center text-muted-foreground">
                  {loading ? "Đang tải danh sách đề nghị…" : error ? "Tải lại để xem danh sách." : query ? "Không tìm thấy đề nghị phù hợp." : "Không có đề nghị tất toán sớm."}
                </TableCell>
              </TableRow>
            ) : visibleItems.map((item) => {
              const itemQuote = item.quoteSnapshot ?? item.previewSnapshot ?? {};
              const estimatedPayable = itemQuote.totalBorrowerPayable ?? itemQuote.estimatedSettlementAmount;
              return (
                <TableRow key={item.id} data-state={selectedId === item.id ? "selected" : undefined}>
                  <TableCell className="font-medium">{item.borrowerName || "Chưa có tên"}</TableCell>
                  <TableCell className="max-w-64">
                    <div className="font-medium">{item.loanReferenceCode || "Khoản vay"}</div>
                    {item.loanPurpose && <div className="truncate text-xs text-muted-foreground" title={item.loanPurpose}>{item.loanPurpose}</div>}
                  </TableCell>
                  <TableCell>{item.initiatorName || "Chưa có tên"}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`whitespace-nowrap ${settlementStatusTone(item.status)}`}>{displayText(item.status)}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                    {estimatedPayable == null ? "—" : formatMoney(estimatedPayable)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {item.votingSummary ? `${Number(item.votingSummary.approvedVotingPowerPercent).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%` : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(item.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Xem chi tiết đề nghị của ${item.borrowerName || item.loanReferenceCode || "khoản vay"}`}
                      onClick={(event) => {
                        detailTrigger.current = event.currentTarget;
                        latestRequest.current.select(item.id);
                        setDetail(null);
                        setDetailError("");
                        setDetailLoading(true);
                        setShowTechnicalDetails(false);
                        setSelectedId(item.id);
                      }}
                    >
                      Chi tiết <ChevronRight aria-hidden="true" className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      <Sheet open={Boolean(selectedId)} onOpenChange={(open) => {
        if (!open && !mutationLock.current) {
          latestRequest.current.invalidate();
          setSelectedId("");
        }
      }}>
        <SheetContent
          className="w-full gap-0 sm:w-[min(100%,72rem)] sm:max-w-[72rem]"
          onCloseAutoFocus={(event) => {
            if (detailTrigger.current?.isConnected) {
              event.preventDefault();
              detailTrigger.current.focus();
            }
          }}
        >
          <SheetHeader className="shrink-0 border-b px-5 pr-12">
            <SheetTitle>Chi tiết đề nghị tất toán</SheetTitle>
            <SheetDescription>Biểu quyết, dự toán và kết quả thanh toán.</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-muted/15 p-4 sm:p-5">
            {detailError && (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {detailError}
                {!detail && !detailLoading && (
                  <Button type="button" variant="outline" size="sm" className="ml-3" onClick={() => void loadDetail(selectedId)}>Thử lại</Button>
                )}
              </div>
            )}
            {detailLoading || (detail && detail.id !== selectedId) ? (
              <div role="status" className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
                <RefreshCw aria-hidden="true" className="size-4 animate-spin text-primary" />
                Đang tải chi tiết đề nghị…
              </div>
            ) : detail ? (

            <>
              {/* Section 1: Overview Banner Card */}
              <Card className="overflow-hidden shadow-xs border-border">
                <div className="border-b border-border bg-muted/35 p-4 sm:p-5">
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
                      <span className="font-medium">{detail.loanReferenceCode || detail.loanPurpose || "Xem khoản vay"}</span>
                      <Button asChild size="sm" variant="ghost" className="h-6 w-6 p-0">
                        <Link href={`/loans/${encodeURIComponent(detail.loanId)}`} title="Mở chi tiết khoản vay">
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex items-center justify-between sm:justify-start gap-1.5">
                      <span className="text-muted-foreground">Người đề nghị:</span>
                      <span className="font-medium">{detail.initiatorName || participantName(detail.initiatorInvestorId)}</span>
                      <Button asChild size="sm" variant="ghost" className="h-6 w-6 p-0">
                        <Link href={`/investors/${encodeURIComponent(detail.initiatorInvestorId)}`} title="Mở hồ sơ nhà đầu tư">
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex items-center justify-between sm:justify-start gap-1.5">
                      <span className="text-muted-foreground">Người vay:</span>
                      <span className="font-medium">{detail.borrowerName || participantName(detail.borrowerId)}</span>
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
                      <div className="overflow-hidden rounded-lg border border-border">
                        <Table className="text-xs">
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead>Nhà đầu tư</TableHead>
                              <TableHead className="text-right">Dư nợ sở hữu</TableHead>
                              <TableHead className="text-right">Tỷ lệ biểu quyết</TableHead>
                              <TableHead>Quyết định</TableHead>
                              <TableHead>Thời điểm</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {detail.voters.map((voter, index) => {
                              const decision = String(voter.decision ?? "PENDING");
                              const isApproved = decision === "APPROVE" || decision === "APPROVED";
                              const isRejected = decision === "REJECT" || decision === "REJECTED";
                              return (
                                <TableRow key={`${String(voter.investorId)}-${index}`}>
                                  <TableCell>
                                    <span className="font-medium">{participantName(voter.investorId)}</span>
                                  </TableCell>
                                  <TableCell className="text-right font-medium tabular-nums">{formatCents(voter.outstandingOwnershipCents)}</TableCell>
                                  <TableCell className="text-right font-semibold tabular-nums">{String(voter.votingPowerPercent ?? "—")}%</TableCell>
                                  <TableCell>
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
                                  </TableCell>
                                  <TableCell className="text-muted-foreground">{formatDate(voter.votedAt)}</TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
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
                        <strong>{detail.payment?.referenceCode || "—"}</strong>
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

                  <div className="max-h-56 overflow-y-auto rounded-lg border border-border scrollbar-thin">
                    <Table className="text-xs">
                      <TableHeader className="sticky top-0 bg-card">
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Nhà đầu tư</TableHead>
                          <TableHead>Khoản đầu tư</TableHead>
                          <TableHead>Trạng thái</TableHead>
                          <TableHead className="text-right">Dư nợ sở hữu</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.ownershipSnapshot.map((row, index) => (
                          <TableRow key={`${String(row.investmentId)}-${index}`}>
                            <TableCell>
                              {participantName(row.investorId)}
                            </TableCell>
                            <TableCell>
                              {investmentReference(row.investmentId)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="text-[10px]">
                                {displayText(row.status)}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">
                              {formatCents(row.outstandingOwnershipCents)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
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
                    <div className="max-h-56 overflow-y-auto rounded-lg border border-border scrollbar-thin">
                      <Table className="text-xs">
                        <TableHeader className="sticky top-0 bg-card">
                          <TableRow className="hover:bg-transparent">
                            <TableHead>Nhà đầu tư nhận phí</TableHead>
                            <TableHead className="text-right">Số tiền</TableHead>
                            <TableHead>Trạng thái</TableHead>
                            <TableHead>Mã giao dịch</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.platformFeeAllocations.map((row, index) => (
                            <TableRow key={`${String(row.investorId)}-${index}`}>
                              <TableCell>
                                {participantName(row.investorId)}
                              </TableCell>
                              <TableCell className="text-right font-semibold tabular-nums">{formatMoney(row.amount)}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className="text-[10px]">
                                  {displayText(String(row.status))}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-mono text-[11px] text-muted-foreground">
                                {String(row.movementId ?? "—")}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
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
                    <div className="max-h-56 overflow-y-auto rounded-lg border border-border scrollbar-thin">
                      <Table className="text-xs">
                        <TableHeader className="sticky top-0 bg-card">
                          <TableRow className="hover:bg-transparent">
                            <TableHead>Khoản đầu tư</TableHead>
                            <TableHead>Nhà đầu tư thụ hưởng</TableHead>
                            <TableHead className="text-right">Tiền gốc</TableHead>
                            <TableHead className="text-right">Lãi phát sinh</TableHead>
                            <TableHead className="text-right">Bù đắp tất toán</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.payment.settlementAllocations.map((row, index) => (
                            <TableRow key={index}>
                              <TableCell>
                                {investmentReference(row.investmentId)}
                              </TableCell>
                              <TableCell>
                                {row.beneficiaryInvestorId ? (
                                  <span>{participantName(row.beneficiaryInvestorId)}</span>
                                ) : (
                                  <span>—</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right font-semibold tabular-nums">{formatMoney(row.principal)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatMoney(row.interest)}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatMoney(row.compensation)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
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
                            </div>
                            <p className="text-muted-foreground">
                              <span>
                                {row.fromUserId ? participantName(row.fromUserId) : "Tài khoản lưu ký"}
                              </span>{" "}
                              →{" "}
                              <span>
                                {row.toUserId ? participantName(row.toUserId) : "Tài khoản lưu ký"}
                              </span>
                            </p>
                            {row.errorCode && <p className="text-destructive">{displayText(row.errorCode)}</p>}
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
                    aria-expanded={showTechnicalDetails}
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
                        {(detail.payment?.id || detail.paymentId) && (
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">ID thanh toán:</span>
                            <CopyableId id={detail.payment?.id ?? detail.paymentId ?? ""} label="ID thanh toán" prefixLength={10} suffixLength={6} maxLength={18} />
                          </div>
                        )}
                      </div>
                      {detail.movements.length > 0 && (
                        <div className="space-y-2 border-t pt-2">
                          {detail.movements.map((row) => (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1" key={row.id}>
                              <CopyableId id={row.id} label="ID biến động tài chính" prefixLength={8} suffixLength={4} />
                              {row.fineractTransactionId && <span>Core: {row.fineractTransactionId}</span>}
                              {row.idempotencyKey && <CopyableId id={row.idempotencyKey} label="khóa chống trùng" prefixLength={10} suffixLength={6} />}
                            </div>
                          ))}
                        </div>
                      )}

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
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </PageContainer>
  );
}
