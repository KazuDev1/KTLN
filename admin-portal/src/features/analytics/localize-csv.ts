import { displayCell, fieldLabel } from "@/lib/display-labels";
import { spreadsheetCell } from "./analytics-format";

/** Preserve CSV quoting and decimal strings; only transform the downloaded presentation. */
export function localizeCsv(text: string, kind: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { cell += '"'; index++; }
      else quoted = !quoted;
    } else if (!quoted && char === ",") { row.push(cell); cell = ""; }
    else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const hasMetadata = rows[0]?.[0]?.replace(/^\uFEFF/, "").startsWith("source=") === true;
  const headerIndex = hasMetadata ? 1 : 0;
  const headers = rows[headerIndex]?.map((value) => value.replace(/^\uFEFF/, "")) ?? [];
  const metadata: Record<string, string> = { source: "Nguồn dữ liệu", period: "Khoảng thời gian", timezone: "Múi giờ", currency: "Tiền tệ", asOf: "Thời điểm dữ liệu", timeBasis: "Phạm vi thời gian", scope: "Phạm vi" };
  return "\uFEFF" + rows.map((values, index) => values.map((value, column) => {
    const separator = value.indexOf("=");
    const key = value.slice(0, separator), body = value.slice(separator + 1);
    const translated = index < headerIndex
      ? `${metadata[key] ?? "Thông tin"}: ${key === "scope" ? "Toàn bộ dòng đã lọc, trạng thái hiện tại; giao dịch đảo tại nguồn cần đối soát" : displayCell(key, body)}`
      : index === headerIndex ? fieldLabel(headers[column]) : displayCell(headers[column], value, kind);
    return '"' + spreadsheetCell(translated).replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}
