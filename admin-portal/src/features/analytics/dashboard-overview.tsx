"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeftRight,
  Banknote,
  FileCheck2,
  FileText,
  Landmark,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  UsersRound,
  Wallet,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { overview, type Overview, type Period } from "./analytics-api";
import { datePreset } from "./analytics-format";
import { PeriodFilter } from "./period-filter";
import { AnalyticsChart } from "./analytics-chart";
import { KpiCard } from "./kpi-card";
import { MetricAudit } from "./metric-audit";
import { DashboardSkeleton } from "./data-status";
import { LoanStatusCard } from "./loan-status-card";
import { LoanWatchCard } from "./loan-watch-card";
import {
  dashboardSummaryState,
  lifecycleBreakdown,
  metricFor,
} from "./dashboard-model";

const DAY_MS = 86_400_000;

function shiftDate(value: string, days: number) {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp)
    ? new Date(timestamp + days * DAY_MS).toISOString().slice(0, 10)
    : value;
}

export function DashboardOverview() {
  const search = useSearchParams();
  const router = useRouter();
  const auth = useAuth();
  const defaults = datePreset(30);
  const to = search.has("to") ? search.get("to") ?? "" : defaults.to;
  const from = search.has("from")
    ? search.get("from") ?? ""
    : shiftDate(to || defaults.to, -29);
  const bucket: Period["bucket"] =
    search.get("bucket") === "week"
      ? "week"
      : search.get("bucket") === "month"
        ? "month"
        : "day";
  const selectedPeriod = { from, to, bucket };
  const period = {
    from: from || shiftDate(to || defaults.to, -29),
    to: to || defaults.to,
    bucket,
  };
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState<string | null>(null);
  const sequence = useRef(0);

  const allowed = auth.hasPermission("FINANCIAL_DATA_READ");

  const load = useCallback(async () => {
    if (!allowed) return;
    const current = ++sequence.current;
    setLoading(true);
    setError(false);
    try {
      const summary = await overview({ from, to, bucket });
      if (current !== sequence.current) return;
      setData(summary);
    } catch {
      if (current !== sequence.current) return;
      setData(null);
      setError(true);
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [allowed, from, to, bucket]);

  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("pera:copilot-change", refresh);
    return () => window.removeEventListener("pera:copilot-change", refresh);
  }, [load]);

  const cancelRequests = useCallback(() => {
    sequence.current++;
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      cancelRequests();
    };
  }, [load, cancelRequests]);

  function change(nextPeriod: Period) {
    setLoading(true);
    setAudit(null);
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(nextPeriod)) next.set(key, value);
    router.replace(`/dashboard?${next}`);
  }

  if (auth.isLoading) {
    return (
      <PageContainer className="py-5">
        <DashboardSkeleton />
      </PageContainer>
    );
  }

  if (!allowed) {
    return (
      <PageContainer className="py-5">
        <Card role="alert">
          <CardContent className="flex flex-col items-center justify-center p-12 text-center">
            <ShieldAlert className="mb-3 size-10 text-muted-foreground/60" />
            <h2 className="text-base font-semibold">Quyền truy cập bị hạn chế</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tài khoản chưa được cấp quyền xem dữ liệu tài chính.
            </p>
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  const summaryState = dashboardSummaryState(loading, error, data);

  return (
    <PageContainer className="gap-5 py-5">
      {/* Page Header */}
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Tổng quan
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Theo dõi dòng tiền, khoản vay và tình hình vận hành trong khoảng thời gian đã chọn.
        </p>
      </div>

      {/* Operational Quick Links & Period Toolbar on the same row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Việc cần xử lý" className="scrollbar-hidden flex w-full flex-nowrap items-center gap-2 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
          {auth.hasPermission("USER_READ") ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 rounded-full bg-card px-3 text-xs font-medium text-muted-foreground shadow-xs hover:border-primary/40 hover:bg-primary-soft/50 hover:text-primary"
            >
              <Link href="/ekyc-reviews?status=SUBMITTED">
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                eKYC chờ duyệt
              </Link>
            </Button>
          ) : null}
          {allowed ? (
            <>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 rounded-full bg-card px-3 text-xs font-medium text-muted-foreground shadow-xs hover:border-primary/40 hover:bg-primary-soft/50 hover:text-primary"
              >
                <Link href="/loan-applications?reviewScope=NEEDS_REVIEW&reviewReadyOnly=true">
                  <FileText aria-hidden="true" className="size-3.5" />
                  Hồ sơ chờ duyệt
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 rounded-full bg-card px-3 text-xs font-medium text-muted-foreground shadow-xs hover:border-primary/40 hover:bg-primary-soft/50 hover:text-primary"
              >
                <Link href="/loans?status=FUNDED">
                  <Wallet aria-hidden="true" className="size-3.5" />
                  Khoản vay chờ giải ngân
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="h-9 rounded-full bg-card px-3 text-xs font-medium text-muted-foreground shadow-xs hover:border-primary/40 hover:bg-primary-soft/50 hover:text-primary"
              >
                <Link href="/payments?status=FAILED">
                  <AlertCircle aria-hidden="true" className="size-3.5" />
                  Giao dịch lỗi
                </Link>
              </Button>
            </>
          ) : null}
        </nav>

        <div className="flex max-w-full flex-wrap items-center gap-2 lg:justify-end">
          <PeriodFilter value={selectedPeriod} onChange={change} />
          <div className="flex shrink-0 items-center gap-2">
            {data ? (
              <Button
                size="sm"
                onClick={() => setAudit("all")}
                className="h-9 rounded-lg px-3 text-sm font-medium"
              >
                <ArrowLeftRight aria-hidden="true" className="size-4 shrink-0" />
                <span>Đối soát nguồn</span>
              </Button>
            ) : null}

            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void load()}
              className="h-9 rounded-lg bg-card px-3 text-sm font-medium shadow-xs"
            >
              <RefreshCw
                aria-hidden="true"
                className={cn("size-4 shrink-0", loading && "animate-spin")}
              />
              <span>Làm mới</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content States */}
      {summaryState === "loading" ? (
        <DashboardSkeleton />
      ) : summaryState === "error" ? (
        <Card role="alert" className="border-destructive/30 bg-destructive/[0.03]">
          <CardContent className="flex flex-col items-center justify-center p-10 text-center">
            <TriangleAlert className="mb-3 size-10 text-amber-500" />
            <h2 className="text-base font-semibold text-foreground">
              Không thể tải dữ liệu tổng quan
            </h2>
            <Button size="sm" onClick={() => void load()} className="mt-4">
              Thử lại
            </Button>
          </CardContent>
        </Card>
      ) : summaryState === "available" && data ? (
        <>
          {/* System-wide lending KPIs; the date filter applies to charts below. */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Tổng người dùng"
              metric={metricFor(data, "customerCount", "CURRENT_SNAPSHOT")}
              icon={UsersRound}
              countUnit="tài khoản"
              subtitle="Người vay và nhà đầu tư, không tính tài khoản nhân sự."
              emptyLabel="Chưa có tài khoản phù hợp"
              onAudit={() => setAudit("customerCount")}
            />

            <KpiCard
              label="Tổng hợp đồng vay"
              metric={metricFor(data, "signedLoanContractCount", "CURRENT_SNAPSHOT")}
              icon={FileCheck2}
              countUnit="hợp đồng"
              subtitle="Hợp đồng vay cuối cùng đã ký và còn hiệu lực."
              emptyLabel="Chưa có hợp đồng hợp lệ"
              onAudit={() => setAudit("signedLoanContractCount")}
            />

            <KpiCard
              label="Tổng tiền giải ngân"
              metric={metricFor(data, "totalDisbursed", "ALL_HISTORY")}
              icon={Banknote}
              subtitle="Lũy kế toàn thời gian từ các khoản giải ngân thành công."
              onAudit={() => setAudit("totalDisbursed")}
            />

            <KpiCard
              label="Tổng dư nợ hiện tại"
              metric={metricFor(data, "outstandingPrincipal", "CURRENT_SNAPSHOT")}
              icon={Landmark}
              subtitle="Số dư tại thời điểm tải, chỉ tính phần gốc chưa thu."
              emptyLabel="Không còn dư nợ gốc"
              onAudit={() => setAudit("outstandingPrincipal")}
            />
          </section>

          {/* Interactive charts: period series followed by current snapshots. */}
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <AnalyticsChart
              title="Xu hướng dòng tiền"
              description="Theo khoảng chia đã chọn trong kỳ; chỉ gồm giải ngân và các khoản thu, chi đã hoàn tất."
              rows={data.cashflow}
              unavailable={data.sections.cashflow !== "AVAILABLE"}
              label="date"
              monetary
              zeroValuesAreEmpty
              emptyMessage="Không có dòng tiền hoàn tất trong kỳ đã chọn."
              series={[
                { key: "disbursement", name: "Giải ngân thực nhận" },
                { key: "principalCollected", name: "Thu nợ gốc" },
                { key: "payout", name: "Trả nhà đầu tư" },
              ]}
            />

            <AnalyticsChart
              title="Cơ cấu vòng đời khoản vay"
              description="Ảnh chụp hiện tại, không phụ thuộc bộ lọc ngày. Các trạng thái tương đương được gộp theo nhóm nghiệp vụ."
              rows={lifecycleBreakdown(data.lifecycle)}
              unavailable={data.sections.lifecycle !== "AVAILABLE"}
              label="status"
              allowPie
              emptyMessage="Chưa có khoản vay trong hệ thống."
              series={[{ key: "count", name: "Khoản vay" }]}
            />

            <LoanStatusCard
              rows={data.lifecycle}
              unavailable={data.sections.lifecycle !== "AVAILABLE"}
            />

            <LoanWatchCard
              data={data.loanWatch}
              unavailable={data.sections.loanWatch !== "AVAILABLE"}
            />
          </div>

          {/* Metric Audit Dialog */}
          <MetricAudit
            selection={audit}
            data={data}
            period={period}
            onClose={() => setAudit(null)}
          />
        </>
      ) : null}
    </PageContainer>
  );
}
