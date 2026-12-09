"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ListChecks } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/auth-context";
import { formatMoney } from "@/lib/business-format";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { formatProbability } from "../loan-formatters";
import { approveLoanBatch, previewLoanApprovalBatch, type LoanApprovalBatchPreview } from "../services/loan-review-api";

export function LoanBatchApproval({ onApproved }: { onApproved: () => void }) {
  const { accessToken, user } = useAuth();
  const t = useTranslations("loan-review.batchApproval");
  const [preview, setPreview] = useState<LoanApprovalBatchPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const requestInFlight = useRef(false);

  if (!accessToken || !user?.roles.includes("ADMIN") || !user.permissions.includes("SYSTEM_CONFIG_MANAGE")) return null;
  const token = accessToken;

  async function showPreview() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    try {
      setPreview(await previewLoanApprovalBatch(token));
    } catch (error) {
      toast.error(financialActionErrorMessage(error, t("previewError")));
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  async function confirmApproval() {
    if (!preview?.loans.length || requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    try {
      const result = await approveLoanBatch(token, {
        loanIds: preview.loans.map((loan) => loan.id),
        policyVersion: preview.policy.policyVersion,
      });
      const summary = t("result", {
        approved: result.approvedIds.length,
        skipped: result.skippedIds.length,
        failed: result.failedIds.length,
      });
      if (result.failedIds.length || result.skippedIds.length) toast.warning(summary);
      else toast.success(summary);
      setPreview(null);
      onApproved();
    } catch (error) {
      toast.error(financialActionErrorMessage(error, t("approveError")));
      setPreview(null);
      onApproved();
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void showPreview()}>
        <ListChecks className="h-4 w-4" aria-hidden="true" />
        {t("title")}
      </Button>
      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open && !busy) setPreview(null); }}>
        {preview && (
          <DialogContent className="max-w-lg">
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
            {preview.policy.autoApprovalEnabled ? (
              <div className="space-y-3">
                <p className="text-sm">{t("threshold", { percentage: preview.policy.autoApprovalThreshold * 100 })}</p>
                {preview.policy.maxAutoApprovalAmount != null && (
                  <p className="text-sm">{t("maxAmount", { amount: formatMoney(preview.policy.maxAutoApprovalAmount) })}</p>
                )}
                {preview.loans.length ? (
                  <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm">
                    {preview.loans.map((loan) => (
                      <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2" key={loan.id}>
                        <span className="break-all font-medium">{loan.referenceCode ?? loan.id}</span>
                        <span className="ml-auto text-muted-foreground">{formatMoney(loan.amount)} · {formatProbability(loan.probabilityOfDefault)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("empty")}</p>
                )}
                {preview.hasMore && <p className="text-sm text-muted-foreground">{t("more")}</p>}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t("disabled")}</p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setPreview(null)}>{t("close")}</Button>
              <Button type="button" disabled={busy || !preview.loans.length} onClick={() => void confirmApproval()}>
                {busy ? t("approving") : t("confirm", { count: preview.loans.length })}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
