"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeftRight,
  Banknote,
  FileCheck2,
  Landmark,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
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
  metricState,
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
      <PageContainer>
        <DashboardSkeleton />
      </PageContainer>
    );
  }

  if (!allowed) {
    return (
      <PageContainer>
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-[10px] border border-border/80 bg-card p-12 text-center"
        >
          <ShieldAlert className="h-10 w-10 text-muted-foreground/60 mb-3" />
          <h2 className="text-base font-semibold">Quyền truy cập bị hạn chế</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tài khoản chưa được cấp quyền xem dữ liệu tài chính.
          </p>
        </div>
      </PageContainer>
    );
  }

  const summaryState = dashboardSummaryState(loading, error, data);

  const hasUnverified =
    data &&
    (data.metrics.some((item) => metricState(item) !== "available") ||
      Object.values(data.sections).some((status) => status !== "AVAILABLE"));

  return (
    <PageContainer className="gap-3 py-3">
      {/* Minimal Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">
            Tổng quan
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Theo dõi dòng tiền, khoản vay và tình hình vận hành trong khoảng thời gian đã chọn.
          </p>
        </div>

        <div className="flex max-w-full flex-wrap items-center justify-end gap-3">
          <PeriodFilter value={selectedPeriod} onChange={change} />
          <div className="flex shrink-0 items-center gap-3">
            {hasUnverified && (
              <Button
                onClick={() => setAudit("all")}
                className="h-10 w-[166px] rounded-md px-4 text-[15px] font-semibold shadow-[var(--shadow-md)]"
              >
                <ArrowLeftRight
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0"
                />
                <span>Đối soát nguồn</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="default"
              disabled={loading}
              onClick={() => void load()}
              className="h-10 w-[126px] rounded-md border-border/80 bg-card px-4 text-[15px] font-semibold shadow-[var(--shadow-md)] hover:bg-card"
            >
              <RefreshCw aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span>Làm mới</span>
            </Button>
          </div>
        </div>
      </div>

      <nav aria-label="Việc cần xử lý" className="flex flex-wrap gap-2">
        {auth.hasPermission("USER_READ") && (
          <Button asChild variant="outline" size="sm"><Link href="/ekyc-reviews?status=PENDING">eKYC chờ duyệt</Link></Button>
        )}
        {allowed && (
          <>
            <Button asChild variant="outline" size="sm"><Link href="/loan-applications?reviewScope=NEEDS_REVIEW&reviewReadyOnly=true">Hồ sơ chờ duyệt</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/loans?status=FUNDED">Khoản vay chờ giải ngân</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/payments?status=FAILED">Giao dịch lỗi</Link></Button>
          </>
        )}
      </nav>

      {/* Main Content States */}
      {summaryState === "loading" ? (
        <DashboardSkeleton />
      ) : summaryState === "error" ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center rounded-[10px] border border-destructive/30 bg-destructive/[0.03] p-10 text-center"
        >
          <TriangleAlert className="h-10 w-10 text-amber-500 mb-3" />
          <h2 className="text-base font-semibold text-foreground">
            Không thể tải dữ liệu tổng quan
          </h2>
          <Button
            size="sm"
            onClick={() => void load()}
            className="mt-4 rounded-[6px] text-xs font-medium"
          >
            Thử lại
          </Button>
        </div>
      ) : summaryState === "available" && data ? (
        <>
          {/* System-wide lending KPIs; the date filter applies to charts below. */}
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
