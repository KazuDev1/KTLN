"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { FileSpreadsheet, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { appToast } from "@/lib/toast";
import { downloadExcelTemplate, parseExcelFile } from "@/lib/export-excel";

const PREVIEW_ROWS = 10;

export function ImportExcelDialog({
  children,
  templateFilename,
  templateSheet,
  templateHeaders,
  sampleRow,
  entityLabel,
  onImport,
}: {
  children: ReactNode;
  templateFilename: string;
  templateSheet: string;
  templateHeaders: string[];
  sampleRow?: (string | number)[];
  entityLabel: string;
  /** When omitted the dialog runs in preview-only mode (no bulk API yet). */
  onImport?: (rows: string[][]) => Promise<{ created: number; failed: number }>;
}) {
  const t = useTranslations("common.toolbar");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);

  const reset = () => {
    setFileName("");
    setRows([]);
    setError("");
    setImporting(false);
  };

  const handleFile = async (file: File) => {
    setError("");
    setRows([]);
    setFileName(file.name);
    try {
      const parsed = await parseExcelFile(file);
      const [headerRow, ...body] = parsed;
      const normalized = (headerRow ?? []).map((cell) => String(cell ?? "").trim());
      const missing = templateHeaders.filter(
        (header) => !normalized.some((cell) => cell.toLowerCase() === header.toLowerCase()),
      );
      if (missing.length) {
        setError(t("invalidHeaders", { headers: missing.join(", ") }));
        return;
      }
      const mapped = body.map((row) =>
        templateHeaders.map(
          (header) => String(row[normalized.findIndex((cell) => cell.toLowerCase() === header.toLowerCase())] ?? "").trim(),
        ),
      );
      if (!mapped.length) {
        setError(t("emptyFile"));
        return;
      }
      setRows(mapped);
    } catch (parseError) {
      setError(parseError instanceof Error && parseError.message === "FILE_TOO_LARGE" ? t("fileTooLarge") : t("parseError"));
    }
  };

  const handleConfirm = async () => {
    if (!onImport || !rows.length) return;
    setImporting(true);
    try {
      const { created, failed } = await onImport(rows);
      appToast[failed > 0 ? "warning" : "success"]({
        title: entityLabel,
        description: t("importSuccess", { success: created, total: rows.length }) + (failed > 0 ? ` (${failed} lỗi)` : ""),
      });
      setOpen(false);
      reset();
    } catch {
      appToast.error({ title: entityLabel, description: t("parseError") });
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      open={open}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogTitle>{t("importTitle")}</DialogTitle>
        <DialogDescription>{t("importDescription")}</DialogDescription>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <input
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file);
              event.target.value = "";
            }}
            ref={fileInputRef}
            type="file"
          />
          <Button onClick={() => fileInputRef.current?.click()} size="sm" variant="outline">
            <Upload className="h-3.5 w-3.5" />
            {t("chooseFile")}
          </Button>
          <Button
            onClick={() => downloadExcelTemplate(templateFilename, templateSheet, templateHeaders, sampleRow)}
            size="sm"
            variant="outline"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {t("downloadTemplate")}
          </Button>
          {fileName ? <span className="max-w-56 truncate text-sm text-muted-foreground">{fileName}</span> : null}
        </div>

        {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}

        {rows.length ? (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-medium">{t("preview")} · {t("rowCount", { count: rows.length })}</p>
            <div className="overflow-auto rounded-[var(--radius-md)] border border-border scrollbar-thin">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-primary-soft/45">
                  <tr>
                    {templateHeaders.map((header) => (
                      <th className="whitespace-nowrap px-2.5 py-2 font-semibold text-muted-foreground" key={header}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {rows.slice(0, PREVIEW_ROWS).map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) => (
                        <td className="max-w-40 truncate px-2.5 py-1.5" key={cellIndex} title={cell}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > PREVIEW_ROWS ? (
              <p className="text-xs text-muted-foreground">… {rows.length - PREVIEW_ROWS} dòng nữa</p>
            ) : null}
            {onImport ? (
              <Button disabled={importing} onClick={() => void handleConfirm()} size="sm">
                {importing ? t("importing") : t("confirmImport", { count: rows.length })}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">{t("importPreviewOnly", { count: rows.length })}</p>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
