import type { Metric, Overview, Period } from "./analytics-api.ts";

export const periodMetrics = [
  { id: "grossDisbursed", label: "Giải ngân gộp" },
  { id: "repayment", label: "Thu nợ người vay" },
  { id: "platformFee", label: "Phí nền tảng đã thu" },
  { id: "investorInterest", label: "Lãi đã trả nhà đầu tư" },
] as const;

export const metricLabels: Record<string, string> = {
  ...Object.fromEntries(periodMetrics.map((item) => [item.id, item.label])),
  netDisbursed: "Người vay thực nhận", outstandingPrincipal: "Dư nợ gốc",
  fundingTarget: "Mục tiêu gọi vốn", fundingFunded: "Vốn đã gọi", fundingRemaining: "Vốn còn thiếu",
  fundingReserved: "Vốn đang xử lý", fundingCount: "Khoản đang gọi vốn", expiringCount: "Sắp hết hạn gọi vốn",
  principalCollected: "Gốc đã thu", interestCollected: "Lãi đã thu", feesCollected: "Phí trong thu nợ",
  earlySettlementCollected: "Phí tất toán trước hạn đã thu", overdueCollected: "Phạt đã thu",
  investorPayout: "Tổng đã trả nhà đầu tư", investorPrincipal: "Gốc đã trả nhà đầu tư",
  investorCompensation: "Bù đắp tất toán đã trả",
};

export const lifecycleLabels: Record<string, string> = {
  DRAFT: "Bản nháp", SUBMITTED: "Đã gửi", PENDING: "Chờ xử lý", PENDING_REVIEW: "Chờ duyệt",
  UNDER_REVIEW: "Đang thẩm định", APPROVED: "Đã duyệt", FUNDING: "Đang gọi vốn", FUNDED: "Đã đủ vốn",
  ACTIVE: "Đang vay", OVERDUE: "Quá hạn", COMPLETED: "Hoàn tất", CLOSED: "Đã đóng",
  REPAID: "Đã trả hết", REJECTED: "Từ chối", CANCELLED: "Đã hủy", EXPIRED: "Hết hạn",
  DEFAULTED: "Nợ xấu theo chính sách", DISBURSING: "Đang giải ngân",
  PENDING_SIGNATURE: "Chờ người vay ký", CREDIT_ASSESSMENT: "Đang đánh giá", SETTLED: "Đã tất toán",
};

export function metricState(metric?: Metric) {
  if (!metric || metric.status === "UNAVAILABLE" || metric.value == null || !/^-?\d+(\.\d+)?$/.test(metric.value)) return "unverified";
  // An API-declared available zero is meaningful even when there are no servicing loans to sync.
  // Nonzero outstanding balances still require provider synchronization evidence.
  const verifiedEmptyBalance =
    metric.id === "outstandingPrincipal" &&
    metric.status === "AVAILABLE" &&
    Number(metric.value) === 0;
  if (
    metric.id === "outstandingPrincipal" &&
    !metric.lastSyncedAt &&
    !verifiedEmptyBalance
  )
    return "unverified";
  if (metric.status === "STALE") return "stale";
  return metric.status === "AVAILABLE" ? "available" : "unverified";
}

export function dashboardSummaryState(
  loading: boolean,
  error: boolean,
  data: Overview | null,
) {
  if (loading) return "loading";
  if (error) return "error";
  return data ? "available" : "unavailable";
}

export function metricFor(data: Overview, id: string, basis: "SELECTED_PERIOD" | "CURRENT_SNAPSHOT") {
  return data.metrics.find((metric) => metric.id === id && metric.timeBasis === basis);
}

export function reportHref(href: string | undefined, period: Period) {
  if (!href?.startsWith("/") || href.startsWith("//")) href = "/reports";
  if (!href.startsWith("/reports")) return href;
  const url = new URL(href, "http://localhost");
  for (const [key, value] of Object.entries(period)) url.searchParams.set(key, value);
  return `${url.pathname}?${url.searchParams}`;
}

export function chartHasValues(rows: Overview["cashflow"], keys: string[]) {
  return rows.length > 0 && rows.every((row) => keys.every((key) => {
    const value = row[key];
    return value != null && /^-?\d+(\.\d+)?$/.test(String(value)) && Number.isFinite(Number(value));
  }));
}
