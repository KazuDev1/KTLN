"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export function LoadingState({ label }: { label?: string }) {
  const t = useTranslations("common");

  return (
    <div aria-busy="true" className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-xs">
      <p className="text-sm font-medium text-muted-foreground">{label ?? t("loading.data")}</p>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
