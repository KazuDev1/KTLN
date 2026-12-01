import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => (
  <input
    data-ui="input"
    className={cn(
      "flex h-10 w-full rounded-[var(--radius-md)] border border-input bg-card px-3 py-1 text-[15px] shadow-xs transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground hover:border-primary/35 focus-visible:border-primary/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    ref={ref}
    type={type}
    {...props}
  />
));

Input.displayName = "Input";
