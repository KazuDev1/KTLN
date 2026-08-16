import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function SummaryCard({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <Card className={cn("p-4 transition-[box-shadow,transform,border-color] duration-200", className)}>
      <p className="text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <div className="mt-2.5 text-sm">{children}</div>
    </Card>
  );
}
