"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Coins,
  Cpu,
} from "lucide-react";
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
import { SettingsSection } from "../../components/settings-primitives";
import type { AiUsageAnalyticsData } from "../../services/ai-config-api";

function formatNumber(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString("vi-VN");
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const TASK_LABELS: Record<string, string> = {
  general: "Mặc định",
  loan_recommendation: "Khuyến nghị vay",
  staff_chatbot: "Chatbot AI",
  connection_test: "Test kết nối",
  prompt_preview: "Chạy thử prompt",
};

export function AiUsageLogsView({ usage }: { usage: AiUsageAnalyticsData }) {
  const [logMode, setLogMode] = useState<"all" | "errors">("all");
  const s = usage.summary;

  const dailyChartRows = useMemo<Point[]>(
    () =>
      usage.dailyStats.map((d) => ({
        date: d.date,
        requests: d.requests,
        totalTokens: d.totalTokens,
      })),
    [usage.dailyStats],
  );

  const providerChartRows = useMemo<Point[]>(
    () =>
      usage.byProvider
        .filter((p) => p.requests > 0)
        .map((p) => ({
          label: p.providerName,
          requests: p.requests,
        })),
    [usage.byProvider],
  );

  const visibleLogs = logMode === "errors" ? usage.errorLogs : usage.recentLogs;

  return (
    <div className="@container/ai space-y-4">
      <div className="grid gap-3 @md/ai:grid-cols-2 @3xl/ai:grid-cols-4">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Tổng số Request</span>
              <Activity className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(s.totalRequests)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            Hôm nay: {formatNumber(s.todayRequests)} lượt · Thành công {formatNumber(s.successCount)}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Tỷ lệ Thành công / Lỗi</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {s.successRate.toLocaleString("vi-VN")}%
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            Error rate: {s.errorRate.toLocaleString("vi-VN")}% ({formatNumber(s.errorCount)} lỗi)
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Độ trễ trung bình</span>
              <Clock3 className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(s.avgLatencyMs)} ms
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground">
            Lần gọi gần nhất: {formatDateTime(s.lastUsedAt)}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>Token thực tế từ API</span>
              <Coins className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(s.totalTokens)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            Input {formatNumber(s.promptTokens)} · Output {formatNumber(s.completionTokens)}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 @3xl/ai:grid-cols-12">
        <div className="min-w-0 @3xl/ai:col-span-7">
          <AnalyticsChart
            title="Xu hướng Request & Token theo ngày"
            description="Thống kê thực tế từ nhật ký thực thi đa nhà cung cấp (không ước tính giả định)."
            rows={dailyChartRows}
            label="date"
            series={[
              { key: "requests", name: "Lượt gọi (Requests)" },
              { key: "totalTokens", name: "Token ghi nhận" },
            ]}
            emptyMessage="Chưa phát sinh lượt gọi AI nào."
            zeroValuesAreEmpty
          />
        </div>
        <div className="min-w-0 @3xl/ai:col-span-5">
          <AnalyticsChart
            title="Phân bổ Request theo Provider"
            description="Tỷ trọng yêu cầu xử lý giữa Google Gemini, Cloudflare Workers AI và các provider khác."
            rows={providerChartRows}
            label="label"
            series={[{ key: "requests", name: "Số lượt gọi" }]}
            allowPie
            emptyMessage="Chưa có dữ liệu gọi theo provider."
            zeroValuesAreEmpty
          />
        </div>
      </div>

      <SettingsSection
        title="Thống kê theo Provider & Model"
        description="Hiệu năng, tỷ lệ lỗi và token thực tế API trả về theo từng mô hình."
        contentClassName="pt-4 pb-4"
      >
        {usage.byModel.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            Chưa có dữ liệu gọi model nào.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Provider / Model</th>
                  <th className="px-3 py-2.5 text-right font-medium">Requests</th>
                  <th className="px-3 py-2.5 text-right font-medium">Thành công</th>
                  <th className="px-3 py-2.5 text-right font-medium">Lỗi</th>
                  <th className="px-3 py-2.5 text-right font-medium">Latency TB</th>
                  <th className="px-3 py-2.5 text-right font-medium">Token (In / Out / Tổng)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Gọi gần nhất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-card">
                {usage.byModel.map((row) => (
                  <tr key={`${row.providerId}::${row.modelId}`} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {row.providerName}
                        </Badge>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                          {row.modelId}
                        </code>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium tabular-nums">
                      {formatNumber(row.requests)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatNumber(row.successCount)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-destructive">
                      {formatNumber(row.errorCount)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {formatNumber(row.avgLatencyMs)} ms
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatNumber(row.promptTokens)} / {formatNumber(row.completionTokens)} /{" "}
                      <span className="font-semibold text-foreground">
                        {formatNumber(row.totalTokens)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(row.lastUsedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title="Nhật ký thực thi & Lịch sử lỗi"
        description="Không lưu hay hiển thị API Key nguyên bản trong nhật ký."
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={logMode === "all" ? "default" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setLogMode("all")}
            >
              <Cpu className="h-3.5 w-3.5" />
              Gần đây ({usage.recentLogs.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={logMode === "errors" ? "destructive" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setLogMode("errors")}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Chỉ lỗi ({usage.errorLogs.length})
            </Button>
          </div>
        }
        contentClassName="pt-4 pb-4"
      >
        {visibleLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            {logMode === "errors"
              ? "Chưa ghi nhận lỗi thực thi AI nào."
              : "Chưa có nhật ký thực thi AI nào."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Thời gian</th>
                  <th className="px-3 py-2.5 font-medium">Nghiệp vụ</th>
                  <th className="px-3 py-2.5 font-medium">Provider / Model</th>
                  <th className="px-3 py-2.5 font-medium">Credential</th>
                  <th className="px-3 py-2.5 font-medium">Kết quả</th>
                  <th className="px-3 py-2.5 text-right font-medium">Latency</th>
                  <th className="px-3 py-2.5 text-right font-medium">Tokens</th>
                  <th className="px-3 py-2.5 font-medium">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-card">
                {visibleLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {TASK_LABELS[log.taskKey] ?? log.taskKey}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">
                          {log.providerName}
                        </span>
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                          {log.modelId}
                        </code>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {log.credentialLabel || "—"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {log.ok !== false && !log.errorCategory ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/35 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                        >
                          OK {log.httpStatus ? `(${log.httpStatus})` : ""}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-destructive/35 bg-destructive/10 text-[10px] text-destructive"
                        >
                          {log.errorCategory || "ERROR"}
                          {log.httpStatus ? ` · ${log.httpStatus}` : ""}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatNumber(log.latencyMs)} ms
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {log.tokenUsageAvailable === false
                        ? "—"
                        : formatNumber(log.totalTokens ?? 0)}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2 text-muted-foreground" title={log.errorMessage ?? ""}>
                      {log.errorMessage || "Thành công"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsSection>
    </div>
  );
}
