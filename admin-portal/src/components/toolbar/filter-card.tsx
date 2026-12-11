"use client";

import type { FormEvent, ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Download, RefreshCw, Search, Upload } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ImportExcelDialog } from "./import-excel-dialog";

export function FilterCard({
  children,
  secondary,
  onSubmit,
  className,
}: {
  /** Row 1: search input + selects, laid out with the standard gaps. */
  children: ReactNode;
  /** Optional row 2 (date pickers, extra selects) rendered under a top border. */
  secondary?: ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
      {secondary ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">{secondary}</div>
      ) : null}
    </>
  );
  return (
    <Card className={cn("shrink-0", className)}>
      <CardContent className="p-3 sm:p-4">
        {onSubmit ? <form onSubmit={onSubmit}>{body}</form> : body}
      </CardContent>
    </Card>
  );
}

export function FilterSearch({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  className?: string;
}) {
  return (
    <div className="relative w-full grow shrink sm:w-auto sm:basis-[260px] xl:max-w-[360px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        aria-label={label}
        className={cn("w-full pl-9", className)}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        value={value}
      />
    </div>
  );
}

export function RefreshToolbarButton({ loading, onClick, className, variant = "outline" }: { variant?: "default" | "outline"; loading: boolean; onClick: () => void; className?: string }) {
  const t = useTranslations("common");
  return (
    <Button className={cn("gap-1.5", className)} disabled={loading} onClick={onClick} size="sm" type="button" variant={variant}>
      <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
      {t("actions.refresh")}
    </Button>
  );
}

export function ExportExcelButton({
  onClick,
  disabled,
  variant = "outline",
  className,
}: {
  onClick: () => void;
  disabled?: boolean;
  variant?: "default" | "outline";
  className?: string;
}) {
  const t = useTranslations("common");
  return (
    <Button className={cn("gap-1.5", className)} disabled={disabled} onClick={onClick} size="sm" type="button" variant={variant}>
      <Download className="h-3.5 w-3.5" />
      {t("actions.exportExcel")}
    </Button>
  );
}

export function ImportExcelButton({
  templateFilename,
  templateSheet,
  templateHeaders,
  sampleRow,
  entityLabel,
  onImport,
}: {
  templateFilename: string;
  templateSheet: string;
  templateHeaders: string[];
  sampleRow?: (string | number)[];
  entityLabel: string;
  onImport?: (rows: string[][]) => Promise<{ created: number; failed: number }>;
}) {
  const t = useTranslations("common");
  return (
    <>
      <ImportExcelDialog
        entityLabel={entityLabel}
        onImport={onImport}
        sampleRow={sampleRow}
        templateFilename={templateFilename}
        templateHeaders={templateHeaders}
        templateSheet={templateSheet}
      >
        <Button className="gap-1.5" size="sm" type="button" variant="outline">
          <Upload className="h-3.5 w-3.5" />
          {t("actions.importExcel")}
        </Button>
      </ImportExcelDialog>
    </>
  );
}
