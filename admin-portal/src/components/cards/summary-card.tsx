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
        "p-4 transition-[box-shadow,transform,border-color] duration-200",
        onClick && "cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
      <p className={cn("text-[13px] font-semibold uppercase tracking-wider text-muted-foreground", labelClassName)}>
        {label}
      </p>
      <div className="mt-2.5 text-sm">{children}</div>
    </Card>
  );
}
