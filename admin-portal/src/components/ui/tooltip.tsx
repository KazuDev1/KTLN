"use client";

import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className,
  ...props
}: TooltipPrimitive.TooltipContentProps) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        className={cn(
          "z-50 rounded-[var(--radius-sm)] border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-[var(--shadow-sm)]",
          className,
        )}
        sideOffset={6}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
