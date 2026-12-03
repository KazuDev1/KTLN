"use client";

import type { ReactNode } from "react";
import { Inbox } from "lucide-react";
import { useTranslations } from "next-intl";

export function EmptyState({
  action,
  message,
  title,
}: {
  action?: ReactNode;
  message: string;
  title?: string;
}) {
  const t = useTranslations("common");

  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-lg border border-border/60 bg-muted/60 text-primary">
        <Inbox className="size-5" />
      </span>
      <h2 className="mt-3 text-sm font-semibold text-foreground">
        {title ?? t("feedback.emptyTitle")}
      </h2>
      <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">{message}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
