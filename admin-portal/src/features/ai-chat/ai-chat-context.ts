import type { AuthUser } from "@/types/auth";
import type { QuickReport } from "./ai-chat-api";

export const quickReports: Record<string, QuickReport> = {
  "Báo cáo vận hành hôm nay": "operations",
  "Biểu đồ rủi ro": "risk",
  "Giải ngân theo tuần": "disbursement",
  "Thu nợ theo tháng": "repayment",
  "Quá hạn theo tháng": "overdue",
};
export function prompts(path: string, user: AuthUser) {
  const financial = user.permissions.includes("FINANCIAL_DATA_READ");
  const ekyc = user.permissions.includes("USER_READ");
  const items = [];
  if (financial && /^\/(loans|loan-applications)\/[^/]+/.test(path))
    items.push(
      "Phân tích hồ sơ này và giải thích căn cứ thẩm định",
      "Kiểm tra tiến độ giải ngân hồ sơ này",
    );
  if (ekyc && path.startsWith("/ekyc-reviews/"))
    items.push("Kiểm tra riêng hồ sơ eKYC này còn thiếu gì?");
  if (financial && path.startsWith("/contracts"))
    items.push("Kiểm tra trạng thái ký hợp đồng theo bộ lọc hiện tại");
  if (financial && ekyc && path.startsWith("/investors/"))
    items.push("Tổng hợp danh mục của nhà đầu tư này");
  if (financial && ekyc && path.startsWith("/borrowers/"))
    items.push("Tổng hợp lịch sử trả nợ của người vay này");
  if (financial || ekyc) items.push("Báo cáo vận hành hôm nay");
  if (ekyc) items.push(user.permissions.includes("EKYC_DECIDE")
    ? "Kiểm tra eKYC chờ duyệt & đề xuất duyệt"
    : "Kiểm tra eKYC chờ duyệt");
  if (financial)
    items.push(
      "Lọc hồ sơ vay rủi ro cao",
      "Biểu đồ rủi ro",
      "Giải ngân theo tuần",
      "Thu nợ theo tháng",
      "Quá hạn theo tháng",
      "Kiểm tra hợp đồng SmartCA",
    );
  if (
    user.roles.includes("ADMIN") &&
    user.permissions.includes("SYSTEM_CONFIG_MANAGE")
  )
    items.push("Xem hồ sơ đủ chuẩn tự động duyệt");
  return [...items, "Tra cứu hướng dẫn xử lý sự cố xác nhận"];
}

// Local filters that are not reflected in Next.js search params.
const filters = new Map<string, Record<string, string>>();
export function registerChatFilters(
  path: string,
  values: Record<string, string>,
) {
  filters.set(path, values);
  return () => {
    if (filters.get(path) === values) filters.delete(path);
  };
}

export function pageWithFilters(path: string, search: string) {
  const filtered = new URLSearchParams();
  const query = new URLSearchParams(search);
  for (const key of [
    "loanId",
    "status",
    "aiRiskLevel",
    "from",
    "to",
    "bucket",
    "fromDate",
    "toDate",
    "overdueOnly",
    "reviewReadyOnly",
    "repaymentStatus",
    "scope",
    "creditRating",
  ]) {
    const value = filters.get(path)?.[key] ?? query.get(key);
    if (value && /^[a-z0-9_-]{1,80}$/i.test(value)) filtered.set(key, value);
  }
  return (path + (filtered.size ? "?" + filtered.toString() : "")).slice(
    0,
    200,
  );
}
