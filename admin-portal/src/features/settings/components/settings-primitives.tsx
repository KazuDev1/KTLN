"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function SettingsSection({
  title,
  description,
  badge,
  actions,
  children,
  className,
  contentClassName,
}: {
  title: string;
  description?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardHeader className="gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base font-semibold">{title}</CardTitle>
          {badge}
        </div>
        {description ? (
          <CardDescription className="text-xs leading-5">
            {description}
          </CardDescription>
        ) : null}
        {actions ? (
          <CardAction className="flex flex-wrap items-center gap-2">
            {actions}
          </CardAction>
        ) : null}
      </CardHeader>
      <Separator />
      <CardContent className={cn("pt-5", contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
}

export function SettingsGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("divide-y divide-border/70", className)}>{children}</div>
  );
}

export function SettingsRow({
  title,
  description,
  htmlFor,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5 sm:pr-4">
        {htmlFor ? (
          <label
            htmlFor={htmlFor}
            className="block cursor-pointer text-sm font-medium text-foreground"
          >
            {title}
          </label>
        ) : (
          <div className="text-sm font-medium text-foreground">{title}</div>
        )}
        {description ? (
          <p className="text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">{children}</div>
    </div>
  );
}

export function SettingsField({
  label,
  htmlFor,
  description,
  error,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  description?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {htmlFor ? (
        <label
          htmlFor={htmlFor}
          className="block text-sm font-medium leading-none text-foreground"
        >
          {label}
        </label>
      ) : (
        <div className="text-sm font-medium leading-none text-foreground">
          {label}
        </div>
      )}
      {children}
      {description ? (
        <p className="text-xs leading-5 text-muted-foreground">{description}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function InputGroupSuffix({
  suffix,
  children,
  className,
  invalid,
}: {
  suffix: string;
  children: ReactNode;
  className?: string;
  invalid?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex h-9 w-full items-center overflow-hidden rounded-md border border-input bg-background shadow-2xs transition-[color,box-shadow]",
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        "[&>input]:h-full [&>input]:min-w-0 [&>input]:flex-1 [&>input]:rounded-none [&>input]:border-0 [&>input]:bg-transparent [&>input]:shadow-none [&>input]:focus-visible:ring-0",
        invalid &&
          "border-destructive focus-within:border-destructive focus-within:ring-destructive/20",
        className,
      )}
    >
      {children}
      <span className="flex h-full shrink-0 select-none items-center border-l border-input bg-muted/40 px-2.5 text-xs font-medium text-muted-foreground">
        {suffix}
      </span>
    </div>
  );
}

export function PolicyNotice({
  title,
  children,
  variant = "info",
  className,
}: {
  title?: string;
  children: ReactNode;
  variant?: "default" | "info" | "warning" | "destructive";
  className?: string;
}) {
  const Icon =
    variant === "warning" || variant === "destructive" ? AlertTriangle : Info;
  return (
    <Alert variant={variant} className={className}>
      <Icon className="h-4 w-4" />
      {title ? <AlertTitle className="text-sm">{title}</AlertTitle> : null}
      <AlertDescription className="text-xs leading-5">
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function SettingsLoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="gap-2">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </CardHeader>
      <Separator />
      <CardContent className="space-y-4 pt-5">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
