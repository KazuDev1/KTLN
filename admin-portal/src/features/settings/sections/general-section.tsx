"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { generalSchema } from "../schemas/settings-schemas";
import { GeneralSettings } from "../types/settings-types";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

import { useEffect } from "react";

const defaultValues: GeneralSettings = {
  systemName: "Fintech Enterprise Admin",
  companyName: "Fintech Global Inc.",
  supportEmail: "support@fintechglobal.com",
  supportPhone: "+84 1900 1234",
  companyAddress: "123 Financial District, District 1, Ho Chi Minh City, Vietnam",
  website: "https://fintechglobal.com",
  timezone: "Asia/Ho_Chi_Minh",
  dateFormat: "YYYY-MM-DD",
  timeFormat: "HH:mm:ss",
  currency: "VND",
};

interface GeneralSectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function GeneralSection({ onDirtyChange }: GeneralSectionProps) {
  const t = useTranslations("settings");
  const [isSaving, setIsSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<GeneralSettings>({
    resolver: zodResolver(generalSchema),
    defaultValues,
  });

  // Notify parent component about dirty status changes
  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save } = useSettingsSection<GeneralSettings>(
    "general",
    useCallback((value: GeneralSettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: GeneralSettings) => {
    setIsSaving(true);
    try {
      // Simulate API call
      await save(data);
      appToast.success({
        title: t("savedSuccess"),
        description: t("general.title"),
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
      <SectionCard title={t("general.title")} description={t("general.description")}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="systemName">
                {t("general.systemName")}
              </label>
              <Input id="systemName" {...register("systemName")} />
              {errors.systemName ? (
                <p className="text-xs text-destructive mt-1">{errors.systemName.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="companyName">
                {t("general.companyName")}
              </label>
              <Input id="companyName" {...register("companyName")} />
              {errors.companyName ? (
                <p className="text-xs text-destructive mt-1">{errors.companyName.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="supportEmail">
                {t("general.supportEmail")}
              </label>
              <Input id="supportEmail" type="email" {...register("supportEmail")} />
              {errors.supportEmail ? (
                <p className="text-xs text-destructive mt-1">{errors.supportEmail.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="supportPhone">
                {t("general.supportPhone")}
              </label>
              <Input id="supportPhone" {...register("supportPhone")} />
              {errors.supportPhone ? (
                <p className="text-xs text-destructive mt-1">{errors.supportPhone.message}</p>
              ) : null}
            </div>

            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="companyAddress">
                {t("general.companyAddress")}
              </label>
              <Input id="companyAddress" {...register("companyAddress")} />
              {errors.companyAddress ? (
                <p className="text-xs text-destructive mt-1">{errors.companyAddress.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="website">
                {t("general.website")}
              </label>
              <Input id="website" {...register("website")} />
              {errors.website ? (
                <p className="text-xs text-destructive mt-1">{errors.website.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="timezone">
                {t("general.timezone")}
              </label>
              <Input id="timezone" {...register("timezone")} />
              {errors.timezone ? (
                <p className="text-xs text-destructive mt-1">{errors.timezone.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="dateFormat">
                {t("general.dateFormat")}
              </label>
              <Input id="dateFormat" {...register("dateFormat")} />
              {errors.dateFormat ? (
                <p className="text-xs text-destructive mt-1">{errors.dateFormat.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="timeFormat">
                {t("general.timeFormat")}
              </label>
              <Input id="timeFormat" {...register("timeFormat")} />
              {errors.timeFormat ? (
                <p className="text-xs text-destructive mt-1">{errors.timeFormat.message}</p>
              ) : null}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="currency">
                {t("general.currency")}
              </label>
              <Input id="currency" {...register("currency")} />
              {errors.currency ? (
                <p className="text-xs text-destructive mt-1">{errors.currency.message}</p>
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
