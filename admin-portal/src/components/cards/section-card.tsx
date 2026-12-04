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
    <Card className={cn("flex h-full flex-col overflow-hidden", className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3 shrink-0">
        <div className="space-y-1">
          <CardTitle className="text-base font-semibold">{title}</CardTitle>
          {description ? (
            <p className="text-xs leading-5 text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center">{actions}</div> : null}
      </CardHeader>
      <CardContent className={cn("flex min-h-0 flex-1 flex-col justify-between pt-0", contentClassName)}>{children}</CardContent>
    </Card>
  );
}
