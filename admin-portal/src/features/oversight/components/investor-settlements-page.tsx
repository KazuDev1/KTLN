"use client";
import { displayError } from "@/lib/display-error";
import { displayText } from "@/lib/display-labels";
import { createLatestRequest } from "@/lib/latest-request";
import { formatMoney, formatDate, formatCents } from "@/lib/business-format";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import {
  getStaffInvestorSettlementDetail,
  getStaffInvestorSettlementRequests,
  reconcileStaffInvestorSettlement,
} from "../services/oversight-api";
import type { InvestorSettlementDetail, InvestorSettlementRequestItem } from "../types";


const recoverable = (status: string) => ["SETTLING", "RECONCILIATION_REQUIRED", "FAILED", "STALE_REQUIRES_REVIEW"].includes(status);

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

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true); setError("");
    try {
      const result = await getStaffInvestorSettlementRequests(accessToken, status || undefined);
      setItems(result);
      setSelectedId((current) => current && result.some((item) => item.id === current) ? current : result[0]?.id ?? "");
    } catch (caught) { setError(caught instanceof Error ? displayError(caught.message) : "Không tải được danh sách đề nghị tất toán."); }
    finally { setLoading(false); }
  }, [accessToken, status]);

  const loadDetail = useCallback(async (id: string) => {
    const isCurrent = latestRequest.current.begin(id);
    setDetail(null); setReason('');
    if (!accessToken || !id) return;
    setDetailLoading(true);
    try {
      const response = await getStaffInvestorSettlementDetail(accessToken, id);
      if (isCurrent()) setDetail(response);
    } catch (caught) {
      if (isCurrent()) setError(caught instanceof Error ? displayError(caught.message) : 'Không tải được chi tiết.');
    } finally { if (isCurrent()) setDetailLoading(false); }
  }, [accessToken]);

  useEffect(() => { void Promise.resolve().then(loadList); }, [loadList]);
  useEffect(() => { const gate = latestRequest.current; let cancelled = false; void Promise.resolve().then(() => { if (!cancelled) return loadDetail(selectedId); }); return () => { cancelled = true; gate.invalidate(); }; }, [loadDetail, selectedId]);

  const reconcile = async () => {
    if (!accessToken || !selectedId || detail?.id !== selectedId || detailLoading || mutationLock.current || !hasPermission("INVESTOR_RETURN_RECONCILE") || reason.trim().length < 5) return;
    mutationLock.current = true;
    setBusy(true); setError("");
    try {
      await reconcileStaffInvestorSettlement(accessToken, selectedId, reason);
      await Promise.all([loadList(), loadDetail(selectedId)]);
      setReason("");
    } catch (caught) { setError(caught instanceof Error ? displayError(caught.message) : "Không thể tiếp tục đối soát."); }
    finally { mutationLock.current = false; setBusy(false); }
  };

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const quote = detail?.quoteSnapshot ?? detail?.previewSnapshot ?? {};

  return <PageContainer>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Đề nghị tất toán sớm từ nhà đầu tư</h1><p className="mt-1 text-sm text-muted-foreground">Giám sát chỉ đọc; nhân viên không thể biểu quyết thay nhà đầu tư.</p></div>
      <div className="flex gap-2">
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-9 rounded-md border border-border bg-card px-3 text-sm">
          <option value="">Tất cả trạng thái</option>
          {["INVESTOR_VOTING", "WAITING_BORROWER", "BORROWER_REJECTED", "REJECTED_BY_INVESTORS", "SETTLING", "COMPLETED", "CANCELLED", "EXPIRED", "FAILED", "STALE_REQUIRES_REVIEW", "RECONCILIATION_REQUIRED"].map((item) => <option key={item} value={item}>{displayText(item)}</option>)}
        </select>
        <Button variant="outline" size="sm" onClick={() => void loadList()} disabled={loading}><RefreshCw className="size-4" />Tải lại</Button>
      </div>
    </div>
    {error ? <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
    <div className="grid gap-4 xl:grid-cols-[minmax(300px,0.72fr)_minmax(0,1.6fr)]">
      <Card className="min-h-[32rem]">
        <CardHeader><CardTitle>Yêu cầu ({items.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Đang tải…</p> : null}
          {!loading && !items.length ? <p className="py-8 text-center text-sm text-muted-foreground">Chưa có đề nghị.</p> : null}
          {items.map((item) => <button key={item.id} disabled={busy} onClick={() => { latestRequest.current.select(item.id); setDetail(null); setReason(""); setSelectedId(item.id); }} className={`w-full rounded-md border p-3 text-left ${selectedId === item.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}>
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs">{item.id}</span><Badge variant="outline">{displayText(item.status)}</Badge></div>
            <p className="mt-2 text-sm">Khoản vay: <span className="font-mono">{item.loanId}</span></p>
            <p className="text-xs text-muted-foreground">Người đề nghị {item.initiatorInvestorId} · {formatDate(item.createdAt)}</p>
          </button>)}
        </CardContent>
      </Card>
      <Card className="min-h-[32rem]">
        <CardHeader><CardTitle>Chi tiết và audit evidence</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {!selected || !detail || detail.id !== selectedId || detailLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Chọn một đề nghị để xem chi tiết.</p> : <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Info title="Nguồn và trạng thái">
                <p>Người đề nghị: <code>{detail.initiatorInvestorId}</code></p><p>Người đề nghị tất toán: {displayText(detail.settlementInitiator)}</p><p>Người vay: <code>{detail.borrowerId}</code></p><p>Khoản vay: <code>{detail.loanId}</code></p><p>Trạng thái: <strong>{displayText(detail.status)}</strong></p><p>Hết hạn: {formatDate(detail.expiresAt)}</p><p>Thanh toán: <code>{detail.payment?.id ?? detail.paymentId ?? "—"}</code> · {displayText(detail.payment?.status ?? "—")}</p><p>Số tiền thanh toán / phí tất toán sớm: {formatMoney(detail.payment?.amount)} / {formatMoney(detail.payment?.earlySettlementFeeAmount)}</p><p>Phân bổ nhà đầu tư: {displayText(detail.payment?.allocationStatus ?? "—")} · Gửi sang Fineract {formatDate(detail.payment?.providerSubmissionStartedAt)}</p>
                {detail.failureCode ? <p className="text-destructive">{detail.failureCode} · {detail.failureMessageSafe}</p> : null}
              </Info>
              <Info title="Dự toán và quyết định người vay">
                <p>Gốc: {formatMoney(quote.principal ?? quote.outstandingPrincipal)}</p><p>Lãi thường: {formatMoney(quote.normalInterest)}</p><p>Phí phạt: {formatMoney(quote.overdueObligations)}</p><p>Phí tất toán trước hạn: {formatMoney(quote.earlySettlementFee)}</p><p>Phí nền tảng người vay đã trả: {formatMoney(quote.borrowerPlatformFee)}</p><p>Người vay phải trả: {formatMoney(quote.totalBorrowerPayable ?? quote.estimatedSettlementAmount)}</p>
                <p>Quyết định: {displayText(String(detail.borrowerDecision?.decision ?? "PENDING"))}</p><p>Ngày quyết định: {formatDate(detail.borrowerDecision?.decidedAt)}</p>
              </Info>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <Info title="Thời hạn tạo đề nghị theo kỳ hạn gốc">
                <p>Giải ngân: {formatDate(detail.timeWindowSnapshot?.actualDisbursementAt)}</p>
                <p>Ngày đáo hạn gốc: {formatDate(detail.timeWindowSnapshot?.originalMaturityAt)}</p>
                <p>Hạn cuối tạo: {formatDate(detail.timeWindowSnapshot?.requestCutoffAt)}</p>
                <p>Tạo trong thời hạn: {detail.timeWindowSnapshot?.createdWithinAllowedWindow === true ? "Có" : "Chưa có bằng chứng đã ghi nhận"}</p>
              </Info>
              <Info title="Quyền sở hữu tại thời điểm hiện tại">
                <div className="max-h-56 space-y-1 overflow-auto">{detail.ownershipSnapshot.map((row, index) => <p key={`${String(row.investmentId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {displayText(row.status)} · {String(row.investmentId)} · {String(row.outstandingOwnershipCents)} đơn vị 1/100 đồng</p>)}</div>
              </Info>
              <Info title="Biểu quyết">
                <p>Vốn đồng ý: {formatCents(detail.votingSummary?.approvedOutstandingOwnershipCents)} / {formatCents(detail.votingSummary?.totalOutstandingOwnershipCents)} · {detail.votingSummary?.approvedVotingPowerPercent ?? "—"}%</p>
                {detail.voters.map((row, index) => <p key={`${String(row.investorId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {formatCents(row.outstandingOwnershipCents)} · {String(row.votingPowerPercent ?? "—")}% · <strong>{displayText(String(row.decision))}</strong> · {formatDate(row.votedAt)}</p>)}
              </Info>
            </div>
            <Info title="Phí nền tảng · phân bổ theo từng nhà đầu tư hiện tại">
              <p>Tổng: {formatMoney(detail.platformFeeTotal)}</p>
              <p>Ghi nhận phí gốc người vay đã trả: {displayText(detail.platformFeeLedger?.status ?? "MISSING")} · {formatMoney(detail.platformFeeLedger?.feeAmount)} · {detail.platformFeeLedger?.lastFailureCode ?? "—"}</p>
              {detail.platformFeeAllocations.map((row, index) => <p key={`${String(row.investorId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {formatMoney(row.amount)} · {displayText(String(row.status))} · giao dịch {String(row.movementId ?? "—")}</p>)}
            </Info>
            {detail.payment?.settlementAllocations?.length ? <Info title="Phân bổ gốc và lãi khi tất toán">{detail.payment.settlementAllocations.map((row, index) => <p key={index} className="break-all text-xs">Khoản đầu tư <code>{String(row.investmentId)}</code> · nhà đầu tư thụ hưởng <code>{String(row.beneficiaryInvestorId ?? "—")}</code> · tiền gốc {formatMoney(row.principal)} · lãi đã phát sinh {formatMoney(row.interest)} · bù đắp tất toán {formatMoney(row.compensation)}</p>)}</Info> : null}
            <Info title="Biến động tài chính">
              {detail.movements.length ? detail.movements.map((row) => <div key={row.id} className="grid gap-1 border-b border-border py-2 text-xs sm:grid-cols-[1fr_auto]"><div><p className="break-all font-semibold">{displayText(row.type)} · {displayText(row.status)} · <code>{row.id}</code></p><p className="break-all text-muted-foreground">{row.fromUserId ?? "Tài khoản lưu ký"} → {row.toUserId ?? "Tài khoản lưu ký"} · {row.idempotencyKey}</p><p className="text-muted-foreground">Giao dịch tại nguồn {row.fineractTransactionId ?? "—"} · {row.errorCode ?? "—"}</p></div><strong>{formatMoney(row.amount)}</strong></div>) : <p className="text-xs text-muted-foreground">Chưa có giao dịch phí nền tảng.</p>}
            </Info>
            <Info title="Bằng chứng thỏa thuận"><div className="space-y-2">{(detail.agreementEvidence ?? []).map((row, index) => <p key={index} className="break-all text-xs"><strong>{displayText(String(row.event))}</strong> · {formatDate(row.at)} · người thực hiện <code>{String(row.actorUserId ?? "—")}</code> · mã băm dự toán {String(row.quoteHash ?? row.termsHash ?? "—")}</p>)}</div></Info>
            {recoverable(detail.status) ? <div className="space-y-2 rounded-md border border-warning/30 bg-warning/5 p-3">
              <label htmlFor="settlement-reconcile-reason" className="text-sm font-semibold">Lý do đối soát</label>
              <input id="settlement-reconcile-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Nêu kiểm tra đã thực hiện" className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm" />
              <Button onClick={() => void reconcile()} disabled={busy || detailLoading || detail?.id !== selectedId || !hasPermission("INVESTOR_RETURN_RECONCILE") || reason.trim().length < 5}>{busy ? "Đang đối soát…" : "Tiếp tục đối soát chống xử lý trùng"}</Button>
              <p className="text-xs text-muted-foreground"><ShieldCheck className="mr-1 inline size-3" />Không biểu quyết thay nhà đầu tư. Khi thử lại, hệ thống dùng dự toán và mã chống xử lý trùng của giao dịch ban đầu.</p>
            </div> : null}
          </>}
        </CardContent>
      </Card>
    </div>
  </PageContainer>;
}

function Info({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-1 rounded-md border border-border p-3 text-sm"><h3 className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary" />{title}</h3>{children}</section>;
}
