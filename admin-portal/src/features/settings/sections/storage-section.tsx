"use client";

import { useTranslations } from "next-intl";
import { SectionCard } from "@/components/cards/section-card";
import { Badge } from "@/components/ui/badge";
import { Database, Zap, HardDrive, ShieldCheck } from "lucide-react";

export function StorageSection() {
  const t = useTranslations("settings");

  return (
    <SectionCard title={t("storage.title")} description={t("storage.description")}>
      <div className="space-y-6 max-w-2xl">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-muted/20 p-4 flex flex-col gap-3 justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">PostgreSQL</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm font-medium">{t("storage.database")}</span>
              <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20" variant="outline">
                {t("statusConnected")}
              </Badge>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 flex flex-col gap-3 justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-warning" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Redis Cache</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm font-medium">{t("storage.redis")}</span>
              <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20" variant="outline">
                {t("statusConnected")}
              </Badge>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 flex flex-col gap-3 justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-info" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">MinIO Object</span>
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-sm font-medium">{t("storage.minio")}</span>
              <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20" variant="outline">
                {t("statusConnected")}
              </Badge>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-semibold">{t("storage.disk")}</span>
            </div>
            <span className="text-xs font-mono font-medium">42.8 GB / 100 GB (42.8%)</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: "42.8%" }} />
          </div>
        </div>

        <div className="flex items-center gap-2 p-3 rounded-lg border border-success/20 bg-success/5 text-xs text-success">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{t("storage.health")}: {t("statusHealthy")} - All volumes connected. Last automated backup successfully completed at 2026-07-13 04:00 AM.</span>
        </div>
      </div>
    </SectionCard>
  );
}
