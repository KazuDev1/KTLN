"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useLocalePreference } from "@/i18n/provider";
import { appearanceSchema } from "../schemas/settings-schemas";
import { AppearanceSettings } from "../types/settings-types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

interface AppearanceSectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function AppearanceSection({ onDirtyChange }: AppearanceSectionProps) {
  const t = useTranslations("settings");
  const { theme, setTheme } = useTheme();
  const { locale, setLocale } = useLocalePreference();
  const [isSaving, setIsSaving] = useState(false);

  const defaultValues: AppearanceSettings = {
    theme: (theme as "light" | "dark" | "system") || "light",
    density: "comfortable",
    language: (locale as "en" | "vi") || "en",
  };

  const {
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { isDirty },
  } = useForm<AppearanceSettings>({
    resolver: zodResolver(appearanceSchema),
    defaultValues,
  });

  const selectedTheme = useWatch({ control, name: "theme" });
  const selectedDensity = useWatch({ control, name: "density" });
  const selectedLanguage = useWatch({ control, name: "language" });

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save, status, error, retry } = useSettingsSection<AppearanceSettings>(
    "appearance",
    useCallback((value: AppearanceSettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: AppearanceSettings) => {
    setIsSaving(true);
    try {
      await save(data);
      
      if (data.theme) setTheme(data.theme);
      if (data.language) setLocale(data.language);

      appToast.success({
        title: t("savedSuccess"),
        description: t("appearance.title"),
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
      {status === "LOADING" ? <p>Đang tải cấu hình…</p> : null}
      {error ? <div role="alert">{error}<button type="button" onClick={retry}>Thử lại</button></div> : null}
      <SectionCard title={t("appearance.title")} description={t("appearance.description")}>
        <form onSubmit={handleSubmit(onSubmit)} aria-busy={status === "LOADING"} className="space-y-4 max-w-md">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("appearance.theme")}
            </label>
            <Select
              value={selectedTheme}
              onValueChange={(val) => setValue("theme", val as "light" | "dark" | "system", { shouldDirty: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("appearance.theme")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="light">{t("appearance.themeLight")}</SelectItem>
                <SelectItem value="dark">{t("appearance.themeDark")}</SelectItem>
                <SelectItem value="system">{t("appearance.themeSystem")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("appearance.density")} — Chưa hỗ trợ
            </label>
            <Select
              disabled
              value={selectedDensity}
              onValueChange={(val) => setValue("density", val as "compact" | "comfortable", { shouldDirty: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("appearance.density")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="compact">{t("appearance.densityCompact")}</SelectItem>
                <SelectItem value="comfortable">{t("appearance.densityComfortable")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t("appearance.language")}
            </label>
            <Select
              value={selectedLanguage}
              onValueChange={(val) => setValue("language", val as "en" | "vi", { shouldDirty: true })}
            >
              <SelectTrigger>
                <SelectValue placeholder={t("appearance.language")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{t("localization.english")}</SelectItem>
                <SelectItem value="vi">{t("localization.vietnamese")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
      </SectionCard>

      {isDirty ? (
        <SettingsSaveBar disabled={status !== "LOADED"}
          onSave={handleSubmit(onSubmit)}
          onDiscard={handleDiscard}
          isSaving={isSaving}
        />
      ) : null}
    </div>
  );
}
