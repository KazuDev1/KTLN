"use client";

import { AlertTriangle, Info, type LucideIcon } from "lucide-react";
import type { Metric } from "./analytics-api";
import { formatMoney } from "@/lib/business-format";
import { metricState } from "./dashboard-model";

export function KpiCard({
  label,
  metric,
  icon: Icon,
  subtitle,
  countUnit,
  emptyLabel = "Chưa phát sinh dữ liệu",
  onAudit,
}: {
  label: string;
  metric?: Metric;
  icon: LucideIcon;
  subtitle: string;
  countUnit?: string;
  emptyLabel?: string;
  onAudit: () => void;
}) {
  const state = metricState(metric);
  const available = state === "available";
  const isCount = metric?.unit === "count";
  const value = !available
    ? "—"
    : isCount
      ? BigInt(metric!.value!).toLocaleString("vi-VN")
      : formatMoney(metric!.value).replace(/ [₫đ]$/, "");
  const isZero = available && /^-?0(?:\.0+)?$/.test(metric!.value!);
  const unit = isCount ? countUnit : "VNĐ";

  return (
    <article className="flex min-h-[144px] flex-col rounded-[9px] border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-muted-foreground">
            {label}
          </p>
          <div className="mt-3 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <strong className="break-all text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {value}
            </strong>
            {available && unit && (
              <span className="text-xs font-medium text-muted-foreground">
                {unit}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <button
            type="button"
            onClick={onAudit}
            aria-label={`Xem nguồn dữ liệu: ${label}`}
            title="Xem nguồn dữ liệu"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-auto pt-3">
        <p className="text-xs leading-5 text-muted-foreground">{subtitle}</p>
        {!available ? (
          <p
            role="status"
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {state === "stale" ? "Dữ liệu cần cập nhật" : "Không thể tải số liệu"}
          </p>
        ) : isZero ? (
          <p role="status" className="mt-1 text-xs text-muted-foreground">
            {emptyLabel}
          </p>
        ) : null}
      </div>
    </article>
  );
}
