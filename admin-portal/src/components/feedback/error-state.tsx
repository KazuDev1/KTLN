"use client";

import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function ErrorState({
  actionLabel,
  message,
  onAction,
  title,
}: {
  actionLabel?: string;
  message: string;
  onAction?: () => void;
  title?: string;
}) {
  const t = useTranslations("common");

  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
      <div className="flex gap-3">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="space-y-2">
          <div>
            <h2 className="text-sm font-semibold text-destructive">
              {title ?? t("feedback.errorTitle")}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{message}</p>
          </div>
          {onAction ? (
            <Button onClick={onAction} size="sm" variant="outline">
              {actionLabel ?? t("actions.retry")}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
