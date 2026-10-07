"use client";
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
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không tải được danh sách đề nghị tất toán."); }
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
      if (isCurrent()) setError(caught instanceof Error ? caught.message : 'Không tải được chi tiết.');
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
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Không thể tiếp tục đối soát."); }
    finally { mutationLock.current = false; setBusy(false); }
  };

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const quote = detail?.quoteSnapshot ?? detail?.previewSnapshot ?? {};

  return <PageContainer>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Đề nghị tất toán sớm từ nhà đầu tư</h1><p className="mt-1 text-sm text-muted-foreground">Oversight chỉ đọc; staff không thể biểu quyết thay investor.</p></div>
      <div className="flex gap-2">
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-9 rounded-md border border-border bg-card px-3 text-sm">
          <option value="">Tất cả trạng thái</option>
          {["INVESTOR_VOTING", "WAITING_BORROWER", "BORROWER_REJECTED", "REJECTED_BY_INVESTORS", "SETTLING", "COMPLETED", "CANCELLED", "EXPIRED", "FAILED", "STALE_REQUIRES_REVIEW", "RECONCILIATION_REQUIRED"].map((item) => <option key={item}>{item}</option>)}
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
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs">{item.id}</span><Badge variant="outline">{item.status}</Badge></div>
            <p className="mt-2 text-sm">Loan: <span className="font-mono">{item.loanId}</span></p>
            <p className="text-xs text-muted-foreground">Initiator {item.initiatorInvestorId} · {formatDate(item.createdAt)}</p>
          </button>)}
        </CardContent>
      </Card>
      <Card className="min-h-[32rem]">
        <CardHeader><CardTitle>Chi tiết và audit evidence</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {!selected || !detail || detail.id !== selectedId || detailLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Chọn một đề nghị để xem chi tiết.</p> : <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Info title="Nguồn và trạng thái">
                <p>Initiator: <code>{detail.initiatorInvestorId}</code></p><p>Settlement initiator: {detail.settlementInitiator}</p><p>Borrower: <code>{detail.borrowerId}</code></p><p>Loan: <code>{detail.loanId}</code></p><p>State: <strong>{detail.status}</strong></p><p>Hết hạn: {formatDate(detail.expiresAt)}</p><p>Payment: <code>{detail.payment?.id ?? detail.paymentId ?? "—"}</code> · {detail.payment?.status ?? "—"}</p><p>Payment amount / early fee: {formatMoney(detail.payment?.amount)} / {formatMoney(detail.payment?.earlySettlementFeeAmount)}</p><p>Investor allocation: {detail.payment?.allocationStatus ?? "—"} · Fineract submit {formatDate(detail.payment?.providerSubmissionStartedAt)}</p>
                {detail.failureCode ? <p className="text-destructive">{detail.failureCode} · {detail.failureMessageSafe}</p> : null}
              </Info>
              <Info title="Quote / borrower decision">
                <p>Gốc: {formatMoney(quote.principal ?? quote.outstandingPrincipal)}</p><p>Lãi thường: {formatMoney(quote.normalInterest)}</p><p>Phí phạt: {formatMoney(quote.overdueObligations)}</p><p>Early settlement fee: {formatMoney(quote.earlySettlementFee)}</p><p>Borrower platform fee: {formatMoney(quote.borrowerPlatformFee)}</p><p>Borrower payable: {formatMoney(quote.totalBorrowerPayable ?? quote.estimatedSettlementAmount)}</p>
                <p>Decision: {String(detail.borrowerDecision?.decision ?? "PENDING")}</p><p>Decision at: {formatDate(detail.borrowerDecision?.decidedAt)}</p>
              </Info>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <Info title="Thời hạn tạo đề nghị theo kỳ hạn gốc">
                <p>Giải ngân: {formatDate(detail.timeWindowSnapshot?.actualDisbursementAt)}</p>
                <p>Maturity gốc: {formatDate(detail.timeWindowSnapshot?.originalMaturityAt)}</p>
                <p>Hạn cuối tạo: {formatDate(detail.timeWindowSnapshot?.requestCutoffAt)}</p>
                <p>Tạo trong thời hạn: {detail.timeWindowSnapshot?.createdWithinAllowedWindow === true ? "YES" : "Chưa có bằng chứng snapshot"}</p>
              </Info>
              <Info title="Current ownership snapshot">
                <div className="max-h-56 space-y-1 overflow-auto">{detail.ownershipSnapshot.map((row, index) => <p key={`${String(row.investmentId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {String(row.status)} · {String(row.investmentId)} · {String(row.outstandingOwnershipCents)} cents</p>)}</div>
              </Info>
              <Info title="Votes">
                <p>Vốn đồng ý: {formatCents(detail.votingSummary?.approvedOutstandingOwnershipCents)} / {formatCents(detail.votingSummary?.totalOutstandingOwnershipCents)} · {detail.votingSummary?.approvedVotingPowerPercent ?? "—"}%</p>
                {detail.voters.map((row, index) => <p key={`${String(row.investorId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {formatCents(row.outstandingOwnershipCents)} · {String(row.votingPowerPercent ?? "—")}% · <strong>{String(row.decision)}</strong> · {formatDate(row.votedAt)}</p>)}
              </Info>
            </div>
            <Info title="Platform fee · split by unique current investor">
              <p>Total: {formatMoney(detail.platformFeeTotal)}</p>
              <p>Original borrower-paid fee ledger: {detail.platformFeeLedger?.status ?? "MISSING"} · {formatMoney(detail.platformFeeLedger?.feeAmount)} · {detail.platformFeeLedger?.lastFailureCode ?? "—"}</p>
              {detail.platformFeeAllocations.map((row, index) => <p key={`${String(row.investorId)}-${index}`} className="break-all text-xs"><code>{String(row.investorId)}</code> · {formatMoney(row.amount)} · {String(row.status)} · movement {String(row.movementId ?? "—")}</p>)}
            </Info>
            {detail.payment?.settlementAllocations?.length ? <Info title="Settlement principal / earned-interest allocation">{detail.payment.settlementAllocations.map((row, index) => <p key={index} className="break-all text-xs">Investment <code>{String(row.investmentId)}</code> · beneficiary <code>{String(row.beneficiaryInvestorId ?? "—")}</code> · principal {formatMoney(row.principal)} · earned interest {formatMoney(row.interest)} · compensation {formatMoney(row.compensation)}</p>)}</Info> : null}
            <Info title="Financial movements">
              {detail.movements.length ? detail.movements.map((row) => <div key={row.id} className="grid gap-1 border-b border-border py-2 text-xs sm:grid-cols-[1fr_auto]"><div><p className="break-all font-semibold">{row.type} · {row.status} · <code>{row.id}</code></p><p className="break-all text-muted-foreground">{row.fromUserId ?? "Custody"} → {row.toUserId ?? "Custody"} · {row.idempotencyKey}</p><p className="text-muted-foreground">Provider transaction {row.fineractTransactionId ?? "—"} · {row.errorCode ?? "—"}</p></div><strong>{formatMoney(row.amount)}</strong></div>) : <p className="text-xs text-muted-foreground">Chưa có platform-fee movement.</p>}
            </Info>
            <Info title="Agreement evidence"><div className="space-y-2">{(detail.agreementEvidence ?? []).map((row, index) => <p key={index} className="break-all text-xs"><strong>{String(row.event)}</strong> · {formatDate(row.at)} · actor <code>{String(row.actorUserId ?? "—")}</code> · quote/hash {String(row.quoteHash ?? row.termsHash ?? "—")}</p>)}</div></Info>
            {recoverable(detail.status) ? <div className="space-y-2 rounded-md border border-warning/30 bg-warning/5 p-3">
              <label htmlFor="settlement-reconcile-reason" className="text-sm font-semibold">Lý do đối soát</label>
              <input id="settlement-reconcile-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Nêu kiểm tra đã thực hiện" className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm" />
              <Button onClick={() => void reconcile()} disabled={busy || detailLoading || detail?.id !== selectedId || !hasPermission("INVESTOR_RETURN_RECONCILE") || reason.trim().length < 5}>{busy ? "Đang đối soát…" : "Tiếp tục đối soát idempotent"}</Button>
              <p className="text-xs text-muted-foreground"><ShieldCheck className="mr-1 inline size-3" />Không có thao tác biểu quyết thay nhà đầu tư. Retry dùng lại quote/movement idempotency gốc.</p>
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
