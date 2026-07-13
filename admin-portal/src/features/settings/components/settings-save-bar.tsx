"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

interface SettingsSaveBarProps {
  onSave: () => void;
  onDiscard: () => void;
  isSaving: boolean;
  disabled?: boolean;
}

export function SettingsSaveBar({ onSave, onDiscard, isSaving, disabled }: SettingsSaveBarProps) {
  const t = useTranslations("settings");
  
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center justify-between gap-6 border border-border bg-card px-4 py-3 rounded-xl shadow-xl w-[92%] max-w-4xl animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold">{t("unsavedChanges")}</p>
        <p className="text-xs text-muted-foreground">{t("unsavedDescription")}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={onDiscard} disabled={isSaving}>
          {t("discard")}
        </Button>
        <Button size="sm" onClick={onSave} disabled={isSaving || disabled}>
          {isSaving ? t("saving") : t("saveChanges")}
        </Button>
      </div>
    </div>
  );
}
