"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X, ArrowRight, Link as LinkIcon, ShieldCheck, ShieldAlert, BadgeInfo, AlertOctagon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { AuditLogEntry, AuditSeverity } from "../types/audit-logs-types";
import { AuditLogJsonViewer } from "./audit-log-json-viewer";
import { AuditLogTimeline } from "./audit-log-timeline";
import { cn } from "@/lib/utils";
import { statusConfig } from "@/config/status";

interface AuditLogDrawerProps {
  log: AuditLogEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function severityConfig(severity: AuditSeverity) {
  switch (severity) {
    case "critical":
      return { className: "border-destructive/30 bg-destructive/10 text-destructive", icon: AlertOctagon };
    case "high":
      return { className: "border-destructive/30 bg-destructive/10 text-destructive", icon: ShieldAlert };
    case "medium":
      return { className: "border-warning/30 bg-warning/10 text-warning", icon: ShieldAlert };
    case "low":
    default:
      return { className: "border-info/30 bg-info/10 text-info", icon: BadgeInfo };
  }
}

export function AuditLogDrawer({ log, open, onOpenChange }: AuditLogDrawerProps) {
  const t = useTranslations("audit-logs");
  const tCommon = useTranslations("common");

  if (!log) return null;

  const severityData = severityConfig(log.severity);
  const SeverityIcon = severityData.icon;
  const statusData = statusConfig[log.status];
  const StatusIcon = statusData ? statusData.icon : ShieldCheck;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs transition-opacity duration-300" />
        <DialogPrimitive.Content className="fixed right-0 top-0 bottom-0 z-50 h-full w-full max-w-lg border-l border-border bg-card shadow-2xl focus:outline-none flex flex-col transition-transform duration-300 animate-in slide-in-from-right">
          
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <div>
              <DialogPrimitive.Title className="text-sm font-bold tracking-tight">
                {t("drawer.title")}
              </DialogPrimitive.Title>
              <p className="text-xs text-muted-foreground mt-0.5 font-mono">{log.id}</p>
            </div>
            <DialogPrimitive.Close asChild>
              <Button aria-label="Close dialog" size="icon" variant="ghost" className="h-8 w-8">
                <X className="h-4 w-4" />
              </Button>
            </DialogPrimitive.Close>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto sidebar-scrollbar p-6 space-y-6">
            
            {/* General Info */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {t("drawer.generalInfo")}
              </h4>
              <div className="rounded-xl border border-border bg-muted/10 p-4 space-y-3">
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.timestamp")}</span>
                  <span className="font-semibold text-right">{log.timestamp}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.administrator")}</span>
                  <span className="font-semibold text-right">{log.administrator}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("drawer.userId")}</span>
                  <span className="font-mono text-right">{log.userId}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("drawer.sessionId")}</span>
                  <span className="font-mono text-right max-w-[200px] truncate" title={log.sessionId}>
                    {log.sessionId}
                  </span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.module")}</span>
                  <span className="font-semibold text-right">{log.module}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.action")}</span>
                  <span className="font-semibold text-right">{log.action}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.duration")}</span>
                  <span className="font-mono text-right">{log.duration} ms</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.ipAddress")}</span>
                  <span className="font-mono text-right">{log.ipAddress}</span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">User Agent</span>
                  <span className="text-right max-w-[200px] truncate" title={`${log.browser} on ${log.os}`}>
                    {log.browser} · {log.os}
                  </span>
                </div>
                <div className="flex items-start justify-between text-xs gap-2">
                  <span className="text-muted-foreground">{t("columns.location")}</span>
                  <span className="font-semibold text-right">{log.location}</span>
                </div>
                
                <Separator />
                
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-muted-foreground font-semibold">{t("columns.severity")}</span>
                  <Badge className={cn(severityData.className, "text-[10px]")} variant="outline">
                    <SeverityIcon className="h-3 w-3 mr-1 shrink-0" />
                    {t(`severity.${log.severity}`)}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground font-semibold">{t("columns.status")}</span>
                  <Badge className={cn(statusData ? statusData.className : "", "text-[10px]")} variant="outline">
                    <StatusIcon className="h-3 w-3 mr-1 shrink-0" />
                    {t(`status.${log.status}`)}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Change Details (Diff Viewer) */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {t("drawer.changeDetails")}
              </h4>
              {log.changes && log.changes.length > 0 ? (
                <div className="border border-border rounded-xl bg-muted/10 overflow-hidden text-xs">
                  <div className="grid grid-cols-[1.5fr_1fr_1fr] bg-muted/30 border-b border-border p-2.5 font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
                    <span>Field</span>
                    <span>{t("drawer.oldValue")}</span>
                    <span>{t("drawer.newValue")}</span>
                  </div>
                  <div className="divide-y divide-border">
                    {log.changes.map((change, idx) => (
                      <div key={idx} className="grid grid-cols-[1.5fr_1fr_1fr] p-2.5 items-center">
                        <span className="font-medium text-foreground">{change.field}</span>
                        <span className="font-mono text-muted-foreground max-w-[120px] truncate" title={change.oldValue}>
                          {change.oldValue}
                        </span>
                        <div className="flex items-center gap-1 min-w-0">
                          <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="font-mono text-success font-semibold max-w-[100px] truncate" title={change.newValue}>
                            {change.newValue}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border bg-muted/5 p-4 text-xs text-muted-foreground text-center">
                  {t("drawer.noChanges")}
                </div>
              )}
            </div>

            {/* Timelines */}
            {log.timeline ? (
              <AuditLogTimeline timeline={log.timeline} />
            ) : null}

            {/* Collapsible JSON Payloads */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                {t("drawer.jsonPayload")}
              </h4>
              <div className="space-y-2">
                <AuditLogJsonViewer title={t("drawer.requestPayload")} data={log.requestPayload} />
                <AuditLogJsonViewer title={t("drawer.responsePayload")} data={log.responsePayload} />
              </div>
            </div>

            {/* Related Resources */}
            {log.related && log.related.length > 0 ? (
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  {t("drawer.relatedInfo")}
                </h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  {log.related.map((rel, idx) => {
                    let path = "";
                    let labelKey = "";
                    
                    if (rel.type === "user") {
                      path = "/users";
                      labelKey = t("drawer.affectedUser");
                    } else if (rel.type === "loan") {
                      path = "/loan-applications";
                      labelKey = t("drawer.affectedLoan");
                    } else if (rel.type === "ekyc") {
                      path = "/ekyc-reviews";
                      labelKey = t("drawer.affectedEkyc");
                    } else if (rel.type === "transaction") {
                      path = "/transactions";
                      labelKey = t("drawer.affectedTransaction");
                    }

                    return (
                      <Link
                        key={idx}
                        href={path}
                        className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted/10 hover:bg-muted/30 transition-colors text-xs font-medium"
                      >
                        <LinkIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{labelKey}</p>
                          <p className="font-semibold text-foreground truncate mt-0.5">{rel.name}</p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : null}

          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
