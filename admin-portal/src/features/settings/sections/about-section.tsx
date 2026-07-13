"use client";

import { useTranslations } from "next-intl";
import { SectionCard } from "@/components/cards/section-card";
import { BookOpen, GitFork, HelpCircle } from "lucide-react";

export function AboutSection() {
  const t = useTranslations("settings");

  return (
    <SectionCard title={t("about.title")} description={t("about.description")}>
      <div className="space-y-4 max-w-xl">
        <div className="border-b border-border pb-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {t("about.appName")}
          </p>
          <p className="text-sm font-semibold mt-0.5">Enterprise Fintech Admin Portal</p>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-border pb-3">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("about.version")}
            </p>
            <p className="text-sm font-medium mt-0.5">v1.4.0-stable</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("about.license")}
            </p>
            <p className="text-sm font-medium mt-0.5">Proprietary Enterprise License</p>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Resources
          </p>
          <div className="grid gap-2">
            <a
              href="https://docs.fintechglobal.com"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-border bg-muted/10 hover:bg-muted/30 transition-colors text-sm"
            >
              <BookOpen className="h-4 w-4 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium text-foreground">{t("about.docs")}</p>
                <p className="text-xs text-muted-foreground">docs.fintechglobal.com</p>
              </div>
            </a>

            <a
              href="https://github.com/fintechglobal/admin-portal"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2.5 p-3 rounded-lg border border-border bg-muted/10 hover:bg-muted/30 transition-colors text-sm"
            >
              <GitFork className="h-4 w-4 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium text-foreground">{t("about.repository")}</p>
                <p className="text-xs text-muted-foreground">github.com/fintechglobal/admin-portal</p>
              </div>
            </a>

            <div className="flex items-center gap-2.5 p-3 rounded-lg border border-border bg-muted/10 text-sm">
              <HelpCircle className="h-4 w-4 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium text-foreground">{t("about.support")}</p>
                <p className="text-xs text-muted-foreground">ops-support@fintechglobal.com</p>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-muted-foreground pt-2">
          © {new Date().getFullYear()} Fintech Global Inc. All rights reserved. Registered in Vietnam.
        </div>
      </div>
    </SectionCard>
  );
}
