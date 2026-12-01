"use client";

import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  type LucideIcon,
} from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import { formatDate } from "@/lib/business-format";
import type { LoanWatch } from "./analytics-api";

function CountCard({
  href,
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  href?: string;
  icon: LucideIcon;
  label: string;
  value: number | null;
  detail: string;
  tone: "primary" | "warning" | "danger";
}) {
  const toneClass = {
    primary: "text-primary bg-primary/10",
    warning: "text-amber-700 bg-amber-500/10 dark:text-amber-400",
    danger: "text-destructive bg-destructive/10",
  }[tone];
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className={`rounded-[8px] p-2 ${toneClass}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />
        </span>
        {href ? (
          <span className="text-xs font-medium text-muted-foreground transition-colors group-hover:text-primary">
            Mở danh sách <span aria-hidden="true">→</span>
          </span>
        ) : null}
      </div>
      <p className="mt-3 text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-3xl font-bold tabular-nums tracking-tight text-foreground">
        {value == null ? "—" : value.toLocaleString("vi-VN")}
      </p>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>
    </>
  );
  const className =
    "block rounded-[9px] border border-border/70 bg-card p-3.5 transition-colors " +
    (href
      ? "group hover:border-primary/30 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      : "");

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

export function LoanWatchCard({
  data,
  unavailable = false,
}: {
  data: LoanWatch | null;
  unavailable?: boolean;
}) {
  const servicingAvailable = data?.servicingAvailable === true;

  return (
    <SectionCard
      title="Khoản vay cần theo dõi"
      description="Ảnh chụp hiện tại để ưu tiên xử lý; không áp dụng bộ lọc kỳ ngày của Dashboard."
      className="min-w-0 rounded-[10px] border border-border/70 bg-card shadow-2xs"
      contentClassName="justify-start gap-3 pt-0"
    >
      {unavailable || !data ? (
        <div
          role="alert"
          className="flex min-h-56 flex-col items-center justify-center rounded-[8px] border border-dashed border-destructive/25 bg-destructive/[0.02] p-5 text-center"
        >
          <AlertTriangle className="mb-2 h-7 w-7 text-amber-500" />
          <p className="text-sm font-semibold text-foreground">
            Chưa tải được dữ liệu theo dõi khoản vay
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nguồn trạng thái phục vụ chưa khả dụng. Hãy thử làm mới Dashboard.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <CountCard
              href={servicingAvailable ? "/loan-applications?upcomingDueOnly=true&reviewScope=ALL" : undefined}
              icon={CalendarClock}
              label="Sắp đến hạn"
              value={servicingAvailable ? data.dueSoonCount : null}
              detail={`Kỳ trả tiếp theo trong ${data.dueSoonWindowDays} ngày tới, gồm hôm nay.`}
              tone="primary"
            />
            <CountCard
              href={servicingAvailable ? "/loan-applications?servicingOverdueOnly=true&reviewScope=ALL" : undefined}
              icon={Clock3}
              label="Quá hạn"
              value={servicingAvailable ? data.overdueCount : null}
              detail="Khoản vay đang phục vụ có số ngày quá hạn lớn hơn 0."
              tone="danger"
            />
            <CountCard
              href="/loan-applications?reviewScope=NEEDS_REVIEW&reviewReadyOnly=true"
              icon={ClipboardCheck}
              label="Cần kiểm tra"
              value={data.needsReviewCount}
              detail="Hồ sơ đã ký, đang chờ quyết định của nhân sự."
              tone="warning"
            />
          </div>

          {!servicingAvailable ? (
            <p
              role="status"
              className="rounded-[7px] border border-amber-500/20 bg-amber-500/[0.04] px-3 py-2 text-xs leading-5 text-muted-foreground"
            >
              Chưa đủ dữ liệu đồng bộ lịch trả để xác nhận số khoản sắp đến hạn và quá hạn
              ({data.freshServicingLoanCount.toLocaleString("vi-VN")}/
              {data.servicingLoanCount.toLocaleString("vi-VN")} khoản vay đang phục vụ có
              snapshot hợp lệ). Hai nhóm này tạm thời không mở danh sách để tránh kết quả
              thiếu.
            </p>
          ) : data.servicingLoanCount > 0 ? (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
              Snapshot lịch trả được đồng bộ gần nhất: {formatDate(data.servicingAsOf)}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <CalendarClock aria-hidden="true" className="h-3.5 w-3.5" />
              Hiện không có khoản vay đang phục vụ cần theo dõi lịch trả.
            </p>
          )}
        </>
      )}
    </SectionCard>
  );
}
