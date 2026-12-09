"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ViDecimalInput, VndInput } from "@/components/ui/localized-number-input";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { getLoanRiskSettings, saveLoanRiskSettings } from "../services/loan-review-api";

export function LoanAutoApprovalSettings({ onSaved }: { onSaved: () => void }) {
  const { accessToken, user } = useAuth();
  const t = useTranslations("loan-review");
  const mutationLock = useRef(false);
  const canManageLoanRisk = Boolean(
    user?.roles.includes("ADMIN") && user.permissions.includes("SYSTEM_CONFIG_MANAGE")
  );

  const [policyLoaded, setPolicyLoaded] = useState(false);
  const [policyAttempt, setPolicyAttempt] = useState(0);
  const [policyError, setPolicyError] = useState("");
  const [autoApprovalThreshold, setAutoApprovalThreshold] = useState<number | null>(null);
  const [thresholdDraft, setThresholdDraft] = useState("");
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState(false);
  const [assistedReviewThreshold, setAssistedReviewThreshold] = useState<number | null>(null);
  const [maxAutoApprovalAmount, setMaxAutoApprovalAmount] = useState<number | null>(null);
  const [enabledDraft, setEnabledDraft] = useState(true);
  const [assistedThresholdDraft, setAssistedThresholdDraft] = useState("");
  const [maxAmountDraft, setMaxAmountDraft] = useState("");
  const [thresholdOpen, setThresholdOpen] = useState(false);
  const [thresholdSaving, setThresholdSaving] = useState(false);

  useEffect(() => {
    if (!accessToken || !canManageLoanRisk) return;
    let cancelled = false;
    void getLoanRiskSettings(accessToken)
      .then((response) => {
        const percentage =
          Math.round(Number(response.value.autoApprovalThreshold) * 1000) / 10;
        if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) throw new Error("Dữ liệu chính sách không hợp lệ");
        if (!cancelled && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100) {
          setAutoApprovalThreshold(percentage);
          setThresholdDraft(String(percentage));
        }
        if (!cancelled) {
          const enabled = response.value.autoApprovalEnabled !== false;
          const assisted = response.value.assistedReviewThreshold;
          const maxAmount = response.value.maxAutoApprovalAmount;
          setPolicyLoaded(true); setPolicyError("");
          setAutoApprovalEnabled(enabled);
          setEnabledDraft(enabled);
          setAssistedReviewThreshold(assisted == null ? null : Number(assisted) * 100);
          setAssistedThresholdDraft(assisted == null ? "" : String(Math.round(Number(assisted) * 1000) / 10));
          setMaxAutoApprovalAmount(maxAmount == null ? null : Number(maxAmount));
          setMaxAmountDraft(maxAmount == null ? "" : String(maxAmount));
        }
      })
      .catch(() => {
        if (!cancelled) { setPolicyLoaded(false); setPolicyError("Không tải được policy xét duyệt. Hãy thử lại trước khi lưu."); }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, canManageLoanRisk, policyAttempt]);

  const openThresholdDialog = () => {
    if (!policyLoaded) return;
    setThresholdDraft(autoApprovalThreshold == null ? "" : String(autoApprovalThreshold));
    setEnabledDraft(autoApprovalEnabled);
    setAssistedThresholdDraft(
      assistedReviewThreshold == null ? "" : String(assistedReviewThreshold),
    );
    setMaxAmountDraft(maxAutoApprovalAmount == null ? "" : String(maxAutoApprovalAmount));
    setThresholdOpen(true);
  };

  const saveThreshold = async () => {
    if (!accessToken || !canManageLoanRisk || !policyLoaded || mutationLock.current) return;
    const percentage = Number(thresholdDraft);
    const assistedPercentage = assistedThresholdDraft.trim() === ""
      ? null
      : Number(assistedThresholdDraft);
    const maxAmount = maxAmountDraft.trim() === "" ? null : Number(maxAmountDraft);
    if (
      thresholdDraft.trim() === "" ||
      !Number.isFinite(percentage) ||
      percentage < 0 ||
      percentage > 100 ||
      (assistedPercentage !== null &&
        (!Number.isFinite(assistedPercentage) ||
          assistedPercentage < percentage ||
          assistedPercentage > 100)) ||
      (maxAmount !== null && (!Number.isFinite(maxAmount) || maxAmount <= 0))
    ) {
      appToast.error({
        title: t("autoApproval.invalidTitle"),
        description: t("autoApproval.invalidDescription"),
      });
      return;
    }

    mutationLock.current = true;
    setThresholdSaving(true);
    try {
      const response = await saveLoanRiskSettings(accessToken!, {
        autoApprovalEnabled: enabledDraft,
        autoApprovalThreshold: percentage / 100,
        assistedReviewThreshold:
          assistedPercentage === null ? null : assistedPercentage / 100,
        maxAutoApprovalAmount: maxAmount,
      });
      setAutoApprovalThreshold(percentage);
      setAutoApprovalEnabled(enabledDraft);
      setAssistedReviewThreshold(assistedPercentage);
      setMaxAutoApprovalAmount(maxAmount);
      setThresholdOpen(false);
      onSaved();
      appToast.success({
        title: t("autoApproval.savedTitle"),
        description: t("autoApproval.savedDescription", {
          percentage,
          count: response.autoApprovedCount ?? 0,
        }),
      });
    } catch {
      appToast.error({
        title: t("autoApproval.saveErrorTitle"),
        description: t("autoApproval.saveErrorDescription"),
      });
    } finally {
      mutationLock.current = false;
      setThresholdSaving(false);
    }
  };

  if (!canManageLoanRisk) return null;

  return (
    <>
      {policyError && <p role="alert">{policyError} <Button type="button" variant="outline" onClick={() => setPolicyAttempt((attempt) => attempt + 1)}>Thử lại</Button></p>}
      <Button
        size="sm"
        variant="outline"
        type="button"
        disabled={!policyLoaded || thresholdSaving}
        onClick={openThresholdDialog}
        className="gap-1.5"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
        {autoApprovalThreshold == null
          ? t("actions.autoApprovalSettings")
          : t("actions.autoApprovalThreshold", { percentage: autoApprovalThreshold })}
      </Button>
      <Dialog open={thresholdOpen} onOpenChange={setThresholdOpen}>
        <DialogContent className="grid max-w-md gap-4 p-5">
            <DialogTitle>{t("autoApproval.title")}</DialogTitle>
            <DialogDescription className="sr-only">{t("autoApproval.description")}</DialogDescription>
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-4 rounded-lg border border-border/70 p-3 text-sm font-medium" htmlFor="auto-approval-enabled">
                <span>{t("autoApproval.enabledLabel")}</span>
                <input
                  id="auto-approval-enabled"
                  type="checkbox"
                  checked={enabledDraft}
                  onChange={(event) => setEnabledDraft(event.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
              </label>
              <label className="text-sm font-medium" htmlFor="auto-approval-threshold">
                {t("autoApproval.fieldLabel")}
              </label>
              <div className="relative">
                <ViDecimalInput
                  id="auto-approval-threshold"
                  value={thresholdDraft.trim() === "" ? null : Number(thresholdDraft)}
                  onValueChange={(next) => setThresholdDraft(next == null ? "" : String(next))}
                  className="pr-10"
                  autoFocus
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                  %
                </span>
              </div>
              <label className="block space-y-2 text-sm font-medium" htmlFor="assisted-review-threshold">
                {t("autoApproval.assistedFieldLabel")}
                <div className="relative">
                  <ViDecimalInput
                    id="assisted-review-threshold"
                    value={assistedThresholdDraft.trim() === "" ? null : Number(assistedThresholdDraft)}
                    onValueChange={(next) => setAssistedThresholdDraft(next == null ? "" : String(next))}
                    placeholder={t("autoApproval.optional")}
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">%</span>
                </div>
              </label>
              <label className="block space-y-2 text-sm font-medium" htmlFor="max-auto-approval-amount">
                {t("autoApproval.maxAmountFieldLabel")}
                <VndInput
                  id="max-auto-approval-amount"
                  value={maxAmountDraft.trim() === "" ? null : Number(maxAmountDraft)}
                  onValueChange={(next) => setMaxAmountDraft(next == null ? "" : String(next))}
                  placeholder={t("autoApproval.optional")}
                />
              </label>
              <p className="text-xs text-muted-foreground">{t("autoApproval.helper")}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setThresholdOpen(false)} disabled={thresholdSaving}>
                {t("autoApproval.cancel")}
              </Button>
              <Button onClick={() => void saveThreshold()} disabled={thresholdSaving}>
                {thresholdSaving ? t("autoApproval.saving") : t("autoApproval.save")}
              </Button>
            </div>
          </DialogContent>
      </Dialog>
    </>
  );
}
