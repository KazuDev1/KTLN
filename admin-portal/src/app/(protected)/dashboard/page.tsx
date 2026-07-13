"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, BadgeCheck, Database, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { MetricCard } from "@/components/cards/metric-card";
import { SectionCard } from "@/components/cards/section-card";
import { SummaryCard } from "@/components/cards/summary-card";
import { DataTable } from "@/components/data-table/data-table";
import { StatusBadge } from "@/components/status/status-badge";
import { Button } from "@/components/ui/button";
import type { BusinessStatus } from "@/config/status";
import { formatMoney } from "@/lib/utils";
import { LoanVolumeChart } from "@/features/dashboard/components/charts/LoanVolumeChart";
import { LoanStatusChart } from "@/features/dashboard/components/charts/LoanStatusChart";
import { CashFlowChart } from "@/features/dashboard/components/charts/CashFlowChart";
import { RiskDistributionChart } from "@/features/dashboard/components/charts/RiskDistributionChart";

interface FoundationRecord {
  amount: number;
  owner: string;
  reference: string;
  status: BusinessStatus;
}

export default function DashboardPage() {
  const tCommon = useTranslations("common");
  const tDashboard = useTranslations("dashboard");
  const records: FoundationRecord[] = useMemo(
    () => [
      {
        amount: 125000000,
        owner: tDashboard("records.creditOperations"),
        reference: "UI-FOUND-001",
        status: "Under Review",
      },
      {
        amount: 87000000,
        owner: tDashboard("records.riskReview"),
        reference: "UI-FOUND-002",
        status: "Suspicious",
      },
      {
        amount: 240000000,
        owner: tDashboard("records.financeControl"),
        reference: "UI-FOUND-003",
        status: "Approved",
      },
    ],
    [tDashboard],
  );
  const columns: ColumnDef<FoundationRecord>[] = useMemo(
    () => [
      {
        accessorKey: "reference",
        header: tDashboard("table.reference"),
      },
      {
        accessorKey: "owner",
        header: tDashboard("table.owner"),
      },
      {
        accessorKey: "status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        header: tDashboard("table.status"),
      },
      {
        accessorKey: "amount",
        cell: ({ row }) => (
          <span className="block text-right tabular-nums">
            {formatMoney(row.original.amount)}
          </span>
        ),
        header: tDashboard("table.amount"),
      },
    ],
    [tDashboard],
  );

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        actions={
          <Button variant="outline">
            {tDashboard("actions.reviewFoundation")}
          </Button>
        }
        description={tDashboard("description")}
        eyebrow={tDashboard("eyebrow")}
        title={tDashboard("title")}
      />
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={<ShieldCheck className="h-4 w-4 text-muted-foreground" />}
          label={tDashboard("metrics.navigationLabel")}
          trend={{ direction: "up", label: tDashboard("metrics.navigationTrend") }}
          value={tDashboard("metrics.navigationValue")}
        />
        <MetricCard
          icon={<Database className="h-4 w-4 text-muted-foreground" />}
          label={tDashboard("metrics.apiLabel")}
          trend={{ direction: "up", label: tDashboard("metrics.apiTrend") }}
          value={tDashboard("metrics.apiValue")}
        />
        <MetricCard
          icon={<BadgeCheck className="h-4 w-4 text-muted-foreground" />}
          label={tDashboard("metrics.themeLabel")}
          trend={{ direction: "up", label: tDashboard("metrics.themeTrend") }}
          value={tDashboard("metrics.themeValue")}
        />
        <MetricCard
          icon={<AlertTriangle className="h-4 w-4 text-muted-foreground" />}
          label={tDashboard("metrics.statusLabel")}
          trend={{ direction: "up", label: tDashboard("metrics.statusTrend") }}
          value={tDashboard("metrics.statusValue")}
        />
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <LoanVolumeChart />
        <LoanStatusChart />
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <CashFlowChart />
        <RiskDistributionChart />
      </section>
      <section className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <SectionCard
          description={tDashboard("table.description")}
          title={tDashboard("table.title")}
        >
          <DataTable
            actions={
              <Button size="sm" variant="outline">
                {tCommon("actions.export")}
              </Button>
            }
            bulkActions={
              <Button size="sm" variant="secondary">
                {tCommon("actions.bulkAction")}
              </Button>
            }
            columns={columns}
            data={records}
            searchPlaceholder={tDashboard("table.searchPlaceholder")}
          />
        </SectionCard>
        <div className="space-y-4">
          <SummaryCard label={tDashboard("summary.routeProtection")}>
            {tDashboard("summary.routeProtectionText")}
          </SummaryCard>
          <SummaryCard label={tDashboard("summary.statusLanguage")}>
            <div className="flex flex-wrap gap-2">
              <StatusBadge status="Pending" />
              <StatusBadge status="Overdue" />
              <StatusBadge status="Blocked" />
            </div>
          </SummaryCard>
        </div>
      </section>
    </PageContainer>
  );
}
