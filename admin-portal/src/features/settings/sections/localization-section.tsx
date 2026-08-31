"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { localizationSchema } from "../schemas/settings-schemas";
import { LocalizationSettings } from "../types/settings-types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

const defaultValues: LocalizationSettings = {
  defaultLanguage: "en",
  timezone: "Asia/Ho_Chi_Minh",
  regionalFormat: "en-US",
};

interface LocalizationSectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function LocalizationSection({ onDirtyChange }: LocalizationSectionProps) {
  const t = useTranslations("settings");
  const [isSaving, setIsSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<LocalizationSettings>({
    resolver: zodResolver(localizationSchema),
    defaultValues,
  });

  const defaultLanguage = watch("defaultLanguage");
  const regionalFormat = watch("regionalFormat");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save } = useSettingsSection<LocalizationSettings>(
    "localization",
    useCallback((value: LocalizationSettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: LocalizationSettings) => {
    setIsSaving(true);
    try {
      await save(data);
      appToast.success({
        title: t("savedSuccess"),
        description: t("localization.title"),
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
      <SectionCard title={t("localization.title")} description={t("localization.description")}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 max-w-md">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("localization.defaultLanguage")}
            </label>
            <Select
              value={defaultLanguage}
              onValueChange={(val) => setValue("defaultLanguage", val as "en" | "vi", { shouldDirty: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("localization.defaultLanguage")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{t("localization.english")}</SelectItem>
                <SelectItem value="vi">{t("localization.vietnamese")}</SelectItem>
                <SelectItem value="ja" disabled>{t("localization.japanese")}</SelectItem>
                <SelectItem value="ko" disabled>{t("localization.korean")}</SelectItem>
                <SelectItem value="zh" disabled>{t("localization.chinese")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider" htmlFor="timezone">
              {t("localization.timezone")}
            </label>
            <Input id="timezone" {...register("timezone")} />
            {errors.timezone ? (
              <p className="text-xs text-destructive mt-1">{errors.timezone.message}</p>
            ) : null}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("localization.regionalFormat")}
            </label>
            <Select
              value={regionalFormat}
              onValueChange={(val) => setValue("regionalFormat", val, { shouldDirty: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("localization.regionalFormat")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en-US">English (United States)</SelectItem>
                <SelectItem value="vi-VN">Vietnamese (Vietnam)</SelectItem>
                <SelectItem value="en-GB">English (United Kingdom)</SelectItem>
              </SelectContent>
            </Select>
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
