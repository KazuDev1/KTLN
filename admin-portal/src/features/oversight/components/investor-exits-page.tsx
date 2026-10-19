"use client";

import { displayError } from "@/lib/display-error";
import { displayText } from "@/lib/display-labels";
import { createLatestRequest } from "@/lib/latest-request";
import { formatDate, formatMoney } from "@/lib/business-format";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileCheck2,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyableId } from "@/components/ui/copyable-id";
import { useAuth } from "@/features/auth/auth-context";
import {
  getStaffInvestorExitDetail,
  getStaffInvestorExits,
  reconcileStaffInvestorExit,
} from "../services/oversight-api";
import type { InvestorExitDetail, InvestorExitRequestItem } from "../types";
import { canReconcileInvestorExit, isInvestorExitRecoverable } from "./investor-exits-actions";

function statusTone(status: string) {
  switch (status) {
    case "COMPLETED":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold";
    case "LISTED":
      return "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold";
    case "MATCHED":
    case "PAYMENT_PENDING":
    case "TRANSFER_PENDING":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-semibold";
    case "FAILED":
    case "EXPIRED":
    case "CANCELLED":
      return "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400 font-semibold";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

function StepperItem({
  label,
  sublabel,
  completed,
  active,
}: {
  label: string;
  sublabel?: string | null;
  completed: boolean;
  active: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col items-center text-center">
      <div
        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
          completed
            ? "bg-emerald-500 text-white shadow-xs"
            : active
            ? "border-2 border-primary bg-primary/10 text-primary font-bold animate-pulse"
            : "border border-border bg-muted text-muted-foreground"
        }`}
      >
        {completed ? <CheckCircle2 className="size-4" /> : <Clock className="size-3.5" />}
      </div>
      <p className={`mt-1.5 text-xs font-medium ${completed || active ? "text-foreground" : "text-muted-foreground"}`}>
        {label}
      </p>
      {sublabel ? <p className="text-[11px] text-muted-foreground/80">{sublabel}</p> : null}
    </div>
  );
}

function EvidenceCard({
  title,
  roleLabel,
  value,
  userId,
}: {
  title: string;
  roleLabel: string;
  value: Record<string, unknown> | null;
  userId: string | null;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
      <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" />
          <h4 className="text-sm font-semibold">{title}</h4>
        </div>
        <Badge variant="outline" className={value ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border text-muted-foreground"}>
          {value ? "Đã xác nhận" : "Chưa xác nhận"}
        </Badge>
      </div>

      <div className="mt-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">{roleLabel}:</span>
          {userId ? (
            <Link href={`/investors/${encodeURIComponent(userId)}`} className="font-mono text-primary hover:underline" title={userId}>
              {userId.length > 14 ? `${userId.slice(0, 8)}…${userId.slice(-4)}` : userId}
            </Link>
          ) : (
            <span className="text-muted-foreground italic">Chưa có</span>
          )}
        </div>

        {value ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Thời điểm xác nhận:</span>
              <span className="font-medium text-foreground">{formatDate(String(value.acceptedAt ?? ""))}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Phương thức xác thực:</span>
              <span className="font-medium text-foreground">{displayText(value.securityMethod)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Quy chế áp dụng:</span>
              <span className="font-medium text-foreground">{displayText(value.termsVersion)}</span>
            </div>
            {value.termsHash ? (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                <span className="text-muted-foreground">Mã băm điều khoản:</span>
                <span className="font-mono text-[11px] text-muted-foreground" title={String(value.termsHash)}>
                  {String(value.termsHash).slice(0, 10)}…{String(value.termsHash).slice(-6)}
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <p className="py-2 text-center text-xs text-muted-foreground italic">
            Chưa phát sinh bản ghi xác nhận từ phía {roleLabel.toLowerCase()}.
          </p>
        )}
      </div>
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
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);

  const loadList = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const result = await getStaffInvestorExits(accessToken, status || undefined);
      setItems(result);
      setSelectedId((current) =>
        current && result.some((item) => item.id === current) ? current : result[0]?.id ?? ""
      );
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không tải được danh sách chuyển nhượng.");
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
      const response = await getStaffInvestorExitDetail(accessToken, id);
      if (isCurrent()) setDetail(response);
    } catch (caught) {
      if (isCurrent()) setError(caught instanceof Error ? displayError(caught.message) : "Không tải được chi tiết.");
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
      detail?.request.id !== selectedId ||
      detailLoading ||
      mutationLock.current ||
      !hasPermission("FINANCIAL_ORCHESTRATION") ||
      reason.trim().length < 5
    )
      return;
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
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Chuyển nhượng đầu tư</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Theo dõi yêu cầu chuyển nhượng, xác nhận của các bên và kết quả xử lý.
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
              "LISTED",
              "MATCHED",
              "PAYMENT_PENDING",
              "TRANSFER_PENDING",
              "COMPLETED",
              "CANCELLED",
              "EXPIRED",
              "FAILED",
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
                Yêu cầu chuyển nhượng ({items.length})
              </CardTitle>
              {status ? (
                <Badge variant="outline" className="text-[11px]">
                  Lọc: {displayText(status)}
                </Badge>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="p-2 space-y-1.5 max-h-[calc(100vh-14rem)] overflow-y-auto scrollbar-thin">
            {loading ? (
              <div className="py-12 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
                <RefreshCw className="size-5 animate-spin text-primary" />
                <span>Đang tải danh sách yêu cầu…</span>
              </div>
            ) : null}

            {!loading && items.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                <p>Không có yêu cầu chuyển nhượng nào.</p>
              </div>
            ) : null}

            {items.map((item) => {
              const isSelected = selectedId === item.id;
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
                    <Badge variant="outline" className={`text-[11px] shrink-0 ${statusTone(item.status)}`}>
                      {displayText(item.status)}
                    </Badge>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Giá chuyển nhượng</p>
                      <p className="text-sm font-bold text-foreground">{formatMoney(item.transferPrice)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-muted-foreground">Dư nợ gốc</p>
                      <p className="text-xs font-semibold text-muted-foreground">{formatMoney(item.eligiblePrincipal)}</p>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
                    <span title={item.sellerInvestorId}>
                      Bán: <span className="font-mono text-foreground">{item.sellerInvestorId.slice(0, 8)}…</span>
                    </span>
                    <span title={item.buyerInvestorId ?? "Chưa có bên mua"}>
                      Mua:{" "}
                      {item.buyerInvestorId ? (
                        <span className="font-mono text-foreground">{item.buyerInvestorId.slice(0, 8)}…</span>
                      ) : (
                        <span className="italic text-muted-foreground/80">Chưa có</span>
                      )}
                    </span>
                  </div>

                  <p className="mt-1 text-[10px] text-muted-foreground text-right">
                    Tạo lúc {formatDate(item.requestedAt)}
                  </p>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Right column: Detail View */}
        <div className="space-y-4">
          {!detail || detail.request.id !== selectedId || detailLoading || !selected ? (
            <Card className="min-h-[28rem] flex items-center justify-center p-8 text-center text-muted-foreground shadow-xs">
              {detailLoading ? (
                <div className="flex flex-col items-center gap-2">
                  <RefreshCw className="size-6 animate-spin text-primary" />
                  <p className="text-sm">Đang tải chi tiết yêu cầu chuyển nhượng…</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Chọn một yêu cầu bên danh sách để xem chi tiết</p>
                  <p className="text-xs text-muted-foreground">Thông tin giá, các bên tham gia, tiến trình và dòng tiền sẽ hiển thị tại đây.</p>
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
                            Chuyển nhượng {formatMoney(detail.request.transferPrice)}
                          </h2>
                          <Badge variant="outline" className={`text-xs ${statusTone(detail.request.status)}`}>
                            {displayText(detail.request.status)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Tạo ngày {formatDate(detail.request.requestedAt)}
                          {detail.request.completedAt ? ` · Hoàn tất lúc ${formatDate(detail.request.completedAt)}` : null}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">Mã yêu cầu:</span>
                      <CopyableId id={detail.request.id} label="mã chuyển nhượng" prefixLength={10} suffixLength={6} maxLength={18} />
                    </div>
                  </div>

                  {/* Key Financial Metrics */}
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-border/50">
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Giá chuyển nhượng</p>
                      <p className="mt-1 text-base font-bold text-foreground">{formatMoney(detail.request.transferPrice)}</p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Dư nợ ghi nhận</p>
                      <p className="mt-1 text-base font-bold text-foreground">{formatMoney(detail.request.eligiblePrincipal)}</p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Gốc chào bán ban đầu</p>
                      <p className="mt-1 text-base font-semibold text-foreground">{formatMoney(detail.request.requestedPrincipal)}</p>
                    </div>
                    <div className="rounded-lg bg-card/70 border border-border/50 p-2.5">
                      <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">Hạn hiệu lực</p>
                      <p className="mt-1 text-xs font-semibold text-foreground">
                        {detail.request.expiresAt ? formatDate(detail.request.expiresAt) : "Không giới hạn"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Section 2: Progress Stepper */}
                <div className="p-4 sm:p-5 border-b border-border/70">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                    Tiến trình thực hiện
                  </h3>
                  <div className="flex items-start justify-between gap-1 sm:gap-2">
                    <StepperItem
                      label="1. Đăng bán"
                      sublabel={formatDate(detail.request.requestedAt)}
                      completed={true}
                      active={false}
                    />
                    <div className={`mt-4 h-0.5 flex-1 ${detail.request.buyerInvestorId || detail.request.matchedAt ? "bg-emerald-500" : "bg-border"}`} />
                    <StepperItem
                      label="2. Khớp bên mua"
                      sublabel={detail.request.matchedAt ? formatDate(detail.request.matchedAt) : detail.request.buyerInvestorId ? "Đã có người mua" : "Đang chờ"}
                      completed={Boolean(detail.request.matchedAt || detail.request.buyerInvestorId)}
                      active={detail.request.status === "LISTED"}
                    />
                    <div className={`mt-4 h-0.5 flex-1 ${detail.sellerAcceptance && detail.buyerAcceptance ? "bg-emerald-500" : "bg-border"}`} />
                    <StepperItem
                      label="3. Xác nhận hai bên"
                      sublabel={
                        detail.sellerAcceptance && detail.buyerAcceptance
                          ? "Đủ 2 bên"
                          : detail.sellerAcceptance
                          ? "Chờ bên mua"
                          : "Chờ xác nhận"
                      }
                      completed={Boolean(detail.sellerAcceptance && detail.buyerAcceptance)}
                      active={detail.request.status === "MATCHED"}
                    />
                    <div className={`mt-4 h-0.5 flex-1 ${detail.transfer || detail.request.status === "COMPLETED" ? "bg-emerald-500" : "bg-border"}`} />
                    <StepperItem
                      label="4. Xử lý dòng tiền"
                      sublabel={detail.timeline.length ? `${detail.timeline.length} bút toán` : "Chờ thanh toán"}
                      completed={Boolean(detail.transfer && detail.transfer.status === "COMPLETED")}
                      active={["PAYMENT_PENDING", "TRANSFER_PENDING"].includes(detail.request.status)}
                    />
                    <div className={`mt-4 h-0.5 flex-1 ${detail.request.status === "COMPLETED" ? "bg-emerald-500" : "bg-border"}`} />
                    <StepperItem
                      label="5. Hoàn tất"
                      sublabel={detail.request.status === "COMPLETED" ? "Thành công" : detail.request.status === "FAILED" ? "Thất bại" : "Chưa hoàn tất"}
                      completed={detail.request.status === "COMPLETED"}
                      active={detail.request.status === "COMPLETED"}
                    />
                  </div>
                </div>

                {/* Section 3: Participants Grid */}
                <div className="p-4 sm:p-5 border-b border-border/70">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                    <Users className="size-3.5 text-primary" />
                    Các bên tham gia & Liên kết nghiệp vụ
                  </h3>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {/* Seller Card */}
                    <div className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <User className="size-3.5 text-primary" />
                          Bên bán (Nhà đầu tư chuyển nhượng)
                        </span>
                        <Badge variant="outline" className="text-[10px]">Người bán</Badge>
                      </div>
                      <div className="pt-1 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Mã nhà đầu tư:</span>
                        <CopyableId id={detail.request.sellerInvestorId} label="mã nhà đầu tư bán" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Khoản đầu tư gốc:</span>
                        <CopyableId id={detail.request.investmentId} label="mã đầu tư" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="pt-1 flex justify-end">
                        <Button asChild size="sm" variant="ghost" className="h-7 text-xs text-primary gap-1 px-2">
                          <Link href={`/investors/${encodeURIComponent(detail.request.sellerInvestorId)}`}>
                            Hồ sơ nhà đầu tư bán <ExternalLink className="size-3" />
                          </Link>
                        </Button>
                      </div>
                    </div>

                    {/* Buyer Card */}
                    <div className="rounded-xl border border-border bg-card p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <User className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                          Bên mua (Nhà đầu tư nhận chuyển nhượng)
                        </span>
                        <Badge variant="outline" className="text-[10px]">Người mua</Badge>
                      </div>
                      {detail.request.buyerInvestorId ? (
                        <>
                          <div className="pt-1 flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Mã nhà đầu tư:</span>
                            <CopyableId id={detail.request.buyerInvestorId} label="mã nhà đầu tư mua" prefixLength={10} suffixLength={6} maxLength={18} />
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">Khớp lệnh lúc:</span>
                            <span className="font-medium text-foreground">{formatDate(detail.request.matchedAt)}</span>
                          </div>
                          <div className="pt-1 flex justify-end">
                            <Button asChild size="sm" variant="ghost" className="h-7 text-xs text-primary gap-1 px-2">
                              <Link href={`/investors/${encodeURIComponent(detail.request.buyerInvestorId)}`}>
                                Hồ sơ nhà đầu tư mua <ExternalLink className="size-3" />
                              </Link>
                            </Button>
                          </div>
                        </>
                      ) : (
                        <div className="py-4 text-center">
                          <p className="text-xs text-muted-foreground font-medium">Chưa có bên mua</p>
                          <p className="text-[11px] text-muted-foreground/80 mt-0.5">Yêu cầu đang được niêm yết trên sàn thứ cấp chờ khớp lệnh.</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Associated Loan Card */}
                  <div className="mt-3 rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-muted-foreground">Khoản vay liên quan:</span>
                      <CopyableId id={detail.request.loanId} label="mã khoản vay" prefixLength={10} suffixLength={6} maxLength={18} />
                    </div>
                    <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                      <Link href={`/loans/${encodeURIComponent(detail.request.loanId)}`}>
                        Chi tiết khoản vay <ExternalLink className="size-3" />
                      </Link>
                    </Button>
                  </div>
                </div>

                {/* Section 4: Acceptances & Security Methods */}
                <div className="p-4 sm:p-5 border-b border-border/70">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                    <FileCheck2 className="size-3.5 text-primary" />
                    Xác nhận và bằng chứng giao kết
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <EvidenceCard
                      title="Xác nhận từ bên bán"
                      roleLabel="Bên bán"
                      value={detail.sellerAcceptance}
                      userId={detail.request.sellerInvestorId}
                    />
                    <EvidenceCard
                      title="Xác nhận từ bên mua"
                      roleLabel="Bên mua"
                      value={detail.buyerAcceptance}
                      userId={detail.request.buyerInvestorId}
                    />
                  </div>
                </div>

                {/* Section 5: Transfer Record & Cash Flow */}
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Settlement / Transfer Ledger Info */}
                  {detail.transfer ? (
                    <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                          <h4 className="font-semibold text-sm">Ghi nhận giao dịch chuyển nhượng thành công</h4>
                        </div>
                        <Badge className={statusTone(detail.transfer.status)}>
                          {displayText(detail.transfer.status)}
                        </Badge>
                      </div>

                      <div className="grid gap-2 text-xs sm:grid-cols-2 pt-1 border-t border-primary/15">
                        <p>Gốc đã chuyển: <strong>{formatMoney(detail.transfer.principalTransferred)}</strong></p>
                        <p>Giá thanh toán: <strong>{formatMoney(detail.transfer.transferPrice)}</strong></p>
                        <p>Dư nợ người bán (Trước / Sau): {formatMoney(detail.transfer.sellerOutstandingBefore)} → {formatMoney(detail.transfer.sellerOutstandingAfter)}</p>
                        <p>Dư nợ người mua (Trước / Sau): {formatMoney(detail.transfer.buyerOutstandingBefore)} → {formatMoney(detail.transfer.buyerOutstandingAfter)}</p>
                        <p>Ngày hiệu lực: {formatDate(detail.transfer.effectiveAt)}</p>
                        <div className="flex items-center gap-1.5">
                          <span>Mã chuyển nhượng:</span>
                          <CopyableId id={detail.transfer.id} label="mã chuyển nhượng" prefixLength={8} suffixLength={6} maxLength={16} />
                        </div>
                        {detail.transfer.failureCode ? (
                          <p className="text-destructive sm:col-span-2 font-medium">
                            Cần đối soát: {displayText(detail.transfer.failureCode)}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {/* Cash Flow Timeline */}
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2.5">
                      Dòng tiền qua tài khoản lưu ký ({detail.timeline.length})
                    </h4>
                    {detail.timeline.length ? (
                      <div className="space-y-2">
                        {detail.timeline.map((entry) => (
                          <div
                            key={entry.id}
                            className="grid gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:grid-cols-[1fr_auto] items-center"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 font-semibold">
                                {entry.type === "INVESTMENT_TRANSFER_PAYMENT" ? (
                                  <ArrowUpRight className="size-4 text-amber-500" />
                                ) : (
                                  <ArrowDownLeft className="size-4 text-emerald-500" />
                                )}
                                <span>{displayText(entry.type)}</span>
                                <Badge variant="outline" className={`text-[10px] ${statusTone(entry.status)}`}>
                                  {displayText(entry.status)}
                                </Badge>
                              </div>
                              <p className="text-muted-foreground">
                                <span title={entry.fromUserId ?? "Tài khoản lưu ký"}>
                                  {entry.fromUserId ? `${entry.fromUserId.slice(0, 8)}…` : "Tài khoản lưu ký"}
                                </span>{" "}
                                →{" "}
                                <span title={entry.toUserId ?? "Tài khoản lưu ký"}>
                                  {entry.toUserId ? `${entry.toUserId.slice(0, 8)}…` : "Tài khoản lưu ký"}
                                </span>{" "}
                                · Khóa đối soát: <span className="font-mono">{entry.idempotencyKey.slice(0, 10)}…</span>
                              </p>
                              <p className="text-muted-foreground text-[11px]">
                                Tham chiếu nguồn: {entry.providerReference ?? "—"} · {formatDate(entry.completedAt ?? entry.createdAt)}
                              </p>
                              {entry.errorCode ? <p className="text-destructive font-medium">{entry.errorCode}</p> : null}
                            </div>
                            <strong className="text-sm sm:text-right font-bold text-foreground">
                              {formatMoney(entry.amount)}
                            </strong>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        Chưa phát sinh bút toán dòng tiền qua tài khoản lưu ký cho yêu cầu này.
                      </div>
                    )}
                  </div>
                </div>

                {/* Section 6: Technical Details & Audit Collapsible */}
                <div className="border-t border-border/80 px-4 sm:px-5 py-3 bg-muted/15">
                  <button
                    type="button"
                    onClick={() => setShowTechnicalDetails((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <span>Thông tin kỹ thuật và kiểm toán</span>
                    <ChevronDown className={`size-4 transition-transform duration-200 ${showTechnicalDetails ? "rotate-180" : ""}`} />
                  </button>

                  {showTechnicalDetails ? (
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2 text-xs pt-3 border-t border-border/40">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Mã yêu cầu:</span>
                        <CopyableId id={detail.request.id} label="mã yêu cầu" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Mã khoản vay:</span>
                        <CopyableId id={detail.request.loanId} label="mã khoản vay" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Mã khoản đầu tư:</span>
                        <CopyableId id={detail.request.investmentId} label="mã đầu tư" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Mã nhà đầu tư bán:</span>
                        <CopyableId id={detail.request.sellerInvestorId} label="mã bên bán" prefixLength={10} suffixLength={6} maxLength={18} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Mã nhà đầu tư mua:</span>
                        {detail.request.buyerInvestorId ? (
                          <CopyableId id={detail.request.buyerInvestorId} label="mã bên mua" prefixLength={10} suffixLength={6} maxLength={18} />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                      {detail.transfer?.id ? (
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Mã giao dịch chuyển:</span>
                          <CopyableId id={detail.transfer.id} label="mã chuyển" prefixLength={8} suffixLength={6} maxLength={16} />
                        </div>
                      ) : null}
                      {detail.transfer?.agreementSnapshot?.agreementHash ? (
                        <div className="flex items-center justify-between sm:col-span-2">
                          <span className="text-muted-foreground">Mã băm thỏa thuận:</span>
                          <span className="font-mono text-[11px] text-muted-foreground" title={String(detail.transfer.agreementSnapshot.agreementHash)}>
                            {String(detail.transfer.agreementSnapshot.agreementHash).slice(0, 16)}…
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Section 7: Staff Reconciliation Action Card */}
                {hasPermission("FINANCIAL_ORCHESTRATION") && isInvestorExitRecoverable(detail.request.status) ? (
                  <div className="p-4 sm:p-5 border-t border-amber-500/20 bg-amber-500/5 space-y-3">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-semibold text-sm">
                      <ShieldCheck className="size-4" />
                      <h4>Khu vực đối soát tài chính dành cho nhân viên</h4>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Thao tác này thử lại các giao dịch bằng mã chống xử lý trùng ban đầu và chỉ được sử dụng cho mục đích đối soát tài chính khi có sự cố.
                    </p>
                    <div className="space-y-2">
                      <label htmlFor="reconcile-reason" className="text-xs font-semibold">
                        Lý do tiếp tục đối soát <span className="text-destructive">*</span>
                      </label>
                      <input
                        id="reconcile-reason"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Mô tả kiểm tra đối soát đã thực hiện (tối thiểu 5 ký tự)"
                        className="h-9 w-full rounded-lg border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                    </div>
                    <Button
                      onClick={() => void reconcile()}
                      disabled={detailLoading || detail.request.id !== selectedId || !hasPermission("FINANCIAL_ORCHESTRATION") || !canReconcileInvestorExit(detail.request.status, reason, busy)}
                      size="sm"
                      className="gap-1.5 text-xs"
                    >
                      {busy ? "Đang xử lý đối soát…" : "Tiếp tục chuyển nhượng chống xử lý trùng"}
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
