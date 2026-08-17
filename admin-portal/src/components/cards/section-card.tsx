import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function SectionCard({
  children,
  description,
  title,
  actions,
  className,
  contentClassName,
}: {
  children: ReactNode;
  description?: string;
  title: string;
  actions?: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("overflow-hidden flex flex-col h-full", className)}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 gap-4 shrink-0">
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex items-center shrink-0">{actions}</div> : null}
      </CardHeader>
      <CardContent className={cn("flex-1 flex flex-col justify-between min-h-0", contentClassName)}>{children}</CardContent>
    </Card>
  );
}
