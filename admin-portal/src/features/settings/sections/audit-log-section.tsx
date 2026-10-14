"use client";
import { displayText } from "@/lib/display-labels";
import { formatDate } from "@/lib/business-format";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/features/auth/auth-context";
import { getAuditLogs } from "@/features/audit-logs/services/audit-logs-api";
import type { AuditLogEntry } from "@/features/audit-logs/types/audit-logs-types";

export function AuditLogSection() {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true); setError(null);
    try {
      const response = await getAuditLogs(accessToken, {
        action: "SYSTEM_SETTINGS_UPDATED",
        limit: 5,
      });
      setEntries(response.items);
    } catch {
      setError("Không tải được lịch sử cấu hình.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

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
      {error && <p role="alert">{error} <Button onClick={() => void load()}>Thử lại</Button></p>}
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnTime")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnUser")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnAction")}</th>
              <th className="p-3 font-semibold text-muted-foreground">{t("auditLogs.columnStatus")}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="p-3 text-muted-foreground" colSpan={4}>…</td>
              </tr>
            ) : error ? <tr><td colSpan={4} className="p-3">Chưa tải được dữ liệu</td></tr> : entries.length ? (
              entries.map((log) => (
                <tr key={log.id} className="border-b border-border last:border-0 hover:bg-muted/10 transition-colors">
                  <td className="p-3 font-mono whitespace-nowrap">
                    {formatDate(log.createdAt)}
                  </td>
                  <td className="p-3 font-medium">{log.actorName ?? log.actorKind}</td>
                  <td className="p-3 font-mono">{displayText(log.action)}</td>
                  <td className="p-3">
                    <Badge
                      className={
                        log.result === "SUCCESS"
                          ? "bg-success/20 text-success border-success/30 hover:bg-success/20"
                          : "bg-warning/20 text-warning border-warning/30 hover:bg-warning/20"
                      }
                      variant="outline"
                    >
                      {displayText(log.result)}
                    </Badge>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="p-3 text-muted-foreground" colSpan={4}>{t("auditLogs.emptyRecent")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
