"use client";

import { useTranslations } from "next-intl";
import { SectionCard } from "@/components/cards/section-card";
import { Badge } from "@/components/ui/badge";

export function OrganizationSection() {
  const t = useTranslations("settings");

  return (
    <SectionCard title={t("organization.title")} description={t("organization.description")}>
      <div className="space-y-4 max-w-xl">
        <div className="grid grid-cols-2 gap-4 border-b border-border pb-3">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.orgName")}
            </p>
            <p className="text-sm font-medium mt-1">Fintech Global Inc.</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.orgId")}
            </p>
            <p className="text-sm font-mono mt-1">org_2849104820</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-border pb-3">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.createdDate")}
            </p>
            <p className="text-sm font-medium mt-1">2026-01-15</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.environment")}
            </p>
            <div className="mt-1">
              <Badge className="bg-warning/20 text-warning border-warning/30 hover:bg-warning/20" variant="outline">
                {t("organization.envStaging")}
              </Badge>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.currentPlan")}
            </p>
            <p className="text-sm font-medium mt-1">Enterprise Plus</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("organization.license")}
            </p>
            <div className="mt-1">
              <Badge className="bg-success/20 text-success border-success/30 hover:bg-success/20" variant="outline">
                {t("statusActive")}
              </Badge>
            </div>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
