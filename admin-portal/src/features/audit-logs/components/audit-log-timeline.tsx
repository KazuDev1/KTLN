"use client";

import { useTranslations } from "next-intl";

interface AuditLogTimelineProps {
  timeline?: {
    requested: string;
    validated: string;
    executed: string;
    completed: string;
  };
}

export function AuditLogTimeline({ timeline }: AuditLogTimelineProps) {
  const t = useTranslations("audit-logs.drawer");

  if (!timeline) return null;

  const steps = [
    { label: t("timelineRequested"), time: timeline.requested, status: "success" },
    { label: t("timelineValidated"), time: timeline.validated, status: "success" },
    { label: t("timelineExecuted"), time: timeline.executed, status: "success" },
    { label: t("timelineCompleted"), time: timeline.completed, status: "success" },
  ];

  return (
    <div className="space-y-4">
      <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
        {t("timeline")}
      </h4>
      <div className="relative border-l border-border pl-4 space-y-4 ml-1">
        {steps.map((step, idx) => (
          <div key={idx} className="relative flex items-center justify-between">
            <span className="absolute -left-[21px] flex h-2.5 w-2.5 items-center justify-center rounded-full bg-success ring-4 ring-card" />
            <div>
              <p className="text-xs font-medium text-foreground">{step.label}</p>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">{step.time}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
