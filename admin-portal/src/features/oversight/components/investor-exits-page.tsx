"use client";
import { displayError } from "@/lib/display-error";
import { displayText } from "@/lib/display-labels";
import { createLatestRequest } from "@/lib/latest-request";
import { formatDate } from "@/lib/business-format";
import { formatMoney } from "@/lib/business-format";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, RefreshCw, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import {
  getStaffInvestorExitDetail,
  getStaffInvestorExits,
  reconcileStaffInvestorExit,
} from "../services/oversight-api";
import type { InvestorExitDetail, InvestorExitRequestItem } from "../types";
import { canReconcileInvestorExit, isInvestorExitRecoverable } from "./investor-exits-actions";







function statusTone(status: string) {
  if (status === "COMPLETED") return "border-success/30 bg-success/10 text-success";
  if (["PAYMENT_PENDING", "TRANSFER_PENDING", "MATCHED"].includes(status)) return "border-warning/30 bg-warning/10 text-warning";
  if (["FAILED", "EXPIRED", "CANCELLED"].includes(status)) return "border-destructive/30 bg-destructive/10 text-destructive";
  return "border-border bg-muted text-muted-foreground";
}

function Evidence({ title, value }: { title: string; value: Record<string, unknown> | null }) {
  return (
    <div className="rounded-md border border-border bg-muted/30 p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-primary" />{title}</div>
      {value ? (
        <dl className="grid gap-1 text-xs text-muted-foreground">
          <div>Thời điểm: {formatDate(String(value.acceptedAt ?? ""))}</div>
          <div>Phiên bản điều khoản: {String(value.termsVersion ?? "—")}</div>
          <div>Phương thức: {String(value.securityMethod ?? "—")}</div>
          <div className="break-all">Mã băm: {String(value.termsHash ?? "—")}</div>
        </dl>
      ) : <p className="text-xs text-muted-foreground">Chưa có xác nhận.</p>}
    </div>
  );
}

