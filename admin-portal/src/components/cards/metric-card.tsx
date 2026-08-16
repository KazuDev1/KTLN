import type { ReactNode } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function MetricCard({
  icon,
  label,
  loading,
  trend,
  value,
}: {
  icon?: ReactNode;
  label: string;
  loading?: boolean;
  trend?: { direction: "down" | "up"; label: string };
  value: string;
}) {
  const TrendIcon = trend?.direction === "down" ? TrendingDown : TrendingUp;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-[15px] font-medium text-muted-foreground">
          {label}
        </CardTitle>
        {icon ? <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] bg-primary-soft text-primary">{icon}</span> : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-8 w-32" />
        ) : (
          <div className="text-2xl font-semibold tabular-nums">{value}</div>
        )}
        {trend ? (
          <div
            className={cn(
              "mt-2 flex items-center gap-1 text-[13px]",
              trend.direction === "up" ? "text-success" : "text-warning",
            )}
          >
            <TrendIcon className="h-3.5 w-3.5" />
            {trend.label}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
