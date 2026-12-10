"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  Coins,
  Cpu,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AnalyticsChart } from "@/features/analytics/analytics-chart";
import type { Point } from "@/features/analytics/analytics-api";
import { useAuth } from "@/features/auth/auth-context";
import type { ApiError } from "@/services/api-client";
import {
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import {
  formatGeminiModelName,
  getSettingsSection,
  type AiAssistantApiKeyItem,
  type AiAssistantSettingsValue,
  type AiUsageModelItem,
  type AiUsageSummary,
} from "../services/settings-api";

const EMPTY_USAGE_SUMMARY: AiUsageSummary = {
  usageDate: "",
  todayRequests: 0,
  todayPromptTokens: 0,
  todayCandidatesTokens: 0,
  todayTokens: 0,
  totalRequests: 0,
  totalPromptTokens: 0,
  totalCandidatesTokens: 0,
  totalTokens: 0,
  lastUsedAt: null,
  modelStats: [],
  dailyStats: [],
};

function formatNumber(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString("vi-VN");
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getKeyStatusLabel(item: AiAssistantApiKeyItem) {
  if (!item.enabled) {
    return (
      <Badge variant="secondary" className="text-[11px]">
        Đang tắt
      </Badge>
    );
  }
  switch (item.runtimeStatus) {
    case "OK":
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
        >
          Hoạt động tốt
        </Badge>
      );
    case "QUOTA_EXCEEDED":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Hết quota
        </Badge>
      );
    case "INVALID":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[11px] text-destructive"
        >
          Key lỗi
        </Badge>
      );
    case "TIMEOUT":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Timeout
        </Badge>
      );
    case "ERROR":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[11px] text-destructive"
        >
          Lỗi kết nối
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[11px]">
          Sẵn sàng
        </Badge>
      );
  }
}

