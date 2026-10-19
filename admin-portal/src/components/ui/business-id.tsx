"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { CopyableId } from "@/components/ui/copyable-id";
import { statusLabel } from "@/lib/display-labels";
import { cn } from "@/lib/utils";

export interface UserIdentifierProps {
  id: string;
  name?: string | null;
  email?: string | null;
  href?: string;
  kind?: "investor" | "borrower" | "user";
  className?: string;
}

export function UserIdentifier({
  id,
  name,
  email,
  href,
  kind = "user",
  className,
}: UserIdentifierProps) {
  if (!id && !name && !email) {
    return <span className="text-muted-foreground">—</span>;
  }

  const kindLabel =
    kind === "investor"
      ? "mã nhà đầu tư"
      : kind === "borrower"
        ? "mã người vay"
        : "mã người dùng";

  // If friendly name exists, prioritize business display
  if (name && name.trim()) {
    const nameContent = (
      <span
        className="font-semibold text-foreground tracking-tight block truncate"
        title={`Họ tên: ${name}\nMã kỹ thuật: ${id}`}
      >
        {name}
      </span>
    );

    return (
      <div className={cn("min-w-0", className)}>
        {href ? (
          <Link
            href={href}
            className="hover:text-primary hover:underline transition-colors block truncate"
          >
            {nameContent}
          </Link>
        ) : (
          nameContent
        )}
        {email && email !== name && email !== id && (
          <span
            className="text-xs text-muted-foreground block truncate"
            title={email}
          >
            {email}
          </span>
        )}
      </div>
    );
  }

  // Fallback to email if name is not available
  if (email && email.trim() && email !== id) {
    const emailContent = (
      <span
        className="font-medium text-foreground block truncate text-xs"
        title={`Email: ${email}\nMã kỹ thuật: ${id}`}
      >
        {email}
      </span>
    );

    return (
      <div className={cn("min-w-0", className)}>
        {href ? (
          <Link
            href={href}
            className="hover:text-primary hover:underline transition-colors block truncate"
          >
            {emailContent}
          </Link>
        ) : (
          emailContent
        )}
      </div>
    );
  }

  // If no friendly name or email, display compact copyable technical ID
  return (
    <CopyableId
      id={id}
      label={kindLabel}
      prefixLength={8}
      suffixLength={5}
      maxLength={14}
      className={className}
    />
  );
}

export interface LoanIdentifierProps {
  loanId?: string | null;
  referenceCode?: string | null;
  status?: string | null;
  href?: string;
  className?: string;
  showStatusBadge?: boolean;
}

export function getLoanStatusTone(status?: string | null): string {
  if (!status) return "border-border bg-muted/50 text-muted-foreground";
  const s = status.toUpperCase();
  if (s === "ACTIVE" || s === "REPAID" || s === "SETTLED" || s === "FUNDED") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold";
  }
  if (
    s === "FUNDING" ||
    s === "SUBMITTED" ||
    s === "PENDING_SIGNATURE" ||
    s === "CREDIT_ASSESSMENT" ||
    s === "DISBURSING"
  ) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium";
  }
  if (s === "OVERDUE" || s === "DEFAULTED" || s === "REJECTED" || s === "CANCELLED") {
    return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  }
  return "border-border bg-muted text-muted-foreground";
}

export function LoanIdentifier({
  loanId,
  referenceCode,
  status,
  href,
  className,
  showStatusBadge = true,
}: LoanIdentifierProps) {
  if (!loanId && !referenceCode) {
    return <span className="text-muted-foreground">—</span>;
  }

  const effectiveId = loanId || referenceCode || "";
  const displayLabel = referenceCode || effectiveId;
  const isTruncated = !referenceCode && effectiveId.length > 18;
  const shortId = isTruncated
    ? `${effectiveId.slice(0, 10)}…${effectiveId.slice(-5)}`
    : displayLabel;

  const resolvedHref = href ?? (loanId ? `/loans/${encodeURIComponent(loanId)}` : undefined);

  const textNode = (
    <span
      className="font-mono text-xs font-medium text-foreground tracking-tight select-all truncate block"
      title={referenceCode ? `Mã nghiệp vụ: ${referenceCode}\nMã kỹ thuật: ${loanId}` : `Mã khoản vay: ${effectiveId}`}
    >
      {shortId}
    </span>
  );

  return (
    <div className={cn("min-w-0 max-w-[180px]", className)}>
      {resolvedHref ? (
        <Link
          href={resolvedHref}
          className="hover:text-primary hover:underline transition-colors block truncate"
        >
          {textNode}
        </Link>
      ) : (
        textNode
      )}

      {showStatusBadge && status && (
        <Badge
          className={cn("mt-1 text-[10px] px-1.5 py-0", getLoanStatusTone(status))}
          variant="outline"
        >
          {statusLabel(status, "loans")}
        </Badge>
      )}
    </div>
  );
}

export interface TransactionIdentifierProps {
  hash?: string | null;
  label?: string;
  prefixLength?: number;
  suffixLength?: number;
  className?: string;
}

export function TransactionIdentifier({
  hash,
  label = "mã giao dịch",
  prefixLength = 8,
  suffixLength = 6,
  className,
}: TransactionIdentifierProps) {
  if (!hash || hash.trim() === "" || hash === "—") {
    return <span className="text-muted-foreground text-xs">—</span>;
  }

  return (
    <CopyableId
      id={hash}
      label={label}
      prefixLength={prefixLength}
      suffixLength={suffixLength}
      maxLength={prefixLength + suffixLength + 2}
      className={className}
    />
  );
}
