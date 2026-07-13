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
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border p-8 text-center">
      <Inbox className="h-8 w-8 text-muted-foreground" />
      <h2 className="mt-3 text-sm font-semibold">
        {title ?? t("feedback.emptyTitle")}
      </h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
