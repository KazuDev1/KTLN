"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Cell, Pie, PieChart } from "recharts";
import { AlertTriangle, FileSearch2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { loanStatusLabel } from "@/lib/business-format";
import { getLoanStatusGroup, LOAN_STATUS_GROUP_OPTIONS } from "@/features/loans/loan-status-group";
import { analyticsChartColors } from "./analytics-chart";
import type { Overview } from "./analytics-api";

type StatusRow = Overview["lifecycle"][number];

function statusHref(group: string) {
  const params = new URLSearchParams({ statusGroup: group, reviewScope: "ALL" });
  return `/loans?${params.toString()}`;
}

export function LoanStatusCard({
  rows,
  unavailable = false,
}: {
  rows: StatusRow[];
  unavailable?: boolean;
}) {
  const t = useTranslations("loan-review");
  const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);

  const chartRows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const key = getLoanStatusGroup(row._id) ?? row._id;
      counts.set(key, (counts.get(key) ?? 0) + Number(row.count || 0));
    }
    const keys = new Set<string>([...LOAN_STATUS_GROUP_OPTIONS, ...counts.keys()]);
    return [...keys].map((key, index) => {
      const localizedGroup = t.has(`statusGroup.${key}`);
      return {
        key,
        label: localizedGroup ? t(`statusGroup.${key}`) : loanStatusLabel(key),
        href: localizedGroup ? statusHref(key) : "/loans",
        value: counts.get(key) ?? 0,
        color: analyticsChartColors[index % analyticsChartColors.length],
      };
    }).filter((row) => row.value > 0);
  }, [rows, t]);

  const chartConfig = useMemo<ChartConfig>(() => {
    const config: ChartConfig = {};
    chartRows.forEach((row) => {
      config[row.key] = {
        label: row.label,
        color: row.color,
      };
    });
    return config;
  }, [chartRows]);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Tình trạng hồ sơ vay</CardTitle>
        <CardDescription>
          Phân bổ theo trạng thái hiện tại trong hệ thống, không phụ thuộc kỳ ngày đã chọn.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        {unavailable ? (
          <div
            role="alert"
            className="flex min-h-56 flex-col items-center justify-center rounded-lg border border-dashed border-destructive/25 bg-destructive/[0.02] p-5 text-center"
          >
            <AlertTriangle className="mb-2 size-7 text-amber-500" />
            <p className="text-sm font-semibold text-foreground">
              Chưa tải được tình trạng hồ sơ vay
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Dữ liệu trạng thái hiện tại chưa khả dụng. Hãy thử làm mới Dashboard.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div
            role="status"
            className="flex min-h-56 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/15 p-5 text-center"
          >
            <FileSearch2 className="mb-2 size-7 text-muted-foreground/60" />
            <p className="text-sm font-semibold text-foreground">Chưa có hồ sơ vay</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Tổng số hồ sơ hiện tại:{" "}
              <span className="font-semibold tabular-nums">0</span>
            </p>
          </div>
        ) : (
          <div className="grid min-h-56 gap-4 sm:grid-cols-[minmax(160px,0.8fr)_minmax(0,1.2fr)] sm:items-center">
            <div className="relative mx-auto h-52 w-full max-w-[220px]">
              {total > 0 ? (
                <>
                  <ChartContainer
                    config={chartConfig}
                    className="aspect-auto h-full w-full"
                  >
                    <PieChart>
                      <Pie
                        data={chartRows}
                        dataKey="value"
                        nameKey="key"
                        innerRadius="66%"
                        outerRadius="88%"
                        paddingAngle={chartRows.length > 1 ? 2 : 0}
                        stroke="var(--card)"
                        strokeWidth={2}
                        isAnimationActive={false}
                      >
                        {chartRows.map((row) => (
                          <Cell key={row.key} fill={row.color} />
                        ))}
                      </Pie>
                      <ChartTooltip
                        content={
                          <ChartTooltipContent
                            hideLabel
                            nameKey="key"
                            formatter={(value, _name, item) => (
                              <div className="flex w-full items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-muted-foreground">
                                  <span
                                    className="size-2 shrink-0 rounded-[2px]"
                                    style={{ backgroundColor: item.payload?.color }}
                                  />
                                  {String(item.payload?.label ?? "")}
                                </span>
                                <span className="font-mono font-medium text-foreground tabular-nums">
                                  {Number(value).toLocaleString("vi-VN")} hồ sơ
                                </span>
                              </div>
                            )}
                          />
                        }
                      />
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold tabular-nums text-foreground">
                      {total.toLocaleString("vi-VN")}
                    </span>
                    <span className="text-xs text-muted-foreground">hồ sơ vay</span>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-full border-[14px] border-muted/70">
                  <span className="text-2xl font-bold tabular-nums text-foreground">0</span>
                  <span className="text-xs text-muted-foreground">hồ sơ vay</span>
                </div>
              )}
            </div>

            <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
              {chartRows.map((row) => {
                const count = row.value;
                const percentage = total > 0 ? (count / total) * 100 : 0;
                return (
                  <li key={row.key}>
                    <Link
                      href={row.href}
                      className="group flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`${row.label}: ${count} hồ sơ, ${percentage.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} phần trăm. Mở danh sách hồ sơ.`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: row.color,
                          }}
                        />
                        <span className="truncate text-foreground group-hover:text-primary">
                          {row.label}
                        </span>
                      </span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="font-semibold text-foreground">
                          {count.toLocaleString("vi-VN")}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {percentage.toLocaleString("vi-VN", {
                            maximumFractionDigits: 1,
                          })}
                          %
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
