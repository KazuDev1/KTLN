"use client";

import { useTranslations } from "next-intl";
import { SectionCard } from "@/components/cards/section-card";
import { Badge } from "@/components/ui/badge";
import { Cpu, Server, Terminal, CalendarDays, Activity } from "lucide-react";

export function SystemSection() {
  const t = useTranslations("settings");

  return (
    <SectionCard title={t("system.title")} description={t("system.description")}>
      <div className="space-y-4 max-w-xl">
        <div className="flex items-center gap-3 border-b border-border pb-3">
          <div className="p-2 rounded-lg bg-success/10 text-success">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("system.healthStatus")}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="h-2 w-2 rounded-full bg-success animate-pulse" />
              <span className="text-sm font-semibold">{t("system.running")} (Healthy)</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-border pb-3">
          <div className="flex gap-2.5 items-start">
            <Server className="h-4 w-4 text-muted-foreground mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t("system.appVersion")}
              </p>
              <p className="text-sm font-medium mt-0.5">v1.4.0</p>
            </div>
          </div>

          <div className="flex gap-2.5 items-start">
            <Cpu className="h-4 w-4 text-muted-foreground mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t("system.nodeVersion")}
              </p>
              <p className="text-sm font-mono mt-0.5">v20.12.2</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-border pb-3">
          <div className="flex gap-2.5 items-start">
            <Cpu className="h-4 w-4 text-muted-foreground mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t("system.dbVersion")}
              </p>
              <p className="text-sm font-medium mt-0.5">PostgreSQL 16.2</p>
            </div>
          </div>

          <div className="flex gap-2.5 items-start">
            <Terminal className="h-4 w-4 text-muted-foreground mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                {t("system.buildNumber")}
              </p>
              <p className="text-sm font-mono mt-0.5">b_724810-prod</p>
            </div>
          </div>
        </div>

        <div className="flex gap-2.5 items-start">
          <CalendarDays className="h-4 w-4 text-muted-foreground mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("system.deploymentDate")}
            </p>
            <p className="text-sm font-medium mt-0.5">2026-07-13 09:30:12 (+07:00)</p>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
