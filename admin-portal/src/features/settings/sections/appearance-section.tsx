"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Check, Monitor, Moon, RefreshCw, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLocalePreference } from "@/i18n/provider";
import { appToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  SettingsGroup,
  SettingsLoadingSkeleton,
  SettingsRow,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { useSettingsSection } from "../hooks/use-settings-section";
import { appearanceSchema } from "../schemas/settings-schemas";
import { AppearanceSettings } from "../types/settings-types";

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

  if (status === "LOADING") {
    return (
      <div className="max-w-3xl">
        <SettingsLoadingSkeleton rows={3} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("appearance.title")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={retry}>
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Visual Theme Selector following shadcn Settings Appearance pattern */}
        <SettingsSection
          title={t("appearance.theme")}
          description="Chọn chế độ màu hiển thị cho bảng điều khiển quản trị PERA."
        >
          <div
            role="radiogroup"
            aria-label={t("appearance.theme")}
            className="grid grid-cols-1 gap-4 sm:grid-cols-3"
          >
            {(
              [
                {
                  id: "light" as const,
                  label: t("appearance.themeLight"),
                  icon: Sun,
                  preview: (
                    <div className="space-y-2 rounded-md bg-[#ecedef] p-2">
                      <div className="space-y-1.5 rounded-sm bg-white p-2 shadow-2xs">
                        <div className="h-1.5 w-14 rounded-lg bg-[#ecedef]" />
                        <div className="h-1.5 w-20 rounded-lg bg-[#ecedef]" />
                      </div>
                      <div className="flex items-center gap-1.5 rounded-sm bg-white p-2 shadow-2xs">
                        <div className="h-3 w-3 rounded-full bg-[#ecedef]" />
                        <div className="h-1.5 w-16 rounded-lg bg-[#ecedef]" />
                      </div>
                    </div>
                  ),
                },
                {
                  id: "dark" as const,
                  label: t("appearance.themeDark"),
                  icon: Moon,
                  preview: (
                    <div className="space-y-2 rounded-md bg-slate-950 p-2">
                      <div className="space-y-1.5 rounded-sm bg-slate-800 p-2">
                        <div className="h-1.5 w-14 rounded-lg bg-slate-400/60" />
                        <div className="h-1.5 w-20 rounded-lg bg-slate-400/60" />
                      </div>
                      <div className="flex items-center gap-1.5 rounded-sm bg-slate-800 p-2">
                        <div className="h-3 w-3 rounded-full bg-slate-400/60" />
                        <div className="h-1.5 w-16 rounded-lg bg-slate-400/60" />
                      </div>
                    </div>
                  ),
                },
                {
                  id: "system" as const,
                  label: t("appearance.themeSystem"),
                  icon: Monitor,
                  preview: (
                    <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-2">
                      <div className="space-y-1.5 rounded-sm bg-white p-1.5 shadow-2xs">
                        <div className="h-1.5 w-8 rounded-lg bg-[#ecedef]" />
                        <div className="h-1.5 w-10 rounded-lg bg-[#ecedef]" />
                        <div className="h-1.5 w-7 rounded-lg bg-[#ecedef]" />
                      </div>
                      <div className="space-y-1.5 rounded-sm bg-slate-900 p-1.5">
                        <div className="h-1.5 w-8 rounded-lg bg-slate-600" />
                        <div className="h-1.5 w-10 rounded-lg bg-slate-600" />
                        <div className="h-1.5 w-7 rounded-lg bg-slate-600" />
                      </div>
                    </div>
                  ),
                },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const selected = selectedTheme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isSaving}
                  onClick={() =>
                    setValue("theme", option.id, { shouldDirty: true })
                  }
                  className={cn(
                    "group flex flex-col gap-2.5 rounded-xl border p-2 text-left transition-all",
                    selected
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                      : "border-border bg-card hover:border-muted-foreground/40",
                  )}
                >
                  {option.preview}
                  <div className="flex items-center justify-between px-1 pb-0.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                      {option.label}
                    </span>
                    {selected ? (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </SettingsSection>

        <SettingsSection
          title={t("appearance.title")}
          description={t("appearance.description")}
        >
          <SettingsGroup>
            <SettingsRow
              htmlFor="appearance-language"
              title={t("appearance.language")}
              description="Ngôn ngữ hiển thị mặc định cho giao diện quản trị."
            >
              <Select
                disabled={isSaving}
                value={selectedLanguage}
                onValueChange={(val) =>
                  setValue("language", val as "en" | "vi", {
                    shouldDirty: true,
                  })
                }
              >
                <SelectTrigger id="appearance-language" className="w-full sm:w-[220px]">
                  <SelectValue placeholder={t("appearance.language")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vi">
                    {t("localization.vietnamese")}
                  </SelectItem>
                  <SelectItem value="en">
                    {t("localization.english")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>

            <SettingsRow
              htmlFor="appearance-density"
              title={
                <span className="inline-flex items-center gap-2">
                  <span>{t("appearance.density")}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    Chưa hỗ trợ
                  </Badge>
                </span>
              }
              description="Điều chỉnh độ thoáng của thanh điều hướng bên trái."
            >
              <Select
                disabled
                value={selectedDensity}
                onValueChange={(val) =>
                  setValue("density", val as "compact" | "comfortable", {
                    shouldDirty: true,
                  })
                }
              >
                <SelectTrigger id="appearance-density" className="w-full sm:w-[220px]">
                  <SelectValue placeholder={t("appearance.density")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">
                    {t("appearance.densityCompact")}
                  </SelectItem>
                  <SelectItem value="comfortable">
                    {t("appearance.densityComfortable")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>
          </SettingsGroup>
        </SettingsSection>
      </form>

      {isDirty ? (
        <SettingsSaveBar
          disabled={status !== "LOADED"}
          onSave={handleSubmit(onSubmit)}
          onDiscard={handleDiscard}
          isSaving={isSaving}
        />
      ) : null}
    </div>
  );
}
