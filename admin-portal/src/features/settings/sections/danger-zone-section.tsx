"use client";
import { displayError } from "@/lib/display-error";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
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
  const resetLock = useRef(false);
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  
  const [showDatabaseResetModal, setShowDatabaseResetModal] = useState(false);
  const [databaseResetConfirmation, setDatabaseResetConfirmation] = useState("");
  const [isResettingDatabase, setIsResettingDatabase] = useState(false);
  const { accessToken, hasPermission } = useAuth();

  const unsupported = () => appToast.info({ title: 'Chưa hỗ trợ', description: 'Chưa có backend thực hiện thao tác này.' });
  const handleExport = unsupported;
  const handleImport = unsupported;
  const confirmDatabaseReset = async () => {
    if (!accessToken || resetLock.current || isResettingDatabase || !hasPermission("SYSTEM_CONFIG_MANAGE") || databaseResetConfirmation !== LOCAL_DATABASE_RESET_CONFIRMATION) {
      return;
    }

    resetLock.current = true;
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
          ? displayError(error.message)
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
      resetLock.current = false;
      setIsResettingDatabase(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard title={t("dangerZone.title")} description="Xuất, nhập và khôi phục cấu hình: chưa hỗ trợ. Đặt lại chỉ dành cho môi trường cục bộ được máy chủ cho phép.">
        <div className="space-y-4 max-w-xl">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.restoreDefaults")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Đưa biểu mẫu hiện tại về các giá trị mặc định ban đầu.</p>
            </div>
            <Button variant="outline" size="sm" disabled onClick={unsupported}>
              {t("dangerZone.restoreDefaults")}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.exportConfig")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Tải xuống tệp JSON chứa cấu hình hệ thống hiện tại.</p>
            </div>
            <Button variant="outline" size="sm" disabled onClick={handleExport}>
              {t("dangerZone.exportConfig")}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border bg-muted/10">
            <div>
              <p className="text-sm font-semibold">{t("dangerZone.importConfig")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">Tải lên tệp cấu hình đã lưu để khôi phục cài đặt hệ thống.</p>
            </div>
            <Button variant="outline" size="sm" disabled onClick={handleImport}>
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
