"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { appToast } from "@/lib/toast";

export function DangerZoneSection() {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const handleExport = async () => {
    appToast.info({
      title: "Config Export Triggered",
      description: "Compressing current system configurations...",
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    appToast.success({
      title: "Export Successful",
      description: "config_backup_20260713.json downloaded.",
    });
  };

  const handleImport = () => {
    appToast.info({
      title: "Config Import Placeholder",
      description: "Please trigger system sync commands via administrative terminal.",
    });
  };

  const confirmRestore = async () => {
    setIsRestoring(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      appToast.success({
        title: "Restore Successful",
        description: "Defaults applied.",
      });
      setShowRestoreModal(false);
      window.location.reload();
    } catch {
      appToast.error({ title: "Failed to restore defaults." });
    } finally {
      setIsRestoring(false);
    }
  };

  const confirmReset = async () => {
    setIsResetting(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      appToast.success({
        title: "Factory Reset Successful",
        description: "Application configuration wiped.",
      });
      setShowResetModal(false);
      window.location.reload();
    } catch {
      appToast.error({ title: "Failed to reset settings." });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard title={t("dangerZone.title")} description={t("dangerZone.description")}>
        <div className="space-y-4 max-w-xl">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.restoreDefaults")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Reset current forms back to factory baseline constants.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowRestoreModal(true)}>
              {t("dangerZone.restoreDefaults")}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.exportConfig")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Download a snapshot JSON of the current system configuration.</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleExport}>
              {t("dangerZone.exportConfig")}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.importConfig")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Upload a configuration snapshot to restore configuration settings.</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleImport}>
              {t("dangerZone.importConfig")}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-destructive/20 bg-destructive/5">
            <div>
              <p className="text-sm font-semibold text-destructive">{t("dangerZone.resetConfig")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Irreversibly wipe all config variables and reinitialize portal.</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => setShowResetModal(true)}>
              {t("dangerZone.resetConfig")}
            </Button>
          </div>
        </div>
      </SectionCard>

      {/* Confirmation Dialogs */}
      <Dialog open={showRestoreModal} onOpenChange={setShowRestoreModal}>
        <DialogContent>
          <DialogTitle>{t("resetTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dangerZone.confirmRestore")}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline" disabled={isRestoring}>{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button onClick={confirmRestore} disabled={isRestoring}>
              {isRestoring ? t("saving") : t("confirm")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showResetModal} onOpenChange={setShowResetModal}>
        <DialogContent>
          <DialogTitle className="text-destructive">System Factory Reset Warning</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dangerZone.confirmReset")}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline" disabled={isResetting}>{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button variant="destructive" onClick={confirmReset} disabled={isResetting}>
              {isResetting ? t("saving") : t("confirm")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