export function AiUsageSection({
  onOpenAssistant,
}: {
  onOpenAssistant?: () => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();

  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AiAssistantSettingsValue | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, "ai-assistant")
      .then((response) => {
        if (cancelled) return;
        setData(response.value as unknown as AiAssistantSettingsValue);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) {
          setError(caught.message || t("aiUsage.loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, loadAttempt, t]);

  const summary = data?.usageSummary ?? EMPTY_USAGE_SUMMARY;
  const activeModel = data?.model;

  const modelRows = useMemo<AiUsageModelItem[]>(() => {
    const existing = [...summary.modelStats];
    if (activeModel && !existing.some((item) => item.model === activeModel)) {
      existing.push({
        model: activeModel,
        todayRequests: 0,
        todayPromptTokens: 0,
        todayCandidatesTokens: 0,
        todayTokens: 0,
        totalRequests: 0,
        totalPromptTokens: 0,
        totalCandidatesTokens: 0,
        totalTokens: 0,
        lastUsedAt: null,
      });
    }
    return existing.sort(
      (a, b) =>
        b.totalTokens - a.totalTokens ||
        b.totalRequests - a.totalRequests ||
        a.model.localeCompare(b.model),
    );
  }, [activeModel, summary.modelStats]);

  const dailyChartRows = useMemo<Point[]>(
    () =>
      summary.dailyStats.map((entry) => ({
        date: entry.date,
        totalTokens: entry.totalTokens,
        promptTokens: entry.promptTokens,
        candidatesTokens: entry.candidatesTokens,
      })),
    [summary.dailyStats],
  );

  const modelChartRows = useMemo<Point[]>(
    () =>
      modelRows
        .filter((entry) => entry.totalTokens > 0)
        .map((entry) => ({
          label: formatGeminiModelName(entry.model),
          totalTokens: entry.totalTokens,
        })),
    [modelRows],
  );

  const sortedKeys = useMemo(() => {
    const list = data?.apiKeys ?? [];
    return list
      .map((item, idx) => ({ item, priority: idx + 1 }))
      .sort(
        (a, b) =>
          (b.item.totalTokens ?? 0) - (a.item.totalTokens ?? 0) ||
          (b.item.totalRequests ?? 0) - (a.item.totalRequests ?? 0) ||
          a.priority - b.priority,
      );
  }, [data?.apiKeys]);

  const keyPoolTotals = useMemo(() => {
    const list = data?.apiKeys ?? [];
    return list.reduce(
      (acc, item) => ({
        requests: acc.requests + (item.totalRequests ?? 0),
        tokens: acc.tokens + (item.totalTokens ?? 0),
      }),
      { requests: 0, tokens: 0 },
    );
  }, [data?.apiKeys]);

  if (loading && !data) {
    return <SettingsLoadingSkeleton rows={5} />;
  }

  if (!data) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t("aiUsage.title")}</AlertTitle>
        <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <span>{error || t("aiUsage.loadError")}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const activeKeyCount = data.apiKeys.filter((item) => item.enabled).length;
  const usedModelCount = summary.modelStats.filter(
    (item) => item.totalRequests > 0 || item.totalTokens > 0,
  ).length;
  const avgTokensPerRequest =
    summary.totalRequests > 0
      ? Math.round(summary.totalTokens / summary.totalRequests)
      : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              {t("aiUsage.title")}
            </h2>
            <Badge
              variant="outline"
              className={
                data.enabled
                  ? "border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
                  : "text-[11px] text-muted-foreground"
              }
            >
              {data.enabled ? "Trợ lý AI đang bật" : "Trợ lý AI đang tắt"}
            </Badge>
            {summary.lastUsedAt ? (
              <span className="text-xs text-muted-foreground">
                Gọi gần nhất: {formatDateTime(summary.lastUsedAt)}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {t("aiUsage.description")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAssistant ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenAssistant}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Cấu hình API Key
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setLoadAttempt((attempt) => attempt + 1);
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Tổng token đã tiêu thụ</span>
              <Coins className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(summary.totalTokens)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {formatNumber(summary.totalRequests)} lượt · Input{" "}
            {formatNumber(summary.totalPromptTokens)} · Output{" "}
            {formatNumber(summary.totalCandidatesTokens)}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Token tiêu thụ hôm nay</span>
              <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(summary.todayTokens)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {formatNumber(summary.todayRequests)} lượt hôm nay · Input{" "}
            {formatNumber(summary.todayPromptTokens)} · Output{" "}
            {formatNumber(summary.todayCandidatesTokens)}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Trung bình / lượt gọi</span>
              <Bot className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(avgTokensPerRequest)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground">
            Model mặc định: {formatGeminiModelName(data.model)}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Model & API Key</span>
              <Cpu className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {usedModelCount} model
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {activeKeyCount} / {data.apiKeys.length} API key đang bật
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <AnalyticsChart
            title="Xu hướng tiêu thụ token theo ngày"
            description="Lưu tối đa 30 ngày gần nhất theo múi giờ Việt Nam (bao gồm cả lượt kiểm tra key, chạy thử prompt và khuyến nghị khoản vay)."
            rows={dailyChartRows}
            label="date"
            series={[
              { key: "totalTokens", name: "Tổng token" },
              { key: "promptTokens", name: "Đầu vào (Input)" },
              { key: "candidatesTokens", name: "Đầu ra (Output)" },
            ]}
            emptyMessage="Chưa phát sinh lượt gọi Gemini nào để hiển thị biểu đồ theo ngày."
            zeroValuesAreEmpty
          />
        </div>

        <div className="min-w-0 xl:col-span-5">
          <AnalyticsChart
            title="Tỷ trọng token theo từng Model"
            description="Phân bổ tổng số token tích lũy giữa các mô hình Gemini đã gọi."
            rows={modelChartRows}
            label="label"
            series={[{ key: "totalTokens", name: "Tổng token" }]}
            allowPie
            emptyMessage="Chưa có dữ liệu tiêu thụ token theo model."
            zeroValuesAreEmpty
          />
        </div>
      </div>

      <SettingsSection
        title="Chi tiết token theo từng Model Gemini"
        description="Thống kê tích lũy và trong ngày theo từng mô hình (giữ nguyên ngay cả khi xoay vòng hoặc xóa API key cũ)."
        contentClassName="pt-4 pb-4"
      >
        {modelRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            Chưa có dữ liệu sử dụng của model nào.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Model Gemini</th>
                  <th className="px-3 py-2.5 text-right font-medium">Hôm nay</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tổng lượt</th>
                  <th className="px-3 py-2.5 text-right font-medium">Đầu vào (Input)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Đầu ra (Output)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tổng token</th>
                  <th className="px-3 py-2.5 font-medium">Tỷ trọng</th>
                  <th className="px-3 py-2.5 text-right font-medium">Gọi gần nhất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-card">
                {modelRows.map((row) => {
                  const sharePercent =
                    summary.totalTokens > 0
                      ? Math.round((row.totalTokens / summary.totalTokens) * 1000) / 10
                      : 0;
                  const isActiveModel = row.model === data.model;
                  return (
                    <tr key={row.model} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">
                            {formatGeminiModelName(row.model)}
                          </span>
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {row.model}
                          </code>
                          {isActiveModel ? (
                            <Badge
                              variant="outline"
                              className="border-primary/35 bg-primary/10 text-[10px] text-primary"
                            >
                              Đang chọn
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {formatNumber(row.todayRequests)} lượt · {formatNumber(row.todayTokens)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-foreground">
                        {formatNumber(row.totalRequests)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {formatNumber(row.totalPromptTokens)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {formatNumber(row.totalCandidatesTokens)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                        {formatNumber(row.totalTokens)}
                      </td>
                      <td className="px-3 py-2.5 w-36">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary transition-[width]"
                              style={{ width: `${Math.min(100, Math.max(0, sharePercent))}%` }}
                            />
                          </div>
                          <span className="w-10 text-right tabular-nums text-muted-foreground">
                            {sharePercent.toLocaleString("vi-VN")}%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                        {formatDateTime(row.lastUsedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title="Mức tiêu thụ theo từng API Key hiện có"
        description="Xếp hạng mức dùng token trên các Google Gemini API key đang lưu trong hệ thống."
        contentClassName="pt-4 pb-4 space-y-3"
      >
        {sortedKeys.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            Chưa có API Key nào được lưu trong danh sách.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">API Key</th>
                  <th className="px-3 py-2.5 font-medium">Trạng thái</th>
                  <th className="px-3 py-2.5 text-right font-medium">Hôm nay</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tổng lượt</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tổng token</th>
                  <th className="px-3 py-2.5 font-medium">Tỷ trọng pool</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-card">
                {sortedKeys.map(({ item, priority }) => {
                  const tokens = item.totalTokens ?? 0;
                  const sharePercent =
                    keyPoolTotals.tokens > 0
                      ? Math.round((tokens / keyPoolTotals.tokens) * 1000) / 10
                      : 0;
                  return (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                            #{priority}
                          </span>
                          <span className="font-medium text-foreground">
                            {item.label}
                          </span>
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {item.maskedKey}
                          </code>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{getKeyStatusLabel(item)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {formatNumber(item.todayRequests ?? 0)} lượt ·{" "}
                        {formatNumber(item.todayTokens ?? 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-foreground">
                        {formatNumber(item.totalRequests ?? 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                        {formatNumber(tokens)}
                      </td>
                      <td className="px-3 py-2.5 w-36">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary transition-[width]"
                              style={{ width: `${Math.min(100, Math.max(0, sharePercent))}%` }}
                            />
                          </div>
                          <span className="w-10 text-right tabular-nums text-muted-foreground">
                            {sharePercent.toLocaleString("vi-VN")}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {summary.totalTokens > keyPoolTotals.tokens ? (
          <p className="text-xs text-muted-foreground">
            Chênh lệch {formatNumber(summary.totalTokens - keyPoolTotals.tokens)} token giữa tổng toàn hệ thống và danh sách key hiện tại đến từ các key đã xóa/xoay vòng trước đó, lượt test key chưa lưu hoặc key dự phòng `.env`.
          </p>
        ) : null}
      </SettingsSection>
    </div>
  );
}
