import type { Metric, Overview, Period, Point } from "./analytics-api.ts";

export function reportHref(baseHref: string | undefined, period: Period): string {
  if (!baseHref) {
    const params = new URLSearchParams();
    params.set("from", period.from);
    params.set("to", period.to);
    params.set("bucket", period.bucket);
    return `/reports?${params.toString()}`;
  }
  if (!baseHref.startsWith("/reports")) {
    return baseHref;
  }
  const [pathname, search] = baseHref.split("?");
  const params = new URLSearchParams(search ?? "");
  for (const [key, value] of Object.entries(period)) {
    if (!params.has(key)) {
      params.set(key, value);
    }
  }
  return `${pathname}?${params.toString()}`;
}

export const periodMetrics = [
  { id: "grossDisbursed", label: "Giải ngân gộp" },
  { id: "repayment", label: "Thu nợ người vay" },
  { id: "platformFee", label: "Phí nền tảng đã thu" },
  { id: "investorInterest", label: "Lãi đã trả nhà đầu tư" },
] as const;

export const metricLabels: Record<string, string> = {
  ...Object.fromEntries(periodMetrics.map((item) => [item.id, item.label])),
  customerCount: "Tổng người dùng",
  signedLoanContractCount: "Tổng hợp đồng vay",
  totalDisbursed: "Tổng tiền giải ngân",
  netDisbursed: "Người vay thực nhận", outstandingPrincipal: "Dư nợ gốc",
  fundingTarget: "Mục tiêu gọi vốn", fundingFunded: "Vốn đã gọi", fundingRemaining: "Vốn còn thiếu",
  fundingReserved: "Vốn đang xử lý", fundingCount: "Khoản đang gọi vốn", expiringCount: "Sắp hết hạn gọi vốn",
  principalCollected: "Gốc đã thu", interestCollected: "Lãi đã thu", feesCollected: "Phí trong thu nợ",
  earlySettlementCollected: "Phí tất toán trước hạn đã thu", overdueCollected: "Phạt đã thu",
  investorPayout: "Tổng đã trả nhà đầu tư", investorPrincipal: "Gốc đã trả nhà đầu tư",
  investorCompensation: "Bù đắp tất toán đã trả",
};

export const lifecycleLabels: Record<string, string> = {
  DRAFT: "Bản nháp",
  PENDING_SIGNATURE: "Chờ ký",
  SUBMITTED: "Chờ thẩm định",
  CREDIT_ASSESSMENT: "Đang thẩm định",
  APPROVED: "Đã phê duyệt",
  PENDING: "Chờ xử lý",
  PENDING_REVIEW: "Chờ thẩm định",
  UNDER_REVIEW: "Đang thẩm định",
  FUNDING: "Đang gọi vốn",
  FUNDED: "Chờ giải ngân",
  DISBURSING: "Chờ giải ngân",
  ACTIVE: "Đang trả nợ",
  RESCHEDULED: "Đang trả nợ",
  OVERDUE: "Quá hạn",
  DEFAULTED: "Nợ xấu",
  REPAID: "Đã tất toán",
  SETTLED: "Đã tất toán",
  COMPLETED: "Đã tất toán",
  CLOSED: "Đã tất toán",
  REJECTED: "Bị từ chối",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
};

export function lifecycleBreakdown(rows: Overview["lifecycle"]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = lifecycleLabels[row._id] ?? "Khác";
    counts.set(label, (counts.get(label) ?? 0) + Number(row.count || 0));
  }
  return [...counts].map(([status, count]) => ({ status, count }));
}

export function metricState(metric?: Metric) {
  if (!metric || metric.status === "UNAVAILABLE" || metric.value == null || !/^-?\d+(\.\d+)?$/.test(metric.value)) return "unverified";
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

export function metricFor(data: Overview, id: string, basis: "SELECTED_PERIOD" | "CURRENT_SNAPSHOT" | "ALL_HISTORY") {
  return data.metrics.find((metric) => metric.id === id && metric.timeBasis === basis);
}

export function chartHasValues(rows: Point[], keys: string[]) {
  return rows.length > 0 && rows.every((row) => keys.every((key) => {
    const value = row[key];
    return value != null && /^-?\d+(\.\d+)?$/.test(String(value)) && Number.isFinite(Number(value));
  }));
}

export function chartDataState(
  rows: Point[],
  keys: string[],
  unavailable: boolean,
  zeroValuesAreEmpty = false,
) {
  if (unavailable) return "unavailable";
  if (rows.length === 0) return "empty";
  if (!chartHasValues(rows, keys)) return "unavailable";
  if (
    zeroValuesAreEmpty &&
    rows.every((row) => keys.every((key) => Number(row[key]) === 0))
  )
    return "empty";
  return "available";
}
