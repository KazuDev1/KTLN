"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface AuditLogEntry {
  id: string;
  time: string;
  user: string;
  module: string;
  action: string;
  oldValue: string;
  newValue: string;
  status: "success" | "warning";
}

const recentChanges: AuditLogEntry[] = [
  {
    id: "1",
    time: "2026-07-13 11:24",
    user: "Mai Tran (Administrator)",
    module: "Security",
    action: "Update password minLength",
    oldValue: "8",
    newValue: "10",
    status: "success",
  },
  {
    id: "2",
    time: "2026-07-12 15:10",
    user: "Hoang Le (SecOps)",
    module: "Authentication",
    action: "Enable forced MFA",
    oldValue: "false",
    newValue: "true",
    status: "success",
  },
  {
    id: "3",
    time: "2026-07-10 09:42",
    user: "Linh Pham (SysAdmin)",
    module: "General",
    action: "Modify company Address",
    oldValue: "Old Town Address",
    newValue: "123 Financial District",
    status: "success",
  },
];

export function AuditLogSection() {
  const t = useTranslations("settings");

  return (
    <SectionCard
      title={t("auditLogs.title")}
      description={t("auditLogs.description")}
      actions={
        <Button asChild size="sm" variant="outline">
          <Link href="/audit-logs">{t("auditLogs.shortcutLink")}</Link>
        </Button>
      }
    >
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnTime")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnUser")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnModule")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnAction")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnOld")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnNew")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {recentChanges.map((log) => (
              <tr key={log.id} className="border-b border-border last:border-0 hover:bg-muted/10 transition-colors">
                <td className="p-3 font-mono">{log.time}</td>
                <td className="p-3 font-medium">{log.user}</td>
                <td className="p-3">{log.module}</td>
                <td className="p-3">{log.action}</td>
                <td className="p-3 font-mono max-w-28 truncate" title={log.oldValue}>
                  {log.oldValue}
                </td>
                <td className="p-3 font-mono max-w-28 truncate" title={log.newValue}>
                  {log.newValue}
                </td>
                <td className="p-3">
                  <Badge
                    className={
                      log.status === "success"
                        ? "bg-success/20 text-success border-success/30 hover:bg-success/20"
                        : "bg-warning/20 text-warning border-warning/30 hover:bg-warning/20"
                    }
                    variant="outline"
                  >
                    {t("statusHealthy")}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
