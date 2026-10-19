"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

import { displayText } from "@/lib/display-labels";
import { formatDate, formatMoney } from "@/lib/business-format";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AdminDatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Metric, Overview, Period } from "./analytics-api";
import { overview } from "./analytics-api";
import { metricLabels, metricState, reportHref } from "./dashboard-model";
import { datePreset, operationLabels, vietnamToday } from "./analytics-format";

export const sourceLabels: Record<string, string> = {
  payments: "Giao dịch thanh toán",
  financial_movements: "Biến động tài chính",
  platform_fee_transactions: "Giao dịch phí nền tảng",
  loans: "Hồ sơ khoản vay",
  "loans / Fineract": "Hồ sơ khoản vay & Hệ thống lõi Fineract",
  "Authoritative Fineract disbursement events (not persisted)":
    "Sự kiện giải ngân lõi Fineract (Chưa đồng bộ)",
  repayment_events: "Sự kiện thu nợ",
  investor_settlements: "Giao dịch tất toán nhà đầu tư",
  investments: "Vị thế đầu tư",
  contracts: "Hợp đồng điện tử",
  users: "Hồ sơ người dùng",
  kyc_verifications: "Hồ sơ định danh eKYC",
  activity_logs: "Nhật ký hoạt động hệ thống",
  SOURCE_UNAVAILABLE: "Nguồn tạm thời không khả dụng",
};

export function friendlySource(source: string | null | undefined): string {
  if (!source) return "Chưa có thông tin";
  return sourceLabels[source] ?? displayText(source);
}

export type PeriodPresetKey =
  | "allTime"
  | "today"
  | "7days"
  | "30days"
  | "thisMonth"
  | "lastMonth"
  | "custom";

export function getReconciliationPresets(now = new Date()) {
  const today = vietnamToday(now);
  const [yearStr, monthStr] = today.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);

  const thisMonthFrom = `${yearStr}-${monthStr.padStart(2, "0")}-01`;

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const lastDayOfPrevMonth = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  const lastMonthFrom = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const lastMonthTo = `${prevYear}-${String(prevMonth).padStart(2, "0")}-${String(lastDayOfPrevMonth).padStart(2, "0")}`;

  // 366 days inclusive (maximum queryable window in backend API: 1–366 days)
  const allTimePreset = datePreset(366, now);

  return {
    allTime: { from: allTimePreset.from, to: today, label: "Toàn thời gian" },
    today: { from: today, to: today, label: "Hôm nay" },
    "7days": { ...datePreset(7, now), label: "7 ngày qua" },
    "30days": { ...datePreset(30, now), label: "30 ngày qua" },
    thisMonth: { from: thisMonthFrom, to: today, label: "Tháng này" },
    lastMonth: { from: lastMonthFrom, to: lastMonthTo, label: "Tháng trước" },
  };
}

export function detectPreset(period: Period, now = new Date()): PeriodPresetKey {
  const presets = getReconciliationPresets(now);
  if (period.from === presets.allTime.from && period.to === presets.allTime.to) return "allTime";
  if (period.from === presets.today.from && period.to === presets.today.to) return "today";
  if (period.from === presets["7days"].from && period.to === presets["7days"].to) return "7days";
  if (period.from === presets["30days"].from && period.to === presets["30days"].to) return "30days";
  if (period.from === presets.thisMonth.from && period.to === presets.thisMonth.to) return "thisMonth";
  if (period.from === presets.lastMonth.from && period.to === presets.lastMonth.to) return "lastMonth";
  return "custom";
}

export function getMetricScopeBadge(
  timeBasis: string,
  isAllTime: boolean,
): { label: string; fullLabel: string; isPeriod: boolean } {
  const isPeriod = timeBasis === "SELECTED_PERIOD";
  if (isPeriod) {
    return {
      label: isAllTime ? "Lũy kế" : "Trong kỳ",
      fullLabel: isAllTime ? "Lũy kế toàn thời gian" : "Phát sinh trong kỳ",
      isPeriod: true,
    };
  }
  return {
    label: "Hiện tại",
    fullLabel: "Trạng thái hiện tại",
    isPeriod: false,
  };
}

export function getMetricScopeDetail(
  timeBasis: string,
  period: Period,
  isAllTime: boolean,
): string {
  if (timeBasis === "SELECTED_PERIOD") {
    return isAllTime
      ? `Lũy kế toàn thời gian (${formatDate(period.from)} – ${formatDate(period.to)})`
      : `Phát sinh trong kỳ (${formatDate(period.from)} – ${formatDate(period.to)})`;
  }
  return "Trạng thái hiện tại (không phụ thuộc kỳ)";
}

