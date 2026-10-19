"use client";
import { displayText } from "@/lib/display-labels";
import { formatDate } from "@/lib/business-format";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useTranslations } from "next-intl";
import {
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  ShieldAlert,
  XCircle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import type { AuditLogEntry } from "../types/audit-logs-types";
import { AuditLogJsonViewer } from "./audit-log-json-viewer";
import { cn } from "@/lib/utils";
import { CopyableId } from "@/components/ui/copyable-id";

interface AuditLogDrawerProps {
  log: AuditLogEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function resultConfig(result: string) {
  switch (result) {
    case "SUCCESS":
      return { className: "border-success/30 bg-success/10 text-success", icon: CheckCircle2 };
    case "FAILED":
      return { className: "border-destructive/30 bg-destructive/10 text-destructive", icon: XCircle };
    case "SKIPPED":
      return { className: "border-warning/30 bg-warning/10 text-warning", icon: MinusCircle };
    default:
      return { className: "border-border bg-muted text-muted-foreground", icon: HelpCircle };
  }
}

function actorKindLabel(kind: string, t: ReturnType<typeof useTranslations>) {
  return t(`actorKind.${kind}`);
}

/** Known results are translated; future backend results fall back to raw text. */
function resultLabel(result: string, t: ReturnType<typeof useTranslations>) {
  if (["SUCCESS", "FAILED", "SKIPPED"].includes(result)) return t(`result.${result}`);
  return result;
}

export function AuditLogDrawer({ log, open, onOpenChange }: AuditLogDrawerProps) {
  const t = useTranslations("audit-logs");

  if (!log) return null;

  const resultData = resultConfig(log.result);
  const ResultIcon = resultData.icon;

  return (
    <DialogPrimitive.Root onOpenChange={onOpenChange} open={open}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/35 backdrop-blur-xs transition-opacity duration-300" />
        <DialogPrimitive.Content className="fixed right-0 top-0 bottom-0 z-50 flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-2xl focus:outline-none transition-transform duration-300 animate-in slide-in-from-right">
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <div>
              <DialogPrimitive.Title className="text-sm font-bold tracking-tight">
                {t("drawer.title")}
              </DialogPrimitive.Title>
              <div className="mt-0.5"><CopyableId id={log.id} label="mã audit log" prefixLength={12} suffixLength={6} maxLength={22} /></div>
            </div>
            <DialogPrimitive.Close asChild>
              <Button aria-label="Đóng hộp thoại" className="h-8 w-8" size="icon" variant="ghost">
                <X className="h-4 w-4" />
              </Button>
            </DialogPrimitive.Close>
          </div>

          <div className="sidebar-scrollbar flex-1 space-y-5 overflow-y-auto p-5">
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t("drawer.generalInfo")}
              </h4>
              <div className="space-y-3 rounded-xl border border-border bg-muted/10 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("columns.timestamp")}</span>
                  <span className="text-right font-semibold">
                    {formatDate(log.createdAt)}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("columns.actor")}</span>
                  <span className="text-right font-semibold">{log.actorName ?? actorKindLabel(log.actorKind, t)}</span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("drawer.actorId")}</span>
                  {log.actorUserId ? <CopyableId id={log.actorUserId} label="mã người thao tác" prefixLength={10} suffixLength={6} maxLength={20} /> : <span className="font-mono text-right">—</span>}
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("drawer.actorEmail")}</span>
                  <span className="max-w-[220px] truncate text-right" title={log.actorEmail ?? ""}>
                    {log.actorEmail ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted-foreground">{t("drawer.actorKind")}</span>
                  <Badge variant="outline">{actorKindLabel(log.actorKind, t)}</Badge>
                </div>
                <Separator />
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("columns.action")}</span>
                  <span className="text-right font-semibold">{displayText(log.action)}</span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("columns.targetType")}</span>
                  <span className="font-semibold">{log.targetType}</span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("drawer.targetId")}</span>
                  {log.targetId ? <CopyableId id={log.targetId} label="mã đối tượng" prefixLength={10} suffixLength={6} maxLength={20} /> : <span className="font-mono text-right">—</span>}


                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">{t("drawer.correlationId")}</span>
                  {log.correlationId ? <CopyableId id={log.correlationId} label="mã correlation" prefixLength={10} suffixLength={6} maxLength={20} /> : <span className="font-mono text-right">—</span>}


                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-muted-foreground">{t("columns.result")}</span>
                  <Badge className={cn(resultData.className, "text-[10px]")} variant="outline">
                    <ResultIcon className="mr-1 h-3 w-3 shrink-0" />
                    {resultLabel(log.result, t)}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <ShieldAlert className="h-3.5 w-3.5" />
                {t("drawer.metadata")}
              </h4>
              <AuditLogJsonViewer data={log.metadata ?? undefined} title={t("drawer.metadataPayload")} />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
