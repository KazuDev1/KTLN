import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function SummaryCard({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 text-sm">{children}</div>
    </Card>
  );
}