export interface VerificationGuidance {
  isVerified: boolean;
  statusText: string;
  reason: string;
  missingData?: string;
  nextSteps?: string[];
}

export function getVerificationGuidance(metric: Metric): VerificationGuidance {
  const state = metricState(metric);
  const isVerified = state === "available" && metric.value != null;

  if (isVerified) {
    return {
      isVerified: true,
      statusText: "Đã đối chiếu khớp số liệu",
      reason:
        "Số liệu hệ thống khớp hoàn toàn với nguồn dữ liệu ghi nhận, đã loại trừ các giao dịch hủy/hoàn tiền và không có giao dịch tính trùng.",
    };
  }

  if (state === "stale") {
    return {
      isVerified: false,
      statusText: "Dữ liệu cần cập nhật",
      reason:
        "Số liệu nguồn đã quá thời hạn cập nhật quy định hoặc phát sinh giao dịch mới chưa kịp đồng bộ vào hệ thống đối soát.",
      missingData: "Dữ liệu đồng bộ mới nhất từ hệ thống nguồn.",
      nextSteps: [
        "Kiểm tra tình trạng các tác vụ đồng bộ nền trong mục 'Giám sát tác vụ (Jobs)'.",
        "Tải lại dữ liệu đối soát để cập nhật thông tin mới nhất.",
      ],
    };
  }

  // Specific guidance for known unverified metrics
  if (metric.id === "outstandingPrincipal") {
    return {
      isVerified: false,
      statusText: "Chưa xác minh số dư nợ hiện tại",
      reason:
        "Chưa có bằng chứng và mốc thời gian đồng bộ số dư nợ theo từng khoản vay từ hệ thống lõi Fineract. Giá trị nguồn chưa đủ độ tin cậy để làm dư nợ đã xác minh.",
      missingData: "Bản ghi mốc thời gian đồng bộ định kỳ từ hệ thống lõi Fineract.",
      nextSteps: [
        "Kiểm tra tiến trình đồng bộ Fineract trong mục 'Giám sát tác vụ (Jobs)'.",
        "Rà soát danh sách các khoản vay đang trong kỳ trả nợ tại mục 'Hồ sơ khoản vay'.",
        "Đối chiếu số dư nợ trực tiếp trên hệ thống core banking Fineract nếu cần chốt số liệu khẩn cấp.",
      ],
    };
  }

  if (metric.id === "grossDisbursed") {
    return {
      isVerified: false,
      statusText: "Chưa có nguồn dữ liệu giải ngân gốc",
      reason:
        "Hệ thống hiện tại chưa lưu trữ mô hình đọc sự kiện giải ngân trực tiếp từ Fineract. Sổ phí nền tảng chỉ ghi nhận thông tin phí sau giải ngân và có thể thiếu các giao dịch tất toán một phần.",
      missingData: "Bản ghi sự kiện giải ngân gốc từ hệ thống lõi Fineract.",
      nextSteps: [
        "Mở 'Báo cáo hồ sơ vay' để rà soát chi tiết từng khoản vay đã được kích hoạt giải ngân.",
        "Đối chiếu số tiền giải ngân với sao kê tài khoản ngân hàng đối tác hoặc nhật ký giao dịch trên hệ thống Fineract.",
      ],
    };
  }

  if (
    metric.source === "SOURCE_UNAVAILABLE" ||
    (metric.calculation && metric.calculation.includes("query failed"))
  ) {
    return {
      isVerified: false,
      statusText: "Nguồn dữ liệu tạm thời không phản hồi",
      reason:
        "Truy vấn đến bảng dữ liệu nguồn không thành công hoặc hết thời gian phản hồi (timeout).",
      missingData: "Kết nối đến cơ sở dữ liệu nguồn của chỉ tiêu.",
      nextSteps: [
        "Chọn nút 'Tải lại' ở thanh bộ lọc thời gian để thử truy vấn lại.",
        "Liên hệ bộ phận kỹ thuật kiểm tra kết nối cơ sở dữ liệu nếu lỗi vẫn lặp lại.",
      ],
    };
  }

  // General unverified fallback
  return {
    isVerified: false,
    statusText: "Chưa đủ dữ liệu chứng thực",
    reason:
      "Chưa có đủ chứng từ đối chiếu từ nguồn dữ liệu độc lập hoặc phát sinh mâu thuẫn cần rà soát trước khi xác nhận.",
    missingData: "Dữ liệu chứng thực đối soát từ nguồn ghi nhận tương ứng.",
    nextSteps: [
      "Mở 'Báo cáo đối chiếu chi tiết' để rà soát từng dòng giao dịch thành phần.",
      "Đối chiếu thủ công với chứng từ thanh toán ngân hàng hoặc nhật ký hệ thống.",
    ],
  };
}

