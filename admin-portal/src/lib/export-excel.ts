import { displayText } from "./display-labels";
import * as XLSX from "xlsx";

export type ExcelRow = (string | number | null | undefined)[];

function toCell(value: string | number | null | undefined) {
  return value === null || value === undefined ? "" : value;
}

export function exportToExcel(filename: string, headers: string[], rows: ExcelRow[]) {
  if (!rows.length) return;
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows.map((row) => row.map((value) => typeof value === "string" ? displayText(value) : toCell(value)))]);
  sheet["!cols"] = headers.map((header, index) => ({
    wch: Math.min(
      42,
      Math.max(
        header.length + 4,
        ...rows.slice(0, 200).map((row) => String(toCell(row[index]) ?? "").length + 2),
      ),
    ),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Dữ liệu");
  XLSX.writeFile(workbook, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export function downloadExcelTemplate(filename: string, sheetName: string, headers: string[], sampleRow?: ExcelRow) {
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...(sampleRow ? [sampleRow.map(toCell)] : [])]);
  sheet["!cols"] = headers.map((header) => ({ wch: header.length + 6 }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  XLSX.writeFile(workbook, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export function parseExcelFile(file: File): Promise<ExcelRow[]> {
  return new Promise((resolve, reject) => {
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error("FILE_TOO_LARGE"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("PARSE_ERROR"));
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: "" });
        const body = rows.filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""));
        resolve(body as ExcelRow[]);
      } catch {
        reject(new Error("PARSE_ERROR"));
      }
    };
    reader.readAsArrayBuffer(file);
  });
}
