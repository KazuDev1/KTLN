"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { authSchema } from "../schemas/settings-schemas";
import { AuthSettings } from "../types/settings-types";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

const defaultValues: AuthSettings = {
  jwtExpiration: 15,
  refreshTokenExpiration: 7,
  singleSession: true,
  enableMfa: true,
  enableBiometric: false,
  trustedDevices: true,
};

interface AuthenticationSectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function AuthenticationSection({ onDirtyChange }: AuthenticationSectionProps) {
  const t = useTranslations("settings");
  const [isSaving, setIsSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<AuthSettings>({
    resolver: zodResolver(authSchema),
    defaultValues,
  });

  const singleSession = watch("singleSession");
  const enableMfa = watch("enableMfa");
  const enableBiometric = watch("enableBiometric");
  const trustedDevices = watch("trustedDevices");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save } = useSettingsSection<AuthSettings>(
    "authentication",
    useCallback((value: AuthSettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: AuthSettings) => {
    setIsSaving(true);
    try {
      await save(data);
      appToast.success({
        title: t("savedSuccess"),
        description: t("authentication.title"),
      });
      reset(data);
      onDirtyChange(false);
    } catch {
      appToast.error({
        title: t("saveError"),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    reset();
    onDirtyChange(false);
    appToast.info({
      title: t("discardedSuccess"),
    });
  };

  return (
    <div className="space-y-6">
      <SectionCard title={t("authentication.title")} description={t("authentication.description")}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="jwtExpiration">
                {t("authentication.jwtExpiration")}
              </label>
              <Input
                id="jwtExpiration"
                type="number"
                {...register("jwtExpiration", { valueAsNumber: true })}
              />
              {errors.jwtExpiration ? (
                <p className="text-xs text-destructive mt-1">{errors.jwtExpiration.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="refreshTokenExpiration">
                {t("authentication.refreshTokenExpiration")}
              </label>
              <Input
                id="refreshTokenExpiration"
                type="number"
                {...register("refreshTokenExpiration", { valueAsNumber: true })}
              />
              {errors.refreshTokenExpiration ? (
                <p className="text-xs text-destructive mt-1">{errors.refreshTokenExpiration.message}</p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {t("authentication.mfaPolicy")}
            </h3>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("authentication.enableMfa")}</p>
              </div>
              <Switch
                checked={enableMfa}
                onCheckedChange={(checked) => setValue("enableMfa", checked, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("authentication.enableBiometric")}</p>
              </div>
              <Switch
                checked={enableBiometric}
                onCheckedChange={(checked) => setValue("enableBiometric", checked, { shouldDirty: true })}
              />
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {t("authentication.trustedDevices")}
            </h3>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("authentication.singleSession")}</p>
              </div>
              <Switch
                checked={singleSession}
                onCheckedChange={(checked) => setValue("singleSession", checked, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("authentication.trustedDevices")}</p>
              </div>
              <Switch
                checked={trustedDevices}
                onCheckedChange={(checked) => setValue("trustedDevices", checked, { shouldDirty: true })}
              />
            </div>
          </div>
        </form>
      </SectionCard>

      {isDirty ? (
        <SettingsSaveBar
          onSave={handleSubmit(onSubmit)}
          onDiscard={handleDiscard}
          isSaving={isSaving}
        />
      ) : null}
    </div>
  );
}
