"use client";

import { useTranslations } from "next-intl";
import type { BusinessStatus } from "@/config/status";
import { statusConfig } from "@/config/status";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export function StatusBadge({
  className,
  status,
}: {
  className?: string;
  status: BusinessStatus;
}) {
  const tStatus = useTranslations("status");
  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <Badge className={cn(config.className, className)} variant="outline">
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {tStatus(status)}
    </Badge>
  );
}
