"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Banknote, ClipboardCheck, Coins, HandCoins, RefreshCw, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { overview, queue, type Overview, type Period, type Queue } from "./analytics-api";
import { datePreset } from "./analytics-format";
import { PeriodFilter } from "./period-filter";
import { AnalyticsChart } from "./analytics-chart";
import { PriorityQueue } from "./priority-queue";
import { KpiCard } from "./kpi-card";
import { MetricAudit } from "./metric-audit";
import { DashboardSkeleton } from "./data-status";
import { dashboardSummaryState, lifecycleLabels, metricFor, metricState, periodMetrics } from "./dashboard-model";

export function DashboardOverview() {
  const search = useSearchParams();
  const router = useRouter();
  const auth = useAuth();
  const defaults = datePreset(30);
  const from = search.get("from") ?? defaults.from;
  const to = search.get("to") ?? defaults.to;
  const bucket: Period["bucket"] = search.get("bucket") === "week" ? "week" : search.get("bucket") === "month" ? "month" : "day";
  const period = { from, to, bucket };
  const page = Math.max(1, Number(search.get("queuePage")) || 1);
  const queueKind = search.get("queueKind") ?? undefined;
  const [data, setData] = useState<Overview | null>(null);
  const [work, setWork] = useState<Queue | null>(null);
  const [error, setError] = useState(false);
  const [queueError, setQueueError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState<string | null>(null);
  const sequence = useRef(0);
  const allowed = auth.hasPermission("FINANCIAL_DATA_READ");
  const load = useCallback(async () => {
    if (!allowed) return;
    const current = ++sequence.current;
    setLoading(true);
    setError(false);
    setQueueError(false);
    const [summary, tasks] = await Promise.allSettled([overview({ from, to, bucket }), queue(page, queueKind)]);
    if (current !== sequence.current) return;
    setData(summary.status === "fulfilled" ? summary.value : null);
    setError(summary.status === "rejected");
    setWork(tasks.status === "fulfilled" ? tasks.value : null);
    setQueueError(tasks.status === "rejected");
    setLoading(false);
  }, [allowed, from, to, bucket, page, queueKind]);
  const cancelRequests = useCallback(() => { sequence.current++; }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => { clearTimeout(timer); cancelRequests(); };
  }, [load, cancelRequests]);
  function change(nextPeriod: Period) {
    setLoading(true);
    setAudit(null);
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(nextPeriod)) next.set(key, value);
    next.delete("queuePage");
    router.replace(`/dashboard?${next}`);
  }
  if (auth.isLoading) return <PageContainer><DashboardSkeleton/></PageContainer>;
  if (!allowed) return <PageContainer><p role="alert" className="rounded-xl border p-6">Bạn không có quyền xem dữ liệu tài chính.</p></PageContainer>;
  const icons = [ArrowUpRight, ArrowDownLeft, Coins, HandCoins];
  const summaryState = dashboardSummaryState(loading, error, data);
  const operationsAvailable = data?.sections.operations === "AVAILABLE";
  return <PageContainer className="gap-6 py-6 md:py-8">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-primary">Quản trị tài chính</p><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Tổng quan</h1><p className="mt-2 text-sm text-muted-foreground">Theo dõi dòng tiền và những khoản vay cần chú ý.</p></div>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href={`/reports?from=${from}&to=${to}&bucket=${bucket}`}>Mở báo cáo</Link></Button><Button variant="outline" disabled={loading} onClick={() => void load()}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Làm mới</Button></div>
    </header>
    <PeriodFilter value={period} onChange={change}/>
    {summaryState === "loading" ? <DashboardSkeleton/> : summaryState === "error" ? <div role="alert" className="rounded-2xl border border-destructive/30 bg-card p-8"><TriangleAlert className="mb-3 h-6 w-6 text-amber-400"/><h2 className="font-semibold">Không thể tải tổng quan</h2><p className="my-3 text-sm text-muted-foreground">Kiểm tra kết nối và thử lại để xem số liệu mới nhất.</p><Button onClick={() => void load()}>Thử lại</Button></div> : summaryState === "available" && data ? <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-sm">
        <p className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-amber-400"/>{data.metrics.some((item) => metricState(item) !== "available") || Object.values(data.sections).some((status) => status !== "AVAILABLE") ? "Một số chỉ tiêu cần xác minh nguồn dữ liệu." : "Dữ liệu đã sẵn sàng để đối chiếu."}</p>
        <button onClick={() => setAudit("all")} className="font-medium text-primary hover:underline">Kiểm tra nguồn</button>
      </div>
      <section aria-labelledby="period-title" className="space-y-4">
        <div><h2 id="period-title" className="text-lg font-semibold">Dòng tiền trong kỳ</h2><p className="mt-1 text-sm text-muted-foreground">{new Date(`${from}T00:00:00`).toLocaleDateString("vi-VN")} – {new Date(`${to}T00:00:00`).toLocaleDateString("vi-VN")}</p></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{periodMetrics.map((item, index) => <KpiCard key={item.id} label={item.label} metric={metricFor(data, item.id, "SELECTED_PERIOD")} icon={icons[index]} period={period} onAudit={() => setAudit(item.id)}/>)}</div>
      </section>
      <section aria-labelledby="snapshot-title" className="space-y-4">
        <div><h2 id="snapshot-title" className="text-lg font-semibold">Trạng thái hiện tại</h2><p className="mt-1 text-sm text-muted-foreground">Tại lần tải gần nhất · Không phụ thuộc khoảng thời gian đã chọn</p></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Dư nợ gốc" metric={metricFor(data, "outstandingPrincipal", "CURRENT_SNAPSHOT")} icon={Wallet} period={period} onAudit={() => setAudit("outstandingPrincipal")}/>
          <KpiCard label="Đang gọi vốn" metric={metricFor(data, "fundingCount", "CURRENT_SNAPSHOT")} icon={Banknote} period={period} onAudit={() => setAudit("fundingCount")}/>
          {[{id: "overdue", label: "Khoản vay quá hạn", icon: TriangleAlert}, {id: "review", label: "Hồ sơ cần xử lý", icon: ClipboardCheck}].map((item) => { const operation = data.operations.find((op) => op.id === item.id); return <KpiCard key={item.id} label={item.label} count={operation?.count} countAvailable={operationsAvailable && !!operation} href={operation?.href} icon={item.icon} period={period} warning={item.id === "overdue"} onAudit={() => setAudit(item.id)}/>; })}
        </div>
      </section>
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <AnalyticsChart title="Dòng tiền" description="Trong kỳ · Tiền thực nhận và các khoản đã chi trả" rows={data.cashflow} unavailable={data.sections.cashflow !== "AVAILABLE" || ["netDisbursed", "repayment", "investorPayout"].some((id) => metricState(metricFor(data, id, "SELECTED_PERIOD")) !== "available")} label="date" monetary series={[{key: "disbursement", name: "Người vay thực nhận"}, {key: "repayment", name: "Thu nợ"}, {key: "payout", name: "Trả nhà đầu tư"}]}/>
        <AnalyticsChart title="Trạng thái khoản vay" description="Hiện tại · Theo trạng thái của hồ sơ vay" rows={data.lifecycle.map((row) => ({status: lifecycleLabels[row._id] ?? "Trạng thái khác", count: row.count}))} unavailable={data.sections.lifecycle !== "AVAILABLE"} label="status" series={[{key: "count", name: "Khoản vay"}]}/>
      </div>
      <section id="action-center" className="min-w-0 space-y-3">
        {queueKind && <div className="flex flex-wrap items-center gap-3 text-sm"><span>Đang lọc công việc cần xử lý</span><Button variant="outline" size="sm" onClick={() => { const next = new URLSearchParams(search.toString()); next.delete("queueKind"); next.delete("queuePage"); router.replace(`/dashboard?${next}#action-center`); }}>Xem tất cả</Button></div>}
        {work && <PriorityQueue data={work} onPage={(nextPage) => { const next = new URLSearchParams(search.toString()); next.set("queuePage", String(nextPage)); router.replace(`/dashboard?${next}#action-center`); }}/>} 
        {queueError && <div role="alert" className="rounded-xl border p-5 text-sm">Chưa tải được công việc cần xử lý. <button className="text-primary underline" onClick={() => void load()}>Thử lại</button></div>}
      </section>
      <MetricAudit selection={audit} data={data} period={period} onClose={() => setAudit(null)}/>
    </> : null}
  </PageContainer>;
}