function MetricAuditDetailBox({
  metric,
  period,
  isAllTime,
}: {
  metric: Metric;
  period: Period;
  isAllTime: boolean;
}) {
  const guidance = getVerificationGuidance(metric);
  const friendlySrc = friendlySource(metric.source);
  const scopeDetail = getMetricScopeDetail(metric.timeBasis, period, isAllTime);

  return (
    <div className="space-y-3">
      {/* 1. Tình trạng xác minh & Hướng xử lý */}
      {guidance.isVerified ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <div>
            <span className="font-semibold">{guidance.statusText}: </span>
            <span>{guidance.reason}</span>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-foreground space-y-2">
          <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Tình trạng: {guidance.statusText}</span>
          </div>

          <div className="space-y-1.5 pl-6 text-xs text-muted-foreground">
            <div>
              <span className="font-medium text-foreground">Nguyên nhân: </span>
              <span>{guidance.reason}</span>
            </div>

            {guidance.missingData && (
              <div>
                <span className="font-medium text-foreground">Dữ liệu còn thiếu: </span>
                <span>{guidance.missingData}</span>
              </div>
            )}

            {guidance.nextSteps && guidance.nextSteps.length > 0 && (
              <div className="pt-2 border-t border-amber-500/20">
                <span className="font-medium text-foreground">Hướng xử lý cho nhân viên vận hành:</span>
                <ul className="mt-1 list-disc list-inside space-y-1">
                  {guidance.nextSteps.map((step, idx) => (
                    <li key={idx} className="text-foreground/90 leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Cách tính & Nguồn dữ liệu nghiệp vụ */}
      <div className="rounded-lg border border-border bg-card p-3.5 space-y-2.5">
        <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider text-muted-foreground">
          Cách tính & Nguồn dữ liệu nghiệp vụ
        </h4>

        <dl className="grid gap-2.5 sm:grid-cols-2 text-xs">
          <AuditField label="Nguồn dữ liệu đối chiếu" value={friendlySrc} />
          <AuditField label="Phạm vi áp dụng" value={scopeDetail} />
          <AuditField label="Cách tính số liệu" value={metric.calculation} fullWidth />
          <AuditField label="Phạm vi dữ liệu ghi nhận" value={metric.population} />
          <AuditField label="Cách tránh tính trùng giao dịch" value={metric.deduplication} />
          <AuditField label="Cách xử lý giao dịch hủy / hoàn tiền" value={metric.reversalTreatment} fullWidth />
          <AuditField label="Thời điểm truy vấn số liệu" value={formatDate(metric.asOf)} />
          <AuditField
            label="Giao dịch ghi nhận gần nhất"
            value={metric.lastEventAt ? formatDate(metric.lastEventAt) : "Chưa có giao dịch"}
          />
        </dl>
      </div>

      {/* 3. Thông tin kỹ thuật & Truy vết hệ thống (Thu gọn mặc định) */}
      <div className="space-y-2">
        <details className="rounded-lg border border-border/60 bg-muted/20 p-2.5 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
            Thông tin kỹ thuật & truy vết hệ thống (Dành cho kỹ thuật viên)
          </summary>
          <dl className="mt-2.5 grid gap-2 sm:grid-cols-2 text-[11px] pt-2 border-t border-border/40">
            <div>
              <dt className="text-muted-foreground">Mã định danh chỉ tiêu (ID):</dt>
              <dd className="font-mono text-foreground font-semibold">{metric.id}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Bảng dữ liệu gốc:</dt>
              <dd className="font-mono text-foreground">{metric.source || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Trường mốc thời gian:</dt>
              <dd className="font-mono text-foreground">{metric.timestampField || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Trạng thái kỹ thuật nguồn:</dt>
              <dd className="font-mono text-foreground">{metric.status || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Mốc đồng bộ nguồn gần nhất:</dt>
              <dd className="font-mono text-foreground">
                {metric.lastSyncedAt ? formatDate(metric.lastSyncedAt) : "Chưa có mốc đồng bộ"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Đường dẫn báo cáo nguồn:</dt>
              <dd className="font-mono text-foreground truncate">{metric.href || "—"}</dd>
            </div>
          </dl>
        </details>

        {metric.href && (
          <div className="flex items-center justify-end pt-1">
            <Link
              href={reportHref(metric.href, period)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Mở báo cáo đối chiếu chi tiết
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export function MetricAudit({
  selection,
  data,
  period,
  onClose,
}: {
  selection: string | null;
  data: Overview;
  period: Period;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={selection !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      {selection !== null && (
        <MetricAuditContent
          key={`${selection}_${period.from}_${period.to}`}
          selection={selection}
          initialData={data}
          initialPeriod={period}
        />
      )}
    </Dialog>
  );
}

function MetricAuditContent({
  selection,
  initialData,
  initialPeriod,
}: {
  selection: string;
  initialData: Overview;
  initialPeriod: Period;
}) {
  const [activeMetricId, setActiveMetricId] = useState<string | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "cashflow" | "snapshot" | "unverified"
  >("all");
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [warningsOpen, setWarningsOpen] = useState(false);
  const [rawJsonOpen, setRawJsonOpen] = useState(false);

  // Time filter state (defaults to incoming props from dashboard)
  const [currentPeriod, setCurrentPeriod] = useState<Period>(initialPeriod);
  const [auditData, setAuditData] = useState<Overview>(initialData);
  const [selectedPreset, setSelectedPreset] = useState<PeriodPresetKey>(() =>
    detectPreset(initialPeriod),
  );
  const [customFrom, setCustomFrom] = useState(initialPeriod.from);
  const [customTo, setCustomTo] = useState(initialPeriod.to);
  const [isReloading, setIsReloading] = useState(false);
  const [reloadError, setReloadError] = useState("");

  const isAllTime =
    selectedPreset === "allTime" || detectPreset(currentPeriod) === "allTime";

  // If selection changed from parent (e.g. user clicked on a specific card), use that
  const effectiveSelection = activeMetricId ?? selection;
  const singleMetric =
    effectiveSelection && effectiveSelection !== "all"
      ? auditData.metrics.find((item) => item.id === effectiveSelection)
      : null;
  const singleOperation =
    effectiveSelection && effectiveSelection !== "all"
      ? auditData.operations.find((item) => item.id === effectiveSelection)
      : null;

  // Toggle single row expand
  const toggleRow = (id: string) => {
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Stats for the summary banner
  const verifiedCount = auditData.metrics.filter(
    (m) => metricState(m) === "available",
  ).length;
  const unverifiedCount = auditData.metrics.filter(
    (m) => metricState(m) === "unverified",
  ).length;
  const staleCount = auditData.metrics.filter((m) => metricState(m) === "stale").length;
  const warningsCount = auditData.warnings.length;

  // Filtered metrics list
  const filteredMetrics = useMemo(() => {
    return auditData.metrics.filter((m) => {
      // Category filter
      if (categoryFilter === "cashflow" && m.timeBasis !== "SELECTED_PERIOD") {
        return false;
      }
      if (categoryFilter === "snapshot" && m.timeBasis !== "CURRENT_SNAPSHOT") {
        return false;
      }
      if (categoryFilter === "unverified" && metricState(m) !== "unverified") {
        return false;
      }

      // Search query (supports Vietnamese name, friendly source, and developer ID)
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const label = (metricLabels[m.id] ?? m.label ?? "").toLowerCase();
        const friendlySrc = friendlySource(m.source).toLowerCase();
        const id = m.id.toLowerCase();
        const rawSrc = (m.source ?? "").toLowerCase();
        return (
          label.includes(query) ||
          friendlySrc.includes(query) ||
          id.includes(query) ||
          rawSrc.includes(query)
        );
      }
      return true;
    });
  }, [auditData.metrics, categoryFilter, searchQuery]);

  // Fetch updated overview from backend when time filter changes
  async function fetchPeriodData(nextPeriod: Period) {
    setIsReloading(true);
    setReloadError("");
    try {
      const updated = await overview(nextPeriod);
      setAuditData(updated);
      setCurrentPeriod(nextPeriod);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Không thể tải số liệu đối soát cho khoảng thời gian này.";
      setReloadError(message);
    } finally {
      setIsReloading(false);
    }
  }

  // Handle Preset Selection
  const handlePresetChange = (presetKey: PeriodPresetKey) => {
    setSelectedPreset(presetKey);
    setReloadError("");
    if (presetKey === "custom") {
      return;
    }
    const presets = getReconciliationPresets();
    const range = presets[presetKey];
    if (!range) return;

    const nextPeriod: Period = {
      from: range.from,
      to: range.to,
      bucket: currentPeriod.bucket,
    };
    void fetchPeriodData(nextPeriod);
  };

  // Handle Custom Dates Submission
  const handleApplyCustom = () => {
    if (!customFrom || !customTo) {
      setReloadError("Vui lòng chọn đầy đủ từ ngày và đến ngày.");
      return;
    }
    if (customFrom > customTo) {
      setReloadError("Từ ngày không thể lớn hơn đến ngày.");
      return;
    }
    const today = vietnamToday();
    if (customTo > today) {
      setReloadError("Đến ngày không thể vượt quá ngày hôm nay.");
      return;
    }
    const days =
      Math.round((Date.parse(customTo) - Date.parse(customFrom)) / 86400000) + 1;
    if (days < 1 || days > 366) {
      setReloadError("Khoảng thời gian phải từ 1 đến 366 ngày (giới hạn tối đa của hệ thống).");
      return;
    }
    setReloadError("");
    const nextPeriod: Period = {
      from: customFrom,
      to: customTo,
      bucket: currentPeriod.bucket,
    };
    void fetchPeriodData(nextPeriod);
  };

  const getRangeDescription = (preset: PeriodPresetKey, period: Period) => {
    if (preset === "allTime") {
      return `Toàn thời gian (${formatDate(period.from)} – ${formatDate(period.to)} · 366 ngày ghi nhận tối đa của hệ thống)`;
    }
    if (preset === "today") {
      return `Hôm nay (${formatDate(period.to)})`;
    }
    if (preset === "7days") {
      return `7 ngày qua (${formatDate(period.from)} – ${formatDate(period.to)})`;
    }
    if (preset === "30days") {
      return `30 ngày qua (${formatDate(period.from)} – ${formatDate(period.to)})`;
    }
    if (preset === "thisMonth") {
      return `Tháng này (${formatDate(period.from)} – ${formatDate(period.to)})`;
    }
    if (preset === "lastMonth") {
      return `Tháng trước (${formatDate(period.from)} – ${formatDate(period.to)})`;
    }
    return `Tùy chỉnh khoảng ngày (${formatDate(period.from)} – ${formatDate(period.to)})`;
  };

  const handleCopyRaw = async () => {
    const rawData = {
      asOf: auditData.asOf,
      period: currentPeriod,
      sections: auditData.sections,
      operations: auditData.operations,
      applications: auditData.applications,
      cashflow: auditData.cashflow,
      lifecycle: auditData.lifecycle,
      fees: auditData.fees,
      risk: auditData.risk,
      aiRisk: auditData.aiRisk,
      activity: auditData.activity,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(rawData, null, 2));
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <DialogContent className="left-auto right-0 top-0 h-dvh w-full max-w-4xl translate-x-0 translate-y-0 overflow-y-auto rounded-none border-l border-border bg-background p-5 sm:p-6 shadow-2xl focus:outline-none">
        {/* A. Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="min-w-0 flex-1 pr-2">
            <div className="flex items-center gap-2">
              <DialogTitle className="text-lg font-semibold tracking-tight sm:text-xl text-foreground">
                {singleMetric
                  ? metricLabels[singleMetric.id] ?? singleMetric.label ?? "Chỉ tiêu tài chính"
                  : singleOperation
                    ? operationLabels[singleOperation.id] ?? "Chỉ tiêu vận hành"
                    : "Đối soát dữ liệu"}
              </DialogTitle>
            </div>
            <DialogDescription className="mt-1 text-xs text-muted-foreground sm:text-sm line-clamp-1">
              {singleMetric || singleOperation
                ? "Nguồn dữ liệu và phạm vi ghi nhận để kiểm tra, đối chiếu."
                : `Thời điểm truy vấn: ${auditData.asOf} · Đối soát toàn bộ các chỉ tiêu hệ thống`}
            </DialogDescription>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(activeMetricId || (selection !== "all" && (singleMetric || singleOperation))) && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setActiveMetricId("all")}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Tất cả chỉ tiêu
              </Button>
            )}
            <DialogClose asChild>
              <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground">
                Đóng
              </Button>
            </DialogClose>
          </div>
        </div>

        {/* Time Filter Bar (Bộ lọc thời gian đối soát) */}
        <div className="mt-4 rounded-lg border border-border bg-card p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <CalendarIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>Khoảng thời gian:</span>
              </div>
              <div className="w-44">
                <Select
                  value={selectedPreset}
                  onValueChange={(val) => handlePresetChange(val as PeriodPresetKey)}
                  disabled={isReloading}
                >
                  <SelectTrigger aria-label="Bộ lọc thời gian" className="h-8 text-xs">
                    <SelectValue placeholder="Chọn khoảng thời gian" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="allTime">Toàn thời gian</SelectItem>
                    <SelectItem value="today">Hôm nay</SelectItem>
                    <SelectItem value="7days">7 ngày qua</SelectItem>
                    <SelectItem value="30days">30 ngày qua</SelectItem>
                    <SelectItem value="thisMonth">Tháng này</SelectItem>
                    <SelectItem value="lastMonth">Tháng trước</SelectItem>
                    <SelectItem value="custom">Tùy chỉnh khoảng ngày</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {isReloading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground animate-pulse">
                  <RefreshCw className="h-3 w-3 animate-spin text-primary" />
                  Đang cập nhật...
                </span>
              )}
            </div>

            {/* Display active range */}
            <div className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Phạm vi: </span>
              {getRangeDescription(selectedPreset, currentPeriod)}
            </div>
          </div>

          {/* Custom Date Picker row */}
          {selectedPreset === "custom" && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Từ:</span>
                <AdminDatePicker
                  aria-label="Từ ngày tùy chỉnh"
                  className="h-8 w-36 text-xs"
                  value={customFrom}
                  maxDate={customTo}
                  onChange={(val) => setCustomFrom(val)}
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Đến:</span>
                <AdminDatePicker
                  aria-label="Đến ngày tùy chỉnh"
                  className="h-8 w-36 text-xs"
                  value={customTo}
                  minDate={customFrom}
                  maxDate={vietnamToday()}
                  onChange={(val) => setCustomTo(val)}
                />
              </div>
              <Button
                variant="default"
                size="sm"
                className="h-8 px-3 text-xs"
                disabled={isReloading}
                onClick={handleApplyCustom}
              >
                Áp dụng
              </Button>
            </div>
          )}

          {reloadError && (
            <div className="text-xs text-destructive flex items-center gap-1 pt-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{reloadError}</span>
            </div>
          )}
        </div>

        {/* View mode 1: Single Metric Detail */}
        {singleMetric && (
          <div className="mt-4 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
              <div>
                <div className="text-xs text-muted-foreground">Giá trị hệ thống</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-foreground">
                  {singleMetric.value == null ? (
                    <span className="text-amber-500 text-lg">Chưa xác minh</span>
                  ) : singleMetric.unit === "count" ? (
                    singleMetric.value
                  ) : (
                    formatMoney(singleMetric.value)
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Trạng thái đối soát</div>
                <div className="mt-1">
                  <MetricStatusBadge metric={singleMetric} />
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Phạm vi áp dụng</div>
                <div className="mt-1 text-xs font-medium text-foreground">
                  {getMetricScopeDetail(singleMetric.timeBasis, currentPeriod, isAllTime)}
                </div>
              </div>
            </div>

            <MetricAuditDetailBox
              metric={singleMetric}
              period={currentPeriod}
              isAllTime={isAllTime}
            />
          </div>
        )}

        {/* View mode 2: Single Operation Detail */}
        {singleOperation && !singleMetric && (
          <div className="mt-4 space-y-5">
            <div className="rounded-lg border border-border bg-card p-4">
              <dl className="grid gap-3 sm:grid-cols-2 text-xs">
                <AuditField label="Hạng mục" value={operationLabels[singleOperation.id] ?? singleOperation.id} />
                <AuditField label="Nguồn dữ liệu" value={friendlySource(singleOperation.source)} />
                <AuditField label="Phạm vi" value="Trạng thái hiện tại; không phụ thuộc khoảng ngày" />
                <AuditField label="Thời điểm truy vấn" value={auditData.asOf} />
                <AuditField
                  label="Số lượng hồ sơ"
                  value={
                    auditData.sections.operations === "AVAILABLE"
                      ? String(singleOperation.count)
                      : "Chưa xác minh"
                  }
                />
              </dl>
              <div className="mt-4 pt-3 border-t border-border/60">
                <Link
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                  href={singleOperation.href}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Mở danh sách đối chiếu nghiệp vụ
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* View mode 3: Full Data Reconciliation Dashboard (All Metrics) */}
        {!singleMetric && !singleOperation && (
          <div className="mt-4 space-y-4 text-sm">
            {/* B. Overview Counters */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-border bg-card/70 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Đã khớp</span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {verifiedCount}
                  </span>
                  <span className="text-[11px] text-muted-foreground">chỉ tiêu</span>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-card/70 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Chưa xác minh</span>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold text-amber-600 dark:text-amber-400">
                    {unverifiedCount}
                  </span>
                  <span className="text-[11px] text-muted-foreground">chỉ tiêu</span>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-card/70 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Cần cập nhật</span>
                  <Clock3 className="h-3.5 w-3.5 text-rose-500" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold text-foreground">
                    {staleCount}
                  </span>
                  <span className="text-[11px] text-muted-foreground">chỉ tiêu</span>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-card/70 p-2.5">
                <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                  <span>Cảnh báo nguồn</span>
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold text-foreground">
                    {warningsCount}
                  </span>
                  <span className="text-[11px] text-muted-foreground">cảnh báo</span>
                </div>
              </div>
            </div>

            {/* Explanatory banner */}
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
              <span>
                Giá trị chưa có nguồn xác minh được giữ là <strong>Chưa xác minh</strong> (không bị coi là 0). Dòng tiền trong kỳ và trạng thái hiện tại có phạm vi đối chiếu độc lập.
              </span>
            </div>

            {/* C. Source Warnings (Collapsible) */}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setWarningsOpen(!warningsOpen)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-foreground hover:bg-muted/40 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                  <span>Cảnh báo nguồn đối chiếu ({warningsCount})</span>
                </div>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-muted-foreground transition-transform duration-200 ${
                    warningsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {warningsOpen && (
                <div className="border-t border-border/60 bg-muted/20 px-3.5 py-2.5 text-xs">
                  {warningsCount > 0 ? (
                    <div className="space-y-1.5">
                      {auditData.warnings.map((warning, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 rounded bg-background/80 p-2 border border-border/40"
                        >
                          <span className="text-muted-foreground font-mono shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-foreground break-words leading-relaxed">
                            {displayText(warning)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground italic">
                      Không có cảnh báo nguồn bổ sung nào được ghi nhận.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* D. Data Reconciliation Table & Filters */}
            <div className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {/* Filter pills */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      categoryFilter === "all"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Tất cả ({auditData.metrics.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("cashflow")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      categoryFilter === "cashflow"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {isAllTime ? "Dòng tiền lũy kế" : "Dòng tiền phát sinh"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("snapshot")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      categoryFilter === "snapshot"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Trạng thái hiện tại
                  </button>
                  {unverifiedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setCategoryFilter("unverified")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        categoryFilter === "unverified"
                          ? "bg-amber-600 text-white"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20"
                      }`}
                    >
                      Cần xác minh ({unverifiedCount})
                    </button>
                  )}
                </div>

                {/* Search box */}
                <div className="relative w-full sm:w-48">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm chỉ tiêu..."
                    className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Table */}
              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 font-semibold text-muted-foreground">
                        <th className="py-2.5 px-3">Hạng mục</th>
                        <th className="py-2.5 px-3">Giá trị hệ thống</th>
                        <th className="py-2.5 px-3">Giá trị nguồn đối chiếu</th>
                        <th className="py-2.5 px-3">Chênh lệch</th>
                        <th className="py-2.5 px-3 text-center">Trạng thái</th>
                        <th className="py-2.5 px-3 text-right">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredMetrics.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-muted-foreground italic">
                            Không tìm thấy chỉ tiêu nào phù hợp với điều kiện lọc.
                          </td>
                        </tr>
                      ) : (
                        filteredMetrics.map((item) => {
                          const isExpanded = !!expandedRows[item.id];

                          return (
                            <MetricTableRow
                              key={item.id}
                              metric={item}
                              period={currentPeriod}
                              isExpanded={isExpanded}
                              isAllTime={isAllTime}
                              onToggle={() => toggleRow(item.id)}
                            />
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* E. Raw JSON & Diagnostics (Collapsible) */}
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <button
                type="button"
                onClick={() => setRawJsonOpen(!rawJsonOpen)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors"
              >
                <span>Dữ liệu đối soát gốc từ hệ thống (JSON)</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    rawJsonOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {rawJsonOpen && (
                <div className="border-t border-border/60 bg-muted/30 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Bản ghi phản hồi gốc từ hệ thống đối soát (Thời điểm: {formatDate(auditData.asOf)})
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 px-2 text-[11px]"
                      onClick={handleCopyRaw}
                    >
                      {copiedRaw ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" />
                          Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Sao chép JSON
                        </>
                      )}
                    </Button>
                  </div>
                  <pre className="max-h-60 overflow-auto rounded bg-background p-3 text-[11px] font-mono leading-relaxed text-muted-foreground border border-border/50">
                    {JSON.stringify(
                      {
                        asOf: auditData.asOf,
                        period: currentPeriod,
                        sections: auditData.sections,
                        operations: auditData.operations,
                        applications: auditData.applications,
                        cashflow: auditData.cashflow,
                        lifecycle: auditData.lifecycle,
                        fees: auditData.fees,
                        risk: auditData.risk,
                        aiRisk: auditData.aiRisk,
                        activity: auditData.activity,
                      },
                      null,
                      2,
                    )}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    );
  }

function MetricTableRow({
  metric,
  period,
  isExpanded,
  isAllTime,
  onToggle,
}: {
  metric: Metric;
  period: Period;
  isExpanded: boolean;
  isAllTime: boolean;
  onToggle: () => void;
}) {
  const label = metricLabels[metric.id] ?? metric.label ?? metric.id;
  const valueDisplay =
    metric.value == null ? (
      <span className="text-amber-600 dark:text-amber-400 font-medium">Chưa xác minh</span>
    ) : metric.unit === "count" ? (
      <span className="font-semibold text-foreground">{metric.value}</span>
    ) : (
      <span className="font-semibold text-foreground">{formatMoney(metric.value)}</span>
    );

  const state = metricState(metric);
  const friendlySrc = friendlySource(metric.source);
  const scopeBadge = getMetricScopeBadge(metric.timeBasis, isAllTime);

  return (
    <>
      <tr
        onClick={onToggle}
        className={`group cursor-pointer transition-colors hover:bg-muted/50 ${
          isExpanded ? "bg-muted/30" : ""
        }`}
      >
        {/* Column 1: Hạng mục (Chỉ hiển thị tên tiếng Việt rõ ràng, ẩn mã kỹ thuật) */}
        <td className="py-2.5 px-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-foreground">{label}</span>
            <span
              title={scopeBadge.fullLabel}
              className={`inline-block whitespace-nowrap shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium leading-none ${
                scopeBadge.isPeriod
                  ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                  : "bg-purple-500/10 text-purple-600 dark:text-purple-400"
              }`}
            >
              {scopeBadge.label}
            </span>
          </div>
        </td>

        {/* Column 2: Giá trị hệ thống */}
        <td className="py-2.5 px-3 whitespace-nowrap">{valueDisplay}</td>

        {/* Column 3: Giá trị nguồn đối chiếu (Hiển thị tên nguồn thân thiện) */}
        <td className="py-2.5 px-3 whitespace-nowrap">
          {state === "available" && metric.value != null ? (
            <div>
              <div className="font-semibold text-foreground">
                {metric.unit === "count" ? metric.value : formatMoney(metric.value)}
              </div>
              <div
                className="text-[11px] text-muted-foreground truncate max-w-[200px]"
                title={friendlySrc}
              >
                {friendlySrc}
              </div>
            </div>
          ) : (
            <div>
              <span className="text-muted-foreground italic">Chưa có nguồn xác minh</span>
              {metric.source && (
                <div
                  className="text-[11px] text-muted-foreground truncate max-w-[200px]"
                  title={friendlySrc}
                >
                  {friendlySrc}
                </div>
              )}
            </div>
          )}
        </td>

        {/* Column 4: Chênh lệch */}
        <td className="py-2.5 px-3 whitespace-nowrap">
          {state === "available" && metric.value != null ? (
            <span className="font-medium text-emerald-600 dark:text-emerald-400">
              0 đ (Khớp)
            </span>
          ) : state === "stale" ? (
            <span className="font-medium text-rose-600 dark:text-rose-400">
              Cần cập nhật
            </span>
          ) : (
            <span className="font-medium text-amber-600 dark:text-amber-400">
              Chưa xác minh
            </span>
          )}
        </td>

        {/* Column 5: Trạng thái */}
        <td className="py-2.5 px-3 text-center whitespace-nowrap">
          <MetricStatusBadge metric={metric} />
        </td>

        {/* Column 6: Chi tiết */}
        <td className="py-2.5 px-3 text-right">
          <button
            type="button"
            aria-label={isExpanded ? "Thu gọn chi tiết" : "Xem chi tiết"}
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-muted text-muted-foreground group-hover:text-foreground transition-colors"
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </td>
      </tr>

      {/* Expanded Row Detail */}
      {isExpanded && (
        <tr className="bg-muted/20 border-b border-border/80">
          <td colSpan={6} className="p-3.5">
            <MetricAuditDetailBox
              metric={metric}
              period={period}
              isAllTime={isAllTime}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function MetricStatusBadge({ metric }: { metric: Metric }) {
  const state = metricState(metric);
  if (state === "available") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        Đã khớp
      </span>
    );
  }
  if (state === "stale") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
        <Clock3 className="h-3 w-3 shrink-0" />
        Cần cập nhật
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      Chưa xác minh
    </span>
  );
}

function AuditField({
  label,
  value,
  isCode = false,
  fullWidth = false,
}: {
  label: string;
  value?: string | null;
  isCode?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <div className={fullWidth ? "sm:col-span-2" : ""}>
      <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-foreground">
        {value == null || value === "" ? (
          <span className="text-muted-foreground italic">Chưa có thông tin</span>
        ) : isCode ? (
          <code className="rounded bg-muted px-1.5 py-0.2 font-mono text-[11px]">
            {value}
          </code>
        ) : (
          displayText(value)
        )}
      </dd>
    </div>
  );
}
