"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Code2,
  FileText,
} from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import type { Queue } from "./analytics-api";
import { formatMoney } from "@/lib/business-format";
import { cn } from "@/lib/utils";

const kindLabels: Record<string, string> = {
  DISBURSEMENT: "Đối soát giải ngân",
  DEFAULTED: "Nợ xấu theo chính sách",
  OVERDUE: "Khoản vay quá hạn",
  FUNDING_DEADLINE: "Sắp hết hạn gọi vốn",
  LOAN_REVIEW: "Thẩm định hồ sơ vay",
  MOVEMENT: "Đối soát giao dịch",
  REFUND: "Hoàn tiền",
  PAYOUT: "Chi trả nhà đầu tư",
  INVESTOR_EXIT: "Chuyển nhượng khoản đầu tư",
  INVESTOR_SETTLEMENT: "Tất toán khoản đầu tư",
  EKYC_REVIEW: "Duyệt định danh",
};

const statusLabels: Record<string, string> = {
  FAILED: "Cần xử lý",
  RECONCILIATION_REQUIRED: "Cần đối soát",
  PENDING: "Đang chờ",
  PROCESSING: "Đang xử lý",
  FUNDING: "Đang gọi vốn",
  ACTIVE: "Đang vay",
  OVERDUE: "Quá hạn",
  SUBMITTED: "Chờ duyệt",
  PENDING_REVIEW: "Chờ duyệt",
  DEFAULTED: "Nợ xấu",
  COMPENSATION_REQUIRED: "Cần bù trừ",
  PAYMENT_PENDING: "Chờ thanh toán",
  TRANSFER_PENDING: "Chờ chuyển nhượng",
  STALE_REQUIRES_REVIEW: "Cần kiểm tra lại",
};

export function PriorityQueue({
  data,
  onPage,
}: {
  data: Queue;
  onPage: (page: number) => void;
}) {
  const totalPages = Math.ceil(data.total / data.limit) || 1;

  return (
    <SectionCard
      title="Công việc cần xử lý"
      description="Danh sách nhiệm vụ vận hành ưu tiên tại thời điểm hiện tại"
      className="rounded-[10px] border border-border/70 shadow-2xs"
      contentClassName="justify-start pt-2"
    >
      {/* Warning banner if source has inconsistencies */}
      {data.warnings.length > 0 && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2.5 rounded-[8px] border border-amber-500/25 bg-amber-500/[0.04] p-3 text-xs text-amber-500"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            Hệ thống phát hiện có lưu ý về nguồn dữ liệu đồng bộ. Vui lòng kiểm tra chi tiết đối soát bên dưới.
          </span>
        </div>
      )}

      {/* Task List */}
      <div className="divide-y divide-border/50">
        {data.items.map((item) => {
          const isUrgent = item.priority === 0;
          const isAttention = item.priority === 1;

          return (
            <div
              key={item.id}
              className="group grid min-w-0 gap-3 py-3.5 transition-colors sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center hover:bg-muted/[0.15] px-1 rounded-[6px]"
            >
              {/* Task Details */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-[4px] px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase",
                      isUrgent
                        ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20"
                        : isAttention
                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                          : "bg-primary/10 text-primary border border-primary/20",
                    )}
                  >
                    {isUrgent
                      ? "Ưu tiên cao"
                      : isAttention
                        ? "Cần chú ý"
                        : "Chờ xử lý"}
                  </span>
                  <p className="text-sm font-semibold text-foreground">
                    {kindLabels[item.kind] ?? "Công việc cần kiểm tra"}
                  </p>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <FileText className="h-3 w-3 opacity-60" />
                    Mã:{" "}
                    <span
                      className="font-mono text-foreground font-medium"
                      title={item.targetId}
                    >
                      {item.targetId.length > 20
                        ? `${item.targetId.slice(0, 10)}…${item.targetId.slice(-6)}`
                        : item.targetId}
                    </span>
                  </span>

                  <span>•</span>

                  <span>
                    {statusLabels[item.status] ?? "Cần kiểm tra trạng thái"}
                  </span>

                  <span>•</span>

                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3 opacity-60" />
                    {item.ageHours == null
                      ? "Chưa có mốc thời gian"
                      : `Tồn đọng ${Math.floor(item.ageHours).toLocaleString("vi-VN")}h`}
                  </span>
                </div>
              </div>

              {/* Amount & CTA Action */}
              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="text-right">
                  <p className="text-sm font-bold text-foreground tabular-nums">
                    {item.amount == null
                      ? "—"
                      : item.amountCurrency === "VND"
                        ? formatMoney(item.amount)
                        : "Chưa xác minh đơn vị"}
                  </p>
                  {item.amount != null && (
                    <p className="text-[11px] text-muted-foreground">
                      {item.amountBasis === "ORIGINAL_LOAN_PRINCIPAL"
                        ? "Gốc hợp đồng"
                        : "Số tiền giao dịch"}
                    </p>
                  )}
                </div>

                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-[6px] px-3 text-xs border-border/80 hover:bg-primary hover:text-primary-foreground hover:border-primary transition-all"
                >
                  <Link href={item.href}>
                    Xử lý
                    <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}

        {!data.items.length && (
          <div className="flex flex-col items-center gap-2.5 py-12 text-sm text-muted-foreground">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            <p className="font-medium text-foreground">
              Không có công việc tồn đọng cần xử lý.
            </p>
            <p className="text-xs text-muted-foreground">
              Tất cả các khoản vay và giao dịch đều đang trong trạng thái kiểm soát.
            </p>
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3.5 text-xs text-muted-foreground">
        <span>
          Tổng cộng <strong className="text-foreground">{data.total.toLocaleString("vi-VN")}</strong> công việc · Trang {data.page} / {totalPages}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            className="h-7 rounded-[6px] px-2.5 text-xs"
            disabled={data.page <= 1}
            onClick={() => onPage(data.page - 1)}
          >
            Trước
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 rounded-[6px] px-2.5 text-xs"
            disabled={data.page * data.limit >= data.total}
            onClick={() => onPage(data.page + 1)}
          >
            Sau
          </Button>
        </div>
      </div>

      {/* Collapsible Audit JSON info */}
      <details className="group mt-3 rounded-[8px] border border-border/40 bg-muted/20 p-2 text-xs">
        <summary className="flex cursor-pointer select-none items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground">
          <Code2 className="h-3.5 w-3.5" />
          <span>Chi tiết đối soát dữ liệu công việc</span>
        </summary>
        <pre className="mt-2.5 max-h-72 overflow-auto rounded-[6px] border border-border/60 bg-muted/50 p-2.5 font-mono text-[11px] whitespace-pre-wrap break-all text-muted-foreground">
          {JSON.stringify(
            { aging: data.aging, warnings: data.warnings, items: data.items },
            null,
            2,
          )}
        </pre>
      </details>
    </SectionCard>
  );
}
