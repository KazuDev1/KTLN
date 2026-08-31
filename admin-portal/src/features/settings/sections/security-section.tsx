"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { securitySchema } from "../schemas/settings-schemas";
import { SecuritySettings } from "../types/settings-types";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

const defaultValues: SecuritySettings = {
  minLength: 8,
  requireUppercase: true,
  requireNumber: true,
  requireSpecial: true,
  passwordExpiration: 90,
  sessionTimeout: 30,
  idleTimeout: 15,
  rememberLogin: true,
  maxAttempts: 5,
};

interface SecuritySectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function SecuritySection({ onDirtyChange }: SecuritySectionProps) {
  const t = useTranslations("settings");
  const [isSaving, setIsSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<SecuritySettings>({
    resolver: zodResolver(securitySchema),
    defaultValues,
  });

  // Watch switch values to register toggling correctly
  const requireUppercase = watch("requireUppercase");
  const requireNumber = watch("requireNumber");
  const requireSpecial = watch("requireSpecial");
  const rememberLogin = watch("rememberLogin");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save } = useSettingsSection<SecuritySettings>(
    "security",
    useCallback((value: SecuritySettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: SecuritySettings) => {
    setIsSaving(true);
    try {
      await save(data);
      appToast.success({
        title: t("savedSuccess"),
        description: t("security.title"),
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
      <SectionCard title={t("security.passwordPolicy")} description={t("security.description")}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="minLength">
                {t("security.minLength")}
              </label>
              <Input
                id="minLength"
                type="number"
                {...register("minLength", { valueAsNumber: true })}
              />
              {errors.minLength ? (
                <p className="text-xs text-destructive mt-1">{errors.minLength.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="passwordExpiration">
                {t("security.passwordExpiration")}
              </label>
              <Input
                id="passwordExpiration"
                type="number"
                {...register("passwordExpiration", { valueAsNumber: true })}
              />
              {errors.passwordExpiration ? (
                <p className="text-xs text-destructive mt-1">{errors.passwordExpiration.message}</p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("security.requireUppercase")}</p>
              </div>
              <Switch
                checked={requireUppercase}
                onCheckedChange={(checked) => setValue("requireUppercase", checked, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("security.requireNumber")}</p>
              </div>
              <Switch
                checked={requireNumber}
                onCheckedChange={(checked) => setValue("requireNumber", checked, { shouldDirty: true })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{t("security.requireSpecial")}</p>
              </div>
              <Switch
                checked={requireSpecial}
                onCheckedChange={(checked) => setValue("requireSpecial", checked, { shouldDirty: true })}
              />
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {t("security.sessionPolicy")}
            </h3>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="sessionTimeout">
                  {t("security.sessionTimeout")}
                </label>
                <Input
                  id="sessionTimeout"
                  type="number"
                  {...register("sessionTimeout", { valueAsNumber: true })}
                />
                {errors.sessionTimeout ? (
                  <p className="text-xs text-destructive mt-1">{errors.sessionTimeout.message}</p>
                ) : null}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="idleTimeout">
                  {t("security.idleTimeout")}
                </label>
                <Input
                  id="idleTimeout"
                  type="number"
                  {...register("idleTimeout", { valueAsNumber: true })}
                />
                {errors.idleTimeout ? (
                  <p className="text-xs text-destructive mt-1">{errors.idleTimeout.message}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <div>
                <p className="text-sm font-semibold">{t("security.rememberLogin")}</p>
              </div>
              <Switch
                checked={rememberLogin}
                onCheckedChange={(checked) => setValue("rememberLogin", checked, { shouldDirty: true })}
              />
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {t("security.accountLockout")}
            </h3>
            <div className="space-y-1 max-w-md">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="maxAttempts">
                {t("security.maxAttempts")}
              </label>
              <Input
                id="maxAttempts"
                type="number"
                {...register("maxAttempts", { valueAsNumber: true })}
              />
              {errors.maxAttempts ? (
                <p className="text-xs text-destructive mt-1">{errors.maxAttempts.message}</p>
              ) : null}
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
