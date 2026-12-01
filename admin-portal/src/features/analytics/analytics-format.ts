import { formatMoney } from "@/lib/business-format";

export function money(value: unknown) {
  const formatted = formatMoney(value);
  if (formatted === "—") return "Chưa có dữ liệu";
  return formatted.replace(/ ₫$/, " đ");
}

export function vietnamToday(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
}
export function datePreset(days: number, now = new Date()) {
  const to = vietnamToday(now);
  return {
    from: new Date(
      new Date(`${to}T00:00:00Z`).getTime() - (days - 1) * 86400000,
    )
      .toISOString()
      .slice(0, 10),
    to,
    bucket: "day" as const,
  };
}

export function spreadsheetCell(value: unknown): string {
  const text =
    value == null
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return /^[\s\x00-\x1f]*[=+@-]/.test(text) ? `'${text}` : text;
}
export const operationLabels: Record<string, string> = {
  borrowers: "Người vay",
  investors: "Nhà đầu tư",
  active: "Khoản đang vay",
  highRisk: "Hồ sơ rủi ro cao",
  review: "Hồ sơ cần duyệt",
  ekyc: "Định danh chờ duyệt",
  funding: "Đang gọi vốn",
  funded: "Đủ vốn / chờ giải ngân",
  disbursementFailed: "Giải ngân cần đối soát",
  refund: "Hoàn tiền chưa hoàn tất",
  payout: "Chi trả chưa hoàn tất",
  overdue: "Khoản quá hạn",
  defaulted: "Nợ xấu",
  exit: "Chuyển nhượng đầu tư",
  settlement: "Tất toán cần đối soát",
};
