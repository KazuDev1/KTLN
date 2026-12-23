"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BellRing, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyableId } from "@/components/ui/copyable-id";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/business-format";
import { semanticBadgeClass } from "@/lib/status-badge";
import { appToast } from "@/lib/toast";
import { remindStaffSigning } from "../services/oversight-api";
import { canRemind, remainingMinutes } from "../signing";
import type { ContractSigning } from "../types";

export function ContractSigningPanel({
  signing,
  refresh,
  refreshing = false,
}: {
  signing: ContractSigning;
  refresh: () => Promise<void>;
  refreshing?: boolean;
}) {
  const t = useTranslations("oversight.contracts");
  const { accessToken, hasPermission } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const pending = signing.signingStatus === "PENDING";
  const remaining = remainingMinutes(signing.deadlineAt, now);
  const permission = hasPermission("FINANCIAL_DATA_READ");

  useEffect(() => {
    if (!pending) return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 15_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [pending]);

  async function remind() {
    if (!permission || !accessToken || sendingRef.current || !canRemind(signing, Date.now())) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const { sent } = await remindStaffSigning(accessToken, signing.loanId);
      appToast.success({ title: sent ? t("signing.sent", { count: sent }) : t("signing.noRecipients") });
    } catch {
      appToast.error({ title: t("signing.sendError") });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <section className="space-y-4" aria-label={t("signing.title")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-base">{t("signing.progress", { signed: signing.signedCount, total: signing.totalCount })}</strong>
          <Badge variant="outline" className={semanticBadgeClass(signing.signingStatus, signing.signingStatus === "DECLINED" ? "danger" : undefined)}>
            {t(`signing.state.${signing.signingStatus}`)}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={refreshing || sending} onClick={() => void refresh()}>
            <RefreshCw className={refreshing ? "animate-spin" : ""} />
            {t("signing.refresh")}
          </Button>
          {permission && canRemind(signing, now) && (
            <Button type="button" size="sm" disabled={sending || refreshing} onClick={() => void remind()}>
              <BellRing />
              {sending ? t("signing.sending") : t("signing.remind")}
            </Button>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/25 p-3 text-sm md:grid-cols-4">
        <div>
          <dt className="text-xs text-muted-foreground">{t("signing.code")}</dt>
          <dd className="mt-1 break-all font-medium">{signing.referenceCode || signing.contractId} · v{signing.version}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("signing.issued")}</dt>
          <dd className="mt-1 tabular-nums">{formatDate(signing.generatedAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("signing.deadline")}</dt>
          <dd className="mt-1 tabular-nums">{formatDate(signing.deadlineAt)}</dd>
          {pending && remaining !== null && (
            <dd className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {remaining > 0
                ? t("signing.remaining", { hours: Math.floor(remaining / 60), minutes: remaining % 60 })
                : t("signing.pastDeadline")}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t("signing.hash")}</dt>
          <dd className="mt-1">
            <CopyableId id={signing.documentHash} label={t("signing.hash")} prefixLength={8} suffixLength={5} />
          </dd>
        </div>
      </dl>
      <div className="max-h-96 overflow-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("signing.party")}</TableHead>
              <TableHead className="text-right">{t("signing.amount")}</TableHead>
              <TableHead>{t("columns.status")}</TableHead>
              <TableHead>{t("columns.signature")}</TableHead>
              <TableHead>{t("signing.recordedAt")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {signing.signers.map((person) => (
              <TableRow key={person.id}>
                <TableCell className="min-w-36">
                  <p className="font-medium">{person.displayName}</p>
                  <span className="text-xs text-muted-foreground">{t(`signing.role.${person.role}`)}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">{formatMoney(person.amount)}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={semanticBadgeClass(person.status, person.status === "DECLINED" ? "danger" : person.status === "SIGNING" ? "info" : undefined)}>
                    {t(`signing.state.${person.status}`)}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">{person.signatureMethod ? t(`signature.${person.signatureMethod}`) : "—"}</TableCell>
                <TableCell className="whitespace-nowrap text-xs tabular-nums">{formatDate(person.signedAt || person.declinedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
