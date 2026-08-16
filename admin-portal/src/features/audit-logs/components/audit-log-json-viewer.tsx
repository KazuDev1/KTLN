"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

interface AuditLogJsonViewerProps {
  title: string;
  data?: Record<string, unknown>;
}

export function AuditLogJsonViewer({ title, data }: AuditLogJsonViewerProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!data || Object.keys(data).length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/10 p-3 text-xs text-muted-foreground italic">
        {title}: N/A
      </div>
    );
  }

  const jsonString = JSON.stringify(data, null, 2);

  return (
    <div className="rounded-lg border border-border bg-muted/20 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted/30 w-full text-left transition-colors border-b border-border last:border-0"
      >
        {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <span>{title}</span>
      </button>
      {isOpen ? (
        <div className="max-h-[300px] overflow-x-auto bg-[var(--auth-background)] p-3 font-mono text-[11px] leading-relaxed text-slate-200 scrollbar-thin select-text">
          <pre>{jsonString}</pre>
        </div>
      ) : null}
    </div>
  );
}
