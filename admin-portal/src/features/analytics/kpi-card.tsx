import Link from "next/link";
import { ArrowUpRight, Info, type LucideIcon } from "lucide-react";
import type { Metric, Period } from "./analytics-api";
import { formatMoney } from "@/lib/business-format";
import { metricState, reportHref } from "./dashboard-model";
import { DataStatus } from "./data-status";

export function KpiCard({ label, metric, count, countAvailable, href, icon: Icon, period, onAudit, warning = false }: {
  label: string; metric?: Metric; count?: number; countAvailable?: boolean; href?: string;
  icon: LucideIcon; period: Period; onAudit: () => void; warning?: boolean;
}) {
  const isCount = countAvailable !== undefined;
  const state = isCount ? countAvailable && count != null && Number.isSafeInteger(count) && count >= 0 ? "available" : "unverified" : metricState(metric);
  const value = state === "unverified" ? "—" : isCount ? count!.toLocaleString("vi-VN") : metric?.unit === "count" ? BigInt(metric.value!.split(".")[0]).toLocaleString("vi-VN") : formatMoney(metric!.value).replace(/ [₫đ]$/, "");
  return <article className="min-w-0 rounded-2xl border border-border/70 bg-card p-5 shadow-sm transition-colors hover:border-primary/40">
    <div className="flex items-center justify-between gap-3">
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${warning ? "bg-amber-500/10 text-amber-400" : "bg-primary/10 text-primary"}`}><Icon className="h-4 w-4" aria-hidden="true"/></span>
      <button type="button" className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary" aria-label={`Nguồn dữ liệu: ${label}`} onClick={onAudit}><Info className="h-4 w-4"/></button>
    </div>
    <p className="mt-4 text-sm font-medium text-muted-foreground">{label}</p>
    <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-2"><strong className="break-all text-2xl font-semibold tracking-tight tabular-nums 2xl:text-3xl">{value}</strong><span className="text-xs text-muted-foreground">{isCount ? label === "Hồ sơ cần xử lý" ? "hồ sơ" : "khoản" : metric?.unit === "count" ? "khoản" : "VND"}</span></div>
    <div className="mt-4 flex items-center justify-between gap-2"><DataStatus state={state}/><Link href={reportHref(metric?.href ?? href, period)} aria-label={`Xem báo cáo: ${label}`} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"><ArrowUpRight className="h-4 w-4"/></Link></div>
  </article>;
}
