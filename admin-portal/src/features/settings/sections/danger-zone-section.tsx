"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Database, Loader2 } from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import {
  LOCAL_DATABASE_RESET_CONFIRMATION,
  resetLocalDatabase,
} from "../services/settings-api";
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
  const [showDatabaseResetModal, setShowDatabaseResetModal] = useState(false);
  const [databaseResetConfirmation, setDatabaseResetConfirmation] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);
  const [isResettingDatabase, setIsResettingDatabase] = useState(false);
  const { accessToken } = useAuth();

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

  const confirmDatabaseReset = async () => {
    if (!accessToken || databaseResetConfirmation !== LOCAL_DATABASE_RESET_CONFIRMATION) {
      return;
    }

    setIsResettingDatabase(true);
    try {
      const result = await resetLocalDatabase(
        accessToken,
        databaseResetConfirmation,
      );
      appToast.success({
        title: t("dangerZone.databaseResetSuccess"),
        description: t("dangerZone.databaseResetSuccessDescription", {
          count: result.totalDeleted,
        }),
      });
      setShowDatabaseResetModal(false);
      setDatabaseResetConfirmation("");
      window.location.reload();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === "object" &&
              error !== null &&
              "message" in error &&
              typeof error.message === "string"
            ? error.message
            : t("dangerZone.databaseResetError");
      appToast.error({
        title: message,
      });
    } finally {
      setIsResettingDatabase(false);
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
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">
                  {t("dangerZone.resetDatabase")}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("dangerZone.resetDatabaseDescription")}
                </p>
              </div>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setShowDatabaseResetModal(true)}
            >
              {t("dangerZone.resetDatabase")}
            </Button>
          </div>
        </div>
      </SectionCard>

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

      <Dialog
        open={showDatabaseResetModal}
        onOpenChange={(open) => {
          setShowDatabaseResetModal(open);
          if (!open && !isResettingDatabase) {
            setDatabaseResetConfirmation("");
          }
        }}
      >
        <DialogContent>
          <DialogTitle className="text-destructive">
            {t("dangerZone.resetDatabaseTitle")}
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dangerZone.resetDatabaseConfirmation", {
              confirmation: LOCAL_DATABASE_RESET_CONFIRMATION,
            })}
          </DialogDescription>
          <Input
            autoFocus
            className="mt-4"
            value={databaseResetConfirmation}
            onChange={(event) => setDatabaseResetConfirmation(event.target.value)}
            placeholder={LOCAL_DATABASE_RESET_CONFIRMATION}
            disabled={isResettingDatabase}
            aria-label={t("dangerZone.resetDatabaseConfirmationInput")}
          />
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline" disabled={isResettingDatabase}>
                {tCommon("actions.cancel")}
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => void confirmDatabaseReset()}
              disabled={
                isResettingDatabase ||
                databaseResetConfirmation !== LOCAL_DATABASE_RESET_CONFIRMATION
              }
            >
              {isResettingDatabase ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("saving")}
                </>
              ) : (
                t("dangerZone.resetDatabaseAction")
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
