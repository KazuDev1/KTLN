import { AlertTriangle, CheckCircle2, Clock3 } from "lucide-react";

export function DataStatus({ state }: { state: "available" | "unverified" | "stale" }) {
  const Icon = state === "available" ? CheckCircle2 : state === "stale" ? Clock3 : AlertTriangle;
  return <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${state === "available" ? "text-emerald-400" : "text-amber-400"}`}>
    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    {state === "available" ? "Có dữ liệu" : state === "stale" ? "Cần cập nhật" : "Chưa xác minh"}
  </span>;
}

export function DashboardSkeleton() {
  return <div role="status" aria-label="Đang tải tổng quan tài chính" className="space-y-6 animate-pulse">
    {[0, 1].map((group) => <div key={group} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((card) => <div key={card} className="h-44 rounded-2xl border bg-card p-5"><div className="h-4 w-28 rounded bg-muted"/><div className="mt-6 h-8 w-3/4 rounded bg-muted"/><div className="mt-5 h-3 w-24 rounded bg-muted"/></div>)}
    </div>)}
    <div className="grid gap-5 lg:grid-cols-2"><div className="h-80 rounded-2xl bg-card"/><div className="h-80 rounded-2xl bg-card"/></div>
    <span className="sr-only">Đang tải số liệu</span>
  </div>;
}
