"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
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

function formatNumber(value: number, locale: string): string {
  return Math.max(0, Math.round(value)).toLocaleString(
    locale === "en" ? "en-US" : "vi-VN",
  );
}

function formatDateTime(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale === "en" ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const KNOWN_TASKS = new Set([
  "general",
  "loan_recommendation",
  "staff_chatbot",
  "connection_test",
  "prompt_preview",
]);

export function AiUsageLogsView({ usage }: { usage: AiUsageAnalyticsData }) {
  const t = useTranslations("settings.aiCenter.usage");
  const locale = useLocale();
  const intlLocale = locale === "en" ? "en-US" : "vi-VN";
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
              <span>{t("cards.totalRequests")}</span>
              <Activity className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(s.totalRequests, locale)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {t("cards.todaySummary", {
              today: formatNumber(s.todayRequests, locale),
              success: formatNumber(s.successCount, locale),
            })}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{t("cards.successRate")}</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {s.successRate.toLocaleString(intlLocale)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {t("cards.errorRateSummary", {
              rate: s.errorRate.toLocaleString(intlLocale),
              count: formatNumber(s.errorCount, locale),
            })}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{t("cards.avgLatency")}</span>
              <Clock3 className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {t("cards.latencyUnit", {
                ms: formatNumber(s.avgLatencyMs, locale),
              })}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground">
            {t("cards.lastCalled", {
              time: formatDateTime(s.lastUsedAt, locale),
            })}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4 pb-0">
            <CardDescription className="flex items-center justify-between text-xs font-medium">
              <span>{t("cards.apiTokens")}</span>
              <Coins className="h-4 w-4 text-primary" />
            </CardDescription>
            <CardTitle className="text-2xl font-bold tracking-tight tabular-nums">
              {formatNumber(s.totalTokens, locale)}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pt-0 text-xs text-muted-foreground tabular-nums">
            {t("cards.tokensSplit", {
              prompt: formatNumber(s.promptTokens, locale),
              completion: formatNumber(s.completionTokens, locale),
            })}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 @3xl/ai:grid-cols-12">
        <div className="min-w-0 @3xl/ai:col-span-7">
          <AnalyticsChart
            title={t("charts.dailyTitle")}
            description={t("charts.dailyDescription")}
            rows={dailyChartRows}
            label="date"
            series={[
              { key: "requests", name: t("charts.seriesRequests") },
              { key: "totalTokens", name: t("charts.seriesTokens") },
            ]}
            emptyMessage={t("charts.dailyEmpty")}
            zeroValuesAreEmpty
          />
        </div>
        <div className="min-w-0 @3xl/ai:col-span-5">
          <AnalyticsChart
            title={t("charts.providerTitle")}
            description={t("charts.providerDescription")}
            rows={providerChartRows}
            label="label"
            series={[{ key: "requests", name: t("charts.providerSeriesRequests") }]}
            allowPie
            emptyMessage={t("charts.providerEmpty")}
            zeroValuesAreEmpty
          />
        </div>
      </div>

      <SettingsSection
        title={t("byModel.title")}
        description={t("byModel.description")}
        contentClassName="pt-4 pb-4"
      >
        {usage.byModel.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            {t("byModel.empty")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">{t("byModel.colModel")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colRequests")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colSuccess")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colErrors")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colLatency")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colTokens")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("byModel.colLastUsed")}</th>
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
                      {formatNumber(row.requests, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatNumber(row.successCount, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-destructive">
                      {formatNumber(row.errorCount, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {t("cards.latencyUnit", {
                        ms: formatNumber(row.avgLatencyMs, locale),
                      })}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {formatNumber(row.promptTokens, locale)} /{" "}
                      {formatNumber(row.completionTokens, locale)} /{" "}
                      <span className="font-semibold text-foreground">
                        {formatNumber(row.totalTokens, locale)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(row.lastUsedAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SettingsSection>

      <SettingsSection
        title={t("logs.title")}
        description={t("logs.description")}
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
              {t("logs.recentButton", { count: usage.recentLogs.length })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={logMode === "errors" ? "destructive" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setLogMode("errors")}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {t("logs.errorsButton", { count: usage.errorLogs.length })}
            </Button>
          </div>
        }
        contentClassName="pt-4 pb-4"
      >
        {visibleLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            {logMode === "errors" ? t("logs.emptyErrors") : t("logs.emptyAll")}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colTime")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colTask")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colModel")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colCredential")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colResult")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("logs.colLatency")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("logs.colTokens")}</th>
                  <th className="px-3 py-2.5 font-medium">{t("logs.colDetail")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 bg-card">
                {visibleLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(log.createdAt, locale)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {KNOWN_TASKS.has(log.taskKey)
                        ? t(`tasks.${log.taskKey}` as `tasks.${string}`)
                        : log.taskKey}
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
                          {t("logs.okBadge")} {log.httpStatus ? `(${log.httpStatus})` : ""}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-destructive/35 bg-destructive/10 text-[10px] text-destructive"
                        >
                          {log.errorCategory || t("logs.errorFallback")}
                          {log.httpStatus ? ` · ${log.httpStatus}` : ""}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums text-muted-foreground">
                      {t("cards.latencyUnit", {
                        ms: formatNumber(log.latencyMs, locale),
                      })}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                      {log.tokenUsageAvailable === false
                        ? "—"
                        : formatNumber(log.totalTokens ?? 0, locale)}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2 text-muted-foreground" title={log.errorMessage ?? ""}>
                      {log.errorMessage || t("logs.successDetail")}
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
