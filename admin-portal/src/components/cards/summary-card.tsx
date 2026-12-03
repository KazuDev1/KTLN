import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function SummaryCard({
  children,
  label,
  className,
  labelClassName,
  onClick,
}: {
  children: ReactNode;
  label: string;
  className?: string;
  labelClassName?: string;
  onClick?: () => void;
}) {
  return (
    <Card
      className={cn(
        "p-4 transition-[box-shadow,border-color,background-color] duration-150",
        onClick && "cursor-pointer hover:border-primary/35 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      onClick={onClick}
      onKeyDown={onClick ? (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <p className={cn("text-xs font-medium text-muted-foreground", labelClassName)}>
        {label}
      </p>
      <div className="mt-2 text-sm tabular-nums">{children}</div>
    </Card>
  );
}
