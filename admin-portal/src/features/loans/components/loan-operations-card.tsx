"use client";

import { useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate, formatMoney, loanStatusLabel } from "@/lib/business-format";
import { displayText } from "@/lib/display-labels";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { apiRequest } from "@/services/api-client";
import type { StaffFunding, StaffServicing } from "../types";

export function LoanOperationsCard({
  id,
  funding,
  signingLabel,
  servicing,
  reload,
}: {
  id: string;
  funding: StaffFunding | null;
  signingLabel?: string | null;
  servicing: StaffServicing;
  reload: () => Promise<void>;
}) {
  const { accessToken, hasPermission } = useAuth();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState<"extend" | "cancel" | "refund" | null>(null);
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(1);

  const run = async () => {
    const permission = action === "refund" ? "FUNDING_REFUND_RETRY" : "FINANCIAL_ORCHESTRATION";
    if (!accessToken || !funding || !action || locked.current || !hasPermission(permission)) return;
    if (
      (action === "extend" && !funding.canExtend) ||
      (action === "cancel" && !funding.canCancel) ||
      (action === "refund" && !funding.refund?.canRetry)
    )
      return;
    if (action !== "refund" && reason.trim().length < 5) return;
    if (action === "extend" && (!Number.isInteger(days) || days < 1 || days > 365)) return;

    locked.current = true;
    setBusy(true);
    setError("");

    try {
      const path =
        action === "refund"
          ? `/api/v1/staff/investments/refund-batches/${encodeURIComponent(funding.refund!.id)}/retry`
          : `/api/v1/staff/loans/${encodeURIComponent(id)}/${action === "extend" ? "extend-funding" : "cancel-funding"}`;

      await apiRequest(path, {
        accessToken,
        method: "POST",
        ...(action !== "refund"
          ? {
              body: JSON.stringify({
                reason: reason.trim(),
                ...(action === "extend" ? { additionalDays: days } : {}),
              }),
            }
          : {}),
      });

      setAction(null);
      setReason("");
      await reload();
    } catch (caught) {
      setError(financialActionErrorMessage(caught, "Không thực hiện được thao tác funding."));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="border-b border-border/60 px-4 py-3">
          <CardTitle className="text-base font-semibold">Gọi vốn và hoàn tiền</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4">
          {funding ? (
            <>
              <dl className="grid gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["Bắt đầu", formatDate(funding.startedAt)],
                    ["Hạn gọi vốn", formatDate(funding.deadline)],
                    ["Thời hạn (ngày)", funding.durationDays],
                    ["Vốn mục tiêu", formatMoney(funding.targetAmount)],
                    ["Đã gọi", formatMoney(funding.fundedAmount)],
                    ["Còn lại", formatMoney(funding.remainingAmount)],
                    ["Tỷ lệ", funding.percentage == null ? "—" : `${funding.percentage.toFixed(2)}%`],
                    ["Số nhà đầu tư", funding.investorCount],
                    ["Trạng thái", signingLabel ?? loanStatusLabel(funding.status, funding.cancellationReason)],
                    ["Lý do hủy", funding.cancellationReason ? signingLabel ?? funding.cancellationReason : "—"],
                  ] as const
                ).map(([label, value]) => (
                  <div className="min-w-0" key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 break-words text-base font-medium text-foreground">{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>

              {funding.refund ? (
                <div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-3 text-sm">
                  <p className="font-semibold text-foreground">
                    Đợt hoàn tiền: {funding.refund.id} · {displayText(funding.refund.status)}
                  </p>
                  <p className="text-muted-foreground">
                    Đã hoàn: <span className="font-medium text-foreground">{formatMoney(funding.refund.refundedAmount)}</span> / {formatMoney(funding.refund.totalAmount)}
                  </p>
                  <p className="text-muted-foreground">
                    Đang chờ: <span className="font-medium text-foreground">{formatMoney(funding.refund.pendingAmount)}</span> · Thất bại: <span className="font-medium text-destructive">{formatMoney(funding.refund.failedAmount)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {funding.refund.completedItems} / {funding.refund.totalItems} khoản đã hoàn; {funding.refund.failedItems} thất bại
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {funding.refundBatchId
                    ? `Refund batch ${funding.refundBatchId}: chưa có dữ liệu đối soát.`
                    : "Chưa có refund batch."}
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {hasPermission("FINANCIAL_ORCHESTRATION") && funding.canExtend ? (
                  <Button className="h-9 text-sm" disabled={busy} onClick={() => setAction("extend")} size="sm" variant="outline">
                    Gia hạn gọi vốn
                  </Button>
                ) : null}
                {hasPermission("FINANCIAL_ORCHESTRATION") && funding.canCancel ? (
                  <Button className="h-9 text-sm" disabled={busy} onClick={() => setAction("cancel")} size="sm" variant="destructive">
                    Hủy gọi vốn
                  </Button>
                ) : null}
                {hasPermission("FUNDING_REFUND_RETRY") && funding.refund?.canRetry ? (
                  <Button className="h-9 text-sm" disabled={busy} onClick={() => setAction("refund")} size="sm" variant="outline">
                    Thử lại hoàn tiền
                  </Button>
                ) : null}
              </div>

              {action ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                  <p className="text-sm font-semibold text-foreground">
                    {action === "refund"
                      ? "Xác nhận đối soát lại refund batch hiện tại?"
                      : action === "cancel"
                        ? "Hủy gọi vốn và tạo tiến trình hoàn tiền cho nhà đầu tư?"
                        : "Gia hạn thời hạn gọi vốn?"}
                  </p>

                  {action === "extend" ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground" htmlFor="funding-extend-days">
                        Số ngày gia hạn thêm (1–365 ngày) <span className="text-destructive">*</span>
                      </label>
                      <Input
                        className="max-w-[180px] text-sm"
                        disabled={busy}
                        id="funding-extend-days"
                        max={365}
                        min={1}
                        onChange={(event) => setDays(Number(event.target.value))}
                        type="number"
                        value={days}
                      />
                    </div>
                  ) : null}

                  {action !== "refund" ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground flex items-center justify-between" htmlFor="funding-action-reason">
                        <span>
                          Lý do thực hiện <span className="text-destructive">*</span>
                        </span>
                        <span className="text-[11px] text-muted-foreground font-normal">
                          (5–1000 ký tự)
                        </span>
                      </label>
                      <Textarea
                        aria-label="Lý do"
                        className="w-full min-h-[90px] text-sm resize-y"
                        disabled={busy}
                        id="funding-action-reason"
                        maxLength={1000}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder="Nhập lý do thực hiện chi tiết (tối thiểu 5 ký tự)..."
                        rows={3}
                        value={reason}
                      />
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>
                          {reason.trim().length > 0 && reason.trim().length < 5 ? (
                            <span className="text-destructive font-medium">Cần tối thiểu 5 ký tự</span>
                          ) : reason.trim().length >= 5 ? (
                            <span className="text-emerald-500 font-medium">Hợp lệ</span>
                          ) : null}
                        </span>
                        <span>{reason.length}/1000 ký tự</span>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      disabled={busy || (action !== "refund" && reason.trim().length < 5)}
                      onClick={() => void run()}
                      size="sm"
                      variant={action === "cancel" ? "destructive" : "default"}
                    >
                      {busy ? "Đang xử lý…" : "Xác nhận"}
                    </Button>
                    <Button
                      disabled={busy}
                      onClick={() => {
                        setAction(null);
                        setReason("");
                      }}
                      size="sm"
                      variant="outline"
                    >
                      Đóng
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Chưa có dữ liệu gọi vốn.</p>
          )}

          {error ? (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="border-border/80 shadow-xs">
        <CardHeader className="border-b border-border/60 px-4 py-3">
          <CardTitle className="text-base font-semibold">Tình trạng nghĩa vụ</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4">
          <p className="text-base font-semibold text-foreground">
            {servicing.repaymentStatus === "DEFAULTED"
              ? "Nợ xấu / DEFAULTED"
              : servicing.repaymentStatus
                ? `Quá hạn ${servicing.overdueDays ?? "—"} ngày · ${servicing.repaymentStatus}`
                : servicing.source === "FINERACT"
                  ? servicing.overdueDays != null && servicing.overdueDays > 0
                    ? `Quá hạn ${servicing.overdueDays} ngày · Chưa phân loại theo policy`
                    : "Đúng hạn"
                  : "Chưa đồng bộ tình trạng nghĩa vụ"}
          </p>
          <dl className="grid gap-x-4 gap-y-4 border-t border-border/50 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-sm text-muted-foreground">Nhóm quá hạn</dt>
              <dd className="mt-0.5 text-base font-medium text-foreground">{servicing.overdueTier ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Ngày chuyển nợ xấu</dt>
              <dd className="mt-0.5 text-base font-medium text-foreground">{formatDate(servicing.defaultedAt)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Gốc quá hạn</dt>
              <dd className="mt-0.5 text-base font-medium text-foreground">{formatMoney(servicing.overduePrincipal)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Lãi đến hạn chưa thanh toán</dt>
              <dd className="mt-0.5 text-base font-medium text-foreground">{formatMoney(servicing.unpaidDueInterest)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Phí phạt còn lại</dt>
              <dd className="mt-0.5 text-base font-medium text-foreground">{formatMoney(servicing.penaltyOutstanding)}</dd>
            </div>
          </dl>
          <p className="border-t border-border/50 pt-3 text-sm text-muted-foreground">
            Nguồn: {servicing.source}. Policy dừng lãi khi DEFAULTED:{" "}
            {servicing.stopNormalInterestAtDefault == null
              ? "—"
              : servicing.stopNormalInterestAtDefault
                ? "Có"
                : "Không"}
            ; dừng phí phạt:{" "}
            {servicing.stopPenaltyAtDefault == null
              ? "—"
              : servicing.stopPenaltyAtDefault
                ? "Có"
                : "Không"}
            .
          </p>
        </CardContent>
      </Card>
    </>
  );
}
