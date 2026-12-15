"use client";

import { useTranslations } from "next-intl";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SettingsSaveBarProps {
  onSave: () => void;
  onDiscard: () => void;
  isSaving: boolean;
  disabled?: boolean;
  validationMessage?: string | null;
  className?: string;
}

export function SettingsSaveBar({
  onSave,
  onDiscard,
  isSaving,
  disabled,
  validationMessage,
  className,
}: SettingsSaveBarProps) {
  const t = useTranslations("settings");

  return (
    <div
      className={cn(
        "sticky bottom-16 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-card/85 sm:bottom-4 sm:pr-20 animate-in fade-in slide-in-from-bottom-2 duration-200",
        validationMessage && "border-destructive/40",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className={cn(
            "mt-1.5 h-2 w-2 shrink-0 rounded-full",
            validationMessage ? "bg-destructive" : "bg-amber-500 animate-pulse",
          )}
        />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-foreground">
            {t("unsavedChanges")}
          </p>
          <p
            className={cn(
              "text-xs",
              validationMessage ? "font-medium text-destructive" : "text-muted-foreground",
            )}
          >
            {validationMessage || t("unsavedDescription")}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onDiscard}
          disabled={isSaving}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t("discard")}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSave}
          disabled={isSaving || disabled}
        >
          {isSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {isSaving ? t("saving") : t("saveChanges")}
        </Button>
      </div>
    </div>
  );
}
