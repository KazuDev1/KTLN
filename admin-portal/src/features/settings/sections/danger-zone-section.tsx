"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  Database,
  Download,
  Loader2,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/features/auth/auth-context";
import { displayError } from "@/lib/display-error";
import { appToast } from "@/lib/toast";
import {
  SettingsField,
  SettingsGroup,
  SettingsRow,
  SettingsSection,
} from "../components/settings-primitives";
import {
  LOCAL_DATABASE_RESET_CONFIRMATION,
  resetLocalDatabase,
} from "../services/settings-api";

export function DangerZoneSection() {
  const resetLock = useRef(false);
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");

  const [showDatabaseResetModal, setShowDatabaseResetModal] = useState(false);
  const [databaseResetConfirmation, setDatabaseResetConfirmation] =
    useState("");
  const [isResettingDatabase, setIsResettingDatabase] = useState(false);
  const { accessToken, hasPermission } = useAuth();

  const unsupported = () =>
    appToast.info({
      title: "Chưa hỗ trợ",
      description: "Chưa có backend thực hiện thao tác này.",
    });

  const confirmDatabaseReset = async () => {
    if (
      !accessToken ||
      resetLock.current ||
      isResettingDatabase ||
      !hasPermission("SYSTEM_CONFIG_MANAGE") ||
      databaseResetConfirmation !== LOCAL_DATABASE_RESET_CONFIRMATION
    ) {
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
    <div className="max-w-3xl space-y-6">
      <SettingsSection
        title="Sao lưu & Khôi phục cấu hình"
        description="Xuất, nhập hoặc khôi phục bộ cấu hình mặc định của hệ thống."
      >
        <SettingsGroup>
          <SettingsRow
            title={
              <span className="inline-flex items-center gap-2">
                <span>{t("dangerZone.restoreDefaults")}</span>
                <Badge variant="secondary" className="text-[10px]">
                  Chưa hỗ trợ
                </Badge>
              </span>
            }
            description="Đưa biểu mẫu cấu hình hiện tại về các giá trị mặc định ban đầu."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              onClick={unsupported}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t("dangerZone.restoreDefaults")}
            </Button>
          </SettingsRow>

          <SettingsRow
            title={
              <span className="inline-flex items-center gap-2">
                <span>{t("dangerZone.exportConfig")}</span>
                <Badge variant="secondary" className="text-[10px]">
                  Chưa hỗ trợ
                </Badge>
              </span>
            }
            description="Tải xuống tệp JSON chứa cấu hình hệ thống hiện tại."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              onClick={unsupported}
            >
              <Download className="h-3.5 w-3.5" />
              {t("dangerZone.exportConfig")}
            </Button>
          </SettingsRow>

          <SettingsRow
            title={
              <span className="inline-flex items-center gap-2">
                <span>{t("dangerZone.importConfig")}</span>
                <Badge variant="secondary" className="text-[10px]">
                  Chưa hỗ trợ
                </Badge>
              </span>
            }
            description="Tải lên tệp cấu hình đã lưu để khôi phục cài đặt hệ thống."
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              onClick={unsupported}
            >
              <Upload className="h-3.5 w-3.5" />
              {t("dangerZone.importConfig")}
            </Button>
          </SettingsRow>
        </SettingsGroup>
      </SettingsSection>

      <Card className="overflow-hidden border-destructive/40">
        <CardHeader className="gap-1.5">
          <div className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" />
            <CardTitle className="text-base font-semibold text-destructive">
              {t("dangerZone.title")}
            </CardTitle>
          </div>
          <CardDescription className="text-xs leading-5">
            Đặt lại cơ sở dữ liệu chỉ khả dụng trên môi trường cục bộ được máy
            chủ cho phép.
          </CardDescription>
        </CardHeader>
        <Separator className="bg-destructive/20" />
        <CardContent className="space-y-4 pt-5">
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Thao tác không thể hoàn tác</AlertTitle>
            <AlertDescription className="text-xs leading-5">
              Hành động này sẽ xóa toàn bộ dữ liệu nghiệp vụ phát sinh (hồ sơ
              vay, khoản vay, đầu tư, giao dịch, eKYC) trong môi trường cục bộ,
              đồng thời giữ nguyên tài khoản nhân viên, vai trò, quyền và cài đặt
              hệ thống.
            </AlertDescription>
          </Alert>

          <SettingsRow
            title={
              <span className="inline-flex items-center gap-2 text-destructive">
                <Database className="h-4 w-4 shrink-0" />
                {t("dangerZone.resetDatabase")}
              </span>
            }
            description={t("dangerZone.resetDatabaseDescription")}
          >
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setShowDatabaseResetModal(true)}
            >
              {t("dangerZone.resetDatabase")}
            </Button>
          </SettingsRow>
        </CardContent>
      </Card>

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
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" />
            {t("dangerZone.resetDatabaseTitle")}
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("dangerZone.resetDatabaseConfirmation", {
              confirmation: LOCAL_DATABASE_RESET_CONFIRMATION,
            })}
          </DialogDescription>
          <div className="mt-4">
            <SettingsField
              htmlFor="reset-database-confirmation-input"
              label="Chuỗi xác nhận"
              description={`Nhập chính xác "${LOCAL_DATABASE_RESET_CONFIRMATION}" để mở khóa nút xác nhận.`}
            >
              <Input
                id="reset-database-confirmation-input"
                autoFocus
                className="font-mono"
                value={databaseResetConfirmation}
                onChange={(event) =>
                  setDatabaseResetConfirmation(event.target.value)
                }
                placeholder={LOCAL_DATABASE_RESET_CONFIRMATION}
                disabled={isResettingDatabase}
                aria-label={t("dangerZone.resetDatabaseConfirmationInput")}
              />
            </SettingsField>
          </div>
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
