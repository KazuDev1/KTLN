"use client";

import { AlertTriangle, Info, type LucideIcon } from "lucide-react";
import type { Metric } from "./analytics-api";
import { formatMoney } from "@/lib/business-format";
import { metricState } from "./dashboard-model";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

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
    <Card className="@container/card flex flex-col justify-between gap-2 transition-colors hover:border-primary/25">
      <CardHeader className="pb-2">
        <CardDescription className="truncate font-medium text-muted-foreground">
          {label}
        </CardDescription>
        <CardTitle className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-2xl font-bold tracking-tight tabular-nums @[240px]/card:text-[26px]">
          <span className="break-words">{value}</span>
          {available && unit ? (
            <span className="text-xs font-medium text-muted-foreground">
              {unit}
            </span>
          ) : null}
        </CardTitle>
        <CardAction>
          <div className="flex items-center gap-1">
            <span className="flex size-8 items-center justify-center rounded-lg border border-border/60 bg-muted/50 text-primary">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={onAudit}
                  aria-label={`Xem nguồn dữ liệu: ${label}`}
                  className="size-8 text-muted-foreground hover:text-foreground"
                >
                  <Info className="size-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">Xem nguồn dữ liệu</TooltipContent>
            </Tooltip>
          </div>
        </CardAction>
      </CardHeader>

      <CardFooter className="flex-col items-start gap-1 text-xs">
        <p className="line-clamp-2 leading-5 text-muted-foreground">{subtitle}</p>
        {!available ? (
          <p
            role="status"
            className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400"
          >
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            {state === "stale" ? "Dữ liệu cần cập nhật" : "Không thể tải số liệu"}
          </p>
        ) : isZero ? (
          <p role="status" className="text-muted-foreground">
            {emptyLabel}
          </p>
        ) : null}
      </CardFooter>
    </Card>
  );
}
