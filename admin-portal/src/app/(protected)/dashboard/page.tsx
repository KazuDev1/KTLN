"use client";

import { AlertTriangle, BadgeCheck, Database, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { MetricCard } from "@/components/cards/metric-card";
import { SectionCard } from "@/components/cards/section-card";
import { SummaryCard } from "@/components/cards/summary-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";

export default function DashboardPage() {
  const tDashboard = useTranslations("dashboard");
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
      <section className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <SectionCard
          description={tDashboard("table.description")}
          title={tDashboard("table.title")}
        >
          <EmptyState message={tDashboard("table.description")} title={tDashboard("table.title")} />
        </SectionCard>
        <div className="space-y-4">
          <SummaryCard label={tDashboard("summary.routeProtection")}>
            {tDashboard("summary.routeProtectionText")}
          </SummaryCard>
          <SummaryCard label={tDashboard("summary.statusLanguage")}>
            <p className="text-sm text-muted-foreground">{tDashboard("summary.statusLanguage")}</p>
          </SummaryCard>
        </div>
      </section>
    </PageContainer>
  );
}
