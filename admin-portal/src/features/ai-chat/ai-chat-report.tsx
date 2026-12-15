"use client";
import { useState } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  Printer,
  BarChart3,
  Table2,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import type { ChatCitation, ChatReport } from "./ai-chat-api";

function display(value: string | number | null) {
  if (value == null) return "—";
  if (typeof value === "number")
    return value.toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  if (/^\d+$/.test(value)) return BigInt(value).toLocaleString("vi-VN");
  return value;
}

function stamp(report: ChatReport) {
  return (
    new Date(report.asOf).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
    }) +
    " · " +
    report.source
  );
}

async function excel(report: ChatReport) {
  try {
    const xlsx = await import("xlsx");
    const rows = report.rows.map((row) =>
      row.map((cell, index) =>
        index > 0 && typeof cell === "string" && /^\d{1,15}$/.test(cell)
          ? Number(cell)
          : cell,
      ),
    );
    const sheet = xlsx.utils.aoa_to_sheet([
      [report.title],
      [stamp(report)],
      [],
      report.columns,
      ...rows,
    ]);
    sheet["!cols"] = report.columns.map((_, i) => ({ wch: i === 0 ? 40 : 24 }));
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, sheet, "PERA");
    xlsx.writeFile(book, "PERA-" + report.asOf.slice(0, 10) + ".xlsx");
  } catch {
    toast.error("Không thể xuất Excel.");
  }
}

function printReport(report: ChatReport) {
  const tab = window.open("", "_blank");
  if (!tab) {
    toast.error("Hãy cho phép cửa sổ in để lưu PDF.");
    return;
  }
  tab.opener = null;
  const doc = tab.document;
  doc.title = "PERA · " + report.title;
  const style = doc.createElement("style");
  style.textContent =
    "@page{size:A4;margin:17mm} body{font:13px/1.55 Arial;color:#15233b} b{color:#007959;letter-spacing:2px} p{color:#4b5e73} table{width:100%;border-collapse:collapse}tr{break-inside:avoid}th,td{padding:9px;text-align:right;border-bottom:1px solid #cbd5e1}th{color:#007959}td:first-child,th:first-child{text-align:left}";
  doc.head.append(style);
  for (const [tag, text] of [
    ["b", "PERA  /  BÁO CÁO NỘI BỘ"],
    ["h1", report.title],
    ["p", stamp(report)],
  ]) {
    const el = doc.createElement(tag);
    el.textContent = text;
    doc.body.append(el);
  }
  const table = doc.createElement("table");
  const head = table.createTHead().insertRow();
  for (const name of report.columns) {
    const th = doc.createElement("th");
    th.textContent = name;
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of report.rows) {
    const tr = body.insertRow();
    for (const value of row) tr.insertCell().textContent = display(value);
  }
  doc.body.append(table);
  tab.onafterprint = () => tab.close();
  tab.print();
}

export function ReportCard({ report }: { report: ChatReport }) {
  const [chart, setChart] = useState(Boolean(report.chart));
  const [column, setColumn] = useState(report.chart ?? 1);
  const max = Math.max(
    1,
    ...report.rows.map((row) => Number(row[column]) || 0),
  );
  return (
    <section className="mt-3 min-w-0 rounded-xl border border-border bg-background p-3 text-xs">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="min-w-0 flex-1 font-semibold">{report.title}</h3>
        {report.chart && (
          <button
            type="button"
            aria-label={chart ? "Xem bảng" : "Xem biểu đồ"}
            onClick={() => setChart(!chart)}
            className="rounded border p-1.5 text-primary"
          >
            {chart ? <Table2 size={15} /> : <BarChart3 size={15} />}
          </button>
        )}
      </div>
      {!report.rows.length ? (
        <p>Không có dữ liệu phù hợp.</p>
      ) : chart ? (
        <div>
          <select
            aria-label="Chỉ tiêu biểu đồ"
            className="mb-2 rounded border bg-background p-1"
            value={column}
            onChange={(event) => setColumn(Number(event.target.value))}
          >
            {report.columns.slice(1).map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {report.rows.map((row, i) => {
              const href = report.links?.[i];
              return (
                <div key={i}>
                  <div className="flex items-baseline justify-between gap-2 pb-1">
                    {href ? (
                      <Link
                        href={href}
                        className="text-primary hover:underline"
                      >
                        {row[0]} ↗
                      </Link>
                    ) : (
                      <span>{row[0]}</span>
                    )}
                    <strong className="shrink-0 tabular-nums">
                      {display(row[column])}
                    </strong>
                  </div>
                  {row[column] != null && (
                    <div className="h-1.5 overflow-hidden rounded bg-muted">
                      <div
                        className="h-full rounded bg-emerald-600"
                        style={{
                          width:
                            Math.max(0, (Number(row[column]) / max) * 100) +
                            "%",
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-right tabular-nums">
            <thead className="sticky top-0 bg-muted">
              <tr>
                {report.columns.map((name) => (
                  <th className="p-1.5 first:text-left" key={name}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, i) => (
                <tr className="border-b border-border/60" key={i}>
                  {row.map((cell, j) => (
                    <td key={j} className="px-1 py-1.5 first:text-left">
                      {j === 0 && report.links?.[i] ? (
                        <Link className="text-primary" href={report.links[i]}>
                          {display(cell)} ↗
                        </Link>
                      ) : (
                        display(cell)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {stamp(report)}
      </p>
      <div className="mt-2 flex gap-3 font-medium text-primary">
        <button
          type="button"
          className="flex items-center gap-1"
          onClick={() => void excel(report)}
        >
          <FileSpreadsheet size={14} />
          Excel
        </button>
        <button
          type="button"
          className="flex items-center gap-1"
          onClick={() => printReport(report)}
        >
          <Printer size={14} />
          In / Lưu PDF
        </button>
      </div>
    </section>
  );
}

export function Sources({ sources }: { sources: ChatCitation[] }) {
  return (
    <details className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs">
      <summary className="flex cursor-pointer items-center gap-1 font-medium">
        <ChevronDown size={14} />
        Nguồn tham khảo ({sources.length})
      </summary>
      {sources.map((doc, i) => (
        <div key={i} className="mt-2 border-t pt-2">
          <strong>
            [{i + 1}] {doc.title} · {doc.section}
          </strong>
          <p className="text-muted-foreground">Phiên bản {doc.version}</p>
          <p className="mt-1 whitespace-pre-wrap">{doc.excerpt}</p>
        </div>
      ))}
    </details>
  );
}
