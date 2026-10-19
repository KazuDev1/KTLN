"use client";
import { displayError } from "@/lib/display-error";
import { displayCell, displayText, fieldLabel, sourceLabel } from "@/lib/display-labels";
import { formatDate } from "@/lib/business-format";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import {
  report,
  exportCsv,
  download,
  type Period,
  type Report,
} from "./analytics-api";
import { datePreset, spreadsheetCell } from "./analytics-format";
import { PeriodFilter } from "./period-filter";
const kinds = {
  loans: "Khoản vay",
  funding: "Gọi vốn",
  repayments: "Thu nợ",
  investments: "Vị thế đầu tư",
  revenue: "Phí nền tảng",
  operations: "Vấn đề vận hành",
  disbursements: "Thực giải ngân",
  payouts: "Chi trả nhà đầu tư",
};
export function ReportsPanel() {
  const auth = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const defaults = datePreset(30);
  const kind = Object.hasOwn(kinds, search.get("kind") ?? "")
    ? search.get("kind")!
    : "loans";
  const from = search.get("from") ?? defaults.from;
  const to = search.get("to") ?? defaults.to;
  const bucket =
    search.get("bucket") === "month"
      ? "month"
      : search.get("bucket") === "week"
        ? "week"
        : "day";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const allowed = auth.hasPermission("FINANCIAL_DATA_READ");
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    if (!allowed) return;
    const current = ++sequence.current;
    setBusy(true);
    setError("");
    try {
      const next = await report(kind, { from, to, bucket }, page);
      if (current === sequence.current) setData(next);
    } catch (err) {
      if (current === sequence.current) {
        setData(null);
        setError(
          err instanceof Error ? displayError(err.message) : "Không tải được báo cáo.",
        );
      }
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }, [allowed, kind, from, to, bucket, page]);
  const cancelRequests = useCallback(() => {
    sequence.current++;
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      cancelRequests();
    };
  }, [load, cancelRequests]);
  function navigate(values: Record<string, string>) {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(values)) next.set(key, value);
    router.replace(`/reports?${next}`);
  }
  async function exportAll(format: "csv" | "xlsx") {
    setExporting(true);
    setError("");
    const period: Period = { from, to, bucket };
    try {
      if (format === "csv") {
        await exportCsv(kind, period);
        return;
      }
      const first = await report(kind, period, 1, 100);
      if (first.total > 5000)
        throw new Error(
          "XLSX giới hạn 5.000 dòng. Thu hẹp khoảng ngày hoặc dùng CSV (50.000 dòng). Không cắt bớt dữ liệu.",
        );
      const all = [...first.items];
      for (let nextPage = 2; all.length < first.total; nextPage++) {
        const next = await report(kind, period, nextPage, 100);
        if (next.total !== first.total || !next.items.length)
          throw new Error(
            "Dữ liệu thay đổi trong khi xuất. Vui lòng thử lại.",
          );
        all.push(...next.items);
      }
      if (new Set(all.map((row) => String(row.id))).size !== all.length)
        throw new Error(
          "Dữ liệu thay đổi hoặc trùng ID trong khi xuất; vui lòng thử lại.",
        );
      const xlsx = await import("xlsx");
      const book = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(
        book,
        xlsx.utils.aoa_to_sheet([
          ["Nguồn dữ liệu", sourceLabel(first.source)],
          ["Khoảng thời gian", `${from}..${to}`],
          ["Múi giờ", first.timezone],
          ["Tiền tệ", "VND"],
          ["Thời điểm dữ liệu", formatDate(first.asOf)],
          ["Phạm vi thời gian", sourceLabel(first.timeBasis)],
          ["Phạm vi", "Toàn bộ dòng đã lọc; trạng thái hiện tại, không phải số dư lịch sử"],
          ...first.warnings.map((w) => ["Cảnh báo", displayText(w)]),
        ]),
        "Thông tin đối soát",
      );
      xlsx.utils.book_append_sheet(
        book,
        xlsx.utils.aoa_to_sheet([
          first.columns.map(fieldLabel),
          ...all.map((row) =>
            first.columns.map((column) => spreadsheetCell(displayCell(column, row[column], kind))),
          ),
        ]),
        "Báo cáo",
      );
      download(
        new Blob([xlsx.write(book, { type: "array", bookType: "xlsx" })], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `${kind}-${from}-${to}.xlsx`,
      );
    } catch (err) {
      setError(err instanceof Error ? displayError(err.message) : "Xuất dữ liệu thất bại.");
    } finally {
      setExporting(false);
    }
  }
  if (!allowed)
    return (
      <PageContainer>
        <p role="alert">Bạn không có quyền xem báo cáo.</p>
      </PageContainer>
    );
  return (
    <PageContainer>
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold">Báo cáo & Phân tích</h1>
        <p className="text-sm text-muted-foreground">
          Dữ liệu lưu tại hệ thống; số liệu hiện tại không phản ánh số dư lịch sử.
          Báo cáo vận hành theo thời điểm xử lý đã lưu; xem Trung tâm xử lý để lấy
          toàn bộ công việc tồn đọng, kể cả mục chưa có mốc thời gian.
        </p>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Loại báo cáo"
            className="rounded border bg-background p-2"
            value={kind}
            onChange={(e) => navigate({ kind: e.target.value, page: "1" })}
          >
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <Button variant="outline" disabled={busy} onClick={() => void load()}>
            Làm mới
          </Button>
          <Button
            variant="outline"
            disabled={exporting || busy || !data}
            onClick={() => void exportAll("csv")}
          >
            CSV · toàn bộ
          </Button>
          <Button
            variant="outline"
            disabled={exporting || busy || !data}
            onClick={() => void exportAll("xlsx")}
          >
            XLSX · toàn bộ
          </Button>
        </div>
        <PeriodFilter
          value={{ from, to, bucket }}
          onChange={(period) => navigate({ ...period, page: "1" })}
        />
        {busy && <p role="status">Đang tải…</p>}
        {exporting && <p role="status">Đang xuất toàn bộ dữ liệu đã lọc…</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {data && (
          <>
            <p className="text-sm">
              {data.total} dòng · {sourceLabel(data.source)} · {sourceLabel(data.timeBasis)} · {formatDate(data.asOf)}
            </p>
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {data.columns.map((column) => (
                      <th key={column} className="whitespace-nowrap p-3">
                        {fieldLabel(column)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row, index) => (
                    <tr key={String(row.id ?? index)} className="border-t">
                      {data.columns.map((column) => (
                        <td key={column} className="whitespace-nowrap p-3">
                          {displayCell(column, row[column], kind)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.items.length && <p className="p-4">Không có dữ liệu.</p>}
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                disabled={page <= 1 || busy}
                onClick={() => navigate({ page: String(page - 1) })}
              >
                Trước
              </Button>
              <span>Trang {page}</span>
              <Button
                variant="outline"
                disabled={page * data.limit >= data.total || busy}
                onClick={() => navigate({ page: String(page + 1) })}
              >
                Sau
              </Button>
            </div>
            {data.warnings.map((warning) => (
              <p key={warning} title={warning} className="text-xs text-muted-foreground">
                {displayText(warning)}
              </p>
            ))}
          </>
        )}
      </div>
    </PageContainer>
  );
}
