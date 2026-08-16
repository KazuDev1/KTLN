"use client";

import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { cn } from "@/lib/utils";

export const Avatar = AvatarPrimitive.Root;

export function AvatarFallback({
  className,
  ...props
}: AvatarPrimitive.AvatarFallbackProps) {
  return (
    <AvatarPrimitive.Fallback
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] bg-primary-soft text-xs font-semibold text-secondary-foreground",
        className,
      )}
      {...props}
    />
  );
}
