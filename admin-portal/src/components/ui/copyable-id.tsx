"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CopyableIdProps extends React.HTMLAttributes<HTMLSpanElement> {
  id: string;
  label?: string;
  maxLength?: number;
  prefixLength?: number;
  suffixLength?: number;
  mono?: boolean;
  showCopy?: boolean;
  copyText?: string;
}

export function CopyableId({
  id,
  label = "mã",
  maxLength = 16,
  prefixLength = 10,
  suffixLength = 5,
  mono = true,
  showCopy = true,
  copyText,
  className,
  ...props
}: CopyableIdProps) {
  const [copied, setCopied] = React.useState(false);

  if (!id) return <span className="text-muted-foreground">—</span>;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    navigator.clipboard.writeText(copyText ?? id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const isTruncated = id.length > maxLength;
  const shortId = isTruncated
    ? `${id.slice(0, prefixLength)}…${id.slice(-suffixLength)}`
    : id;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        mono && "font-mono",
        className
      )}
      title={id}
      {...props}
    >
      <span className="font-semibold text-foreground tracking-tight select-all">
        {shortId}
      </span>
      {showCopy && (
        <button
          type="button"
          onClick={handleCopy}
          title={`Sao chép ${label} (${id})`}
          aria-label={`Sao chép ${label}`}
          className="inline-flex h-5 w-5 items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500 animate-in fade-in" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
      )}
    </span>
  );
}