export function InvestorExitsPage() {
  const { accessToken, hasPermission } = useAuth();
  const [items, setItems] = useState<InvestorExitRequestItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const latestRequest = useRef(createLatestRequest());
  const mutationLock = useRef(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<InvestorExitDetail | null>(null);
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const result = await getStaffInvestorExits(accessToken, status || undefined);
      setItems(result);
      setSelectedId((current) => current && result.some((item) => item.id === current) ? current : result[0]?.id ?? "");
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không tải được danh sách chuyển nhượng.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, status]);

  const loadDetail = useCallback(async (id: string) => {
    const isCurrent = latestRequest.current.begin(id);
    setDetail(null); setReason('');
    if (!accessToken || !id) return;
    setDetailLoading(true);
    try {
      const response = await getStaffInvestorExitDetail(accessToken, id);
      if (isCurrent()) setDetail(response);
    } catch (caught) {
      if (isCurrent()) setError(caught instanceof Error ? displayError(caught.message) : 'Không tải được chi tiết.');
    } finally { if (isCurrent()) setDetailLoading(false); }
  }, [accessToken]);

  useEffect(() => { void Promise.resolve().then(loadList); }, [loadList]);
  useEffect(() => { const gate = latestRequest.current; let cancelled = false; void Promise.resolve().then(() => { if (!cancelled) return loadDetail(selectedId); }); return () => { cancelled = true; gate.invalidate(); }; }, [loadDetail, selectedId]);

  const reconcile = async () => {
    if (!accessToken || !selectedId || detail?.request.id !== selectedId || detailLoading || mutationLock.current || !hasPermission("FINANCIAL_ORCHESTRATION") || reason.trim().length < 5) return;
    mutationLock.current = true;
    setBusy(true);
    setError("");
    try {
      await reconcileStaffInvestorExit(accessToken, selectedId, reason);
      await Promise.all([loadList(), loadDetail(selectedId)]);
      setReason("");
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không thể tiếp tục đối soát chuyển nhượng.");
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const selected = items.find((item) => item.id === selectedId) ?? null;

  return (
    <PageContainer>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Chuyển nhượng vị thế đầu tư</h1>
          <p className="mt-1 text-sm text-muted-foreground">Theo dõi đề nghị chuyển nhượng, xác nhận hai bên và dòng tiền qua tài khoản lưu ký.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-9 rounded-md border border-border bg-card px-3 text-sm">
            <option value="">Tất cả trạng thái</option>
            {["LISTED", "MATCHED", "PAYMENT_PENDING", "TRANSFER_PENDING", "COMPLETED", "CANCELLED", "EXPIRED", "FAILED"].map((item) => <option key={item} value={item}>{displayText(item)}</option>)}
          </select>
          <Button variant="outline" size="sm" onClick={() => void loadList()} disabled={loading}><RefreshCw className="size-4" />Tải lại</Button>
        </div>
      </div>

      {error ? <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div> : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(360px,0.85fr)_minmax(0,1.5fr)]">
        <Card>
          <CardHeader><CardTitle>Yêu cầu chuyển nhượng ({items.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {loading ? <p className="py-8 text-center text-sm text-muted-foreground">Đang tải…</p> : null}
            {!loading && items.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Chưa có yêu cầu chuyển nhượng.</p> : null}
            {items.map((item) => (
              <button key={item.id} type="button" disabled={busy} onClick={() => { latestRequest.current.select(item.id); setDetail(null); setReason(""); setSelectedId(item.id); }} className={`w-full rounded-lg border p-3 text-left transition-colors ${selectedId === item.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs">{item.id}</span>
                  <Badge className={statusTone(item.status)}>{displayText(item.status)}</Badge>
                </div>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span>Khoản vay <span className="font-mono">{item.loanId}</span></span>
                  <span className="font-semibold">{formatMoney(item.transferPrice)}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Bên bán {item.sellerInvestorId} · Buyer {item.buyerInvestorId ?? "—"}</p>
                <p className="mt-1 text-xs text-muted-foreground">Tạo lúc {formatDate(item.requestedAt)}</p>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Chi tiết và lịch sử</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {!detail || detail.request.id !== selectedId || detailLoading || !selected ? <p className="py-8 text-center text-sm text-muted-foreground">Chọn một yêu cầu để xem chi tiết.</p> : <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Listing / khoản vay</p>
                  <p className="mt-1 break-all font-mono">{detail.request.id}</p>
                  <p className="mt-1">Khoản vay: <span className="font-mono">{detail.request.loanId}</span></p>
                  <p>Khoản đầu tư: <span className="font-mono">{detail.request.investmentId}</span></p>
                </div>
                <div className="rounded-md border border-border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Giá và chủ sở hữu</p>
                  <p className="mt-1">Giá par: <strong>{formatMoney(detail.request.transferPrice)}</strong></p>
                  <p>Dư nợ tại thời điểm ghi nhận: {formatMoney(detail.request.eligiblePrincipal)}</p>
                  <p>Bên bán: <span className="font-mono">{detail.request.sellerInvestorId}</span></p>
                  <p>Bên mua: <span className="font-mono">{detail.request.buyerInvestorId ?? "—"}</span></p>
                </div>
              </div>

              {detail.transfer ? (
                <div className="rounded-md border border-primary/25 bg-primary/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">Thông tin chuyển nhượng đã ghi nhận · {detail.transfer.id}</p>
                    <Badge className={statusTone(detail.transfer.status)}>{displayText(detail.transfer.status)}</Badge>
                  </div>
                  <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                    <p>Gốc chuyển: {formatMoney(detail.transfer.principalTransferred)}</p>
                    <p>Giá mua: {formatMoney(detail.transfer.transferPrice)}</p>
                    <p>Seller trước / sau: {formatMoney(detail.transfer.sellerOutstandingBefore)} / {formatMoney(detail.transfer.sellerOutstandingAfter)}</p>
                    <p>Buyer trước / sau: {formatMoney(detail.transfer.buyerOutstandingBefore)} / {formatMoney(detail.transfer.buyerOutstandingAfter)}</p>
                    <p>Hiệu lực: {formatDate(detail.transfer.effectiveAt)}</p>
                    {detail.transfer.failureCode ? <p className="text-destructive sm:col-span-2">Cần đối soát: {detail.transfer.failureCode === "SAVINGS_ACCOUNT_NOT_ACTIVE" ? "Tài khoản đích chưa hoạt động; xử lý tài khoản rồi thử lại cùng giao dịch." : detail.transfer.failureCode}</p> : null}
                    <p className="break-all sm:col-span-2">Mã băm thỏa thuận: <span className="font-mono">{String(detail.transfer.agreementSnapshot?.agreementHash ?? "—")}</span></p>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Evidence title="Xác nhận bên bán" value={detail.sellerAcceptance} />
                <Evidence title="Xác nhận bên mua" value={detail.buyerAcceptance} />
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">Dòng tiền và tham chiếu nguồn</h3>
                {detail.timeline.length ? <div className="space-y-2">
                  {detail.timeline.map((entry) => (
                    <div key={entry.id} className="grid gap-2 rounded-md border border-border p-3 text-xs sm:grid-cols-[1fr_auto]">
                      <div>
                        <div className="flex items-center gap-2 font-semibold">
                          {entry.type === "INVESTMENT_TRANSFER_PAYMENT" ? <ArrowUpRight className="size-4 text-warning" /> : <ArrowDownLeft className="size-4 text-success" />}
                          {displayText(entry.type)} · <span className="font-mono">{entry.id}</span>
                          <Badge className={statusTone(entry.status)}>{displayText(entry.status)}</Badge>
                        </div>
                        <p className="mt-1 break-all text-muted-foreground">{entry.fromUserId ?? "Tài khoản lưu ký"} → {entry.toUserId ?? "Tài khoản lưu ký"} · {entry.idempotencyKey}</p>
                        <p className="mt-1 text-muted-foreground">Tham chiếu nguồn: {entry.providerReference ?? "—"} · {formatDate(entry.completedAt ?? entry.createdAt)}</p>
                        {entry.errorCode ? <p className="mt-1 text-destructive">{entry.errorCode}</p> : null}
                      </div>
                      <strong className="text-sm">{formatMoney(entry.amount)}</strong>
                    </div>
                  ))}
                </div> : <p className="text-sm text-muted-foreground">Chưa phát sinh bút toán.</p>}
              </div>

              {hasPermission("FINANCIAL_ORCHESTRATION") && isInvestorExitRecoverable(detail.request.status) ? (
                <div className="space-y-2 rounded-md border border-warning/30 bg-warning/5 p-3">
                  <label htmlFor="reconcile-reason" className="text-sm font-semibold">Lý do tiếp tục đối soát</label>
                  <input id="reconcile-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Mô tả kiểm tra đã thực hiện" className="h-10 w-full rounded-md border border-border bg-card px-3 text-sm" />
                  <Button onClick={() => void reconcile()} disabled={detailLoading || detail.request.id !== selectedId || !hasPermission("FINANCIAL_ORCHESTRATION") || !canReconcileInvestorExit(detail.request.status, reason, busy)}>
                    {busy ? "Đang xử lý…" : "Tiếp tục chuyển nhượng chống xử lý trùng"}
                  </Button>
                  <p className="text-xs text-muted-foreground">Thao tác này thử lại hai giao dịch bằng mã chống xử lý trùng ban đầu và chỉ dùng để đối soát.</p>
                </div>
              ) : null}
            </>}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
