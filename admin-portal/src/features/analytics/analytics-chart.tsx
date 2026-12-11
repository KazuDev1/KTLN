"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  AreaChart as AreaIcon,
  BarChart3,
  LineChart as LineIcon,
  PieChart as PieIcon,
} from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/business-format";
import { cn } from "@/lib/utils";
import type { Point } from "./analytics-api";
import { chartDataState } from "./dashboard-model";

export const analyticsChartColors = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

export function AnalyticsChart({
  title,
  description,
  rows,
  label,
  series,
  monetary = false,
  unavailable = false,
  allowPie = false,
  emptyMessage = "Không có dữ liệu để hiển thị.",
  errorMessage = "Không thể tải dữ liệu cho biểu đồ này.",
  zeroValuesAreEmpty = false,
}: {
  title: string;
  description?: string;
  rows: Point[];
  label: string;
  series: { key: string; name: string }[];
  monetary?: boolean;
  unavailable?: boolean;
  allowPie?: boolean;
  emptyMessage?: string;
  errorMessage?: string;
  zeroValuesAreEmpty?: boolean;
}) {
  const gradientPrefix = useId().replace(/:/g, "");
  const [chartType, setChartType] = useState<"bar" | "line" | "area" | "pie">(
    allowPie ? "pie" : "bar",
  );

  const chartRows = useMemo(
    () =>
      rows.map((row) => ({
        ...Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            key === label ? value : Number(value),
          ]),
        ),
        __exact: row,
      })),
    [rows, label],
  );

  const pieData = useMemo(
    () =>
      allowPie
        ? rows
            .map((row, index) => {
              const name = String(row[label]);
              const key = `slice_${index}`;
              return {
                key,
                name,
                value: Number(row[series[0]?.key ?? "count"] || 0),
                fill: analyticsChartColors[index % analyticsChartColors.length],
              };
            })
            .filter((item) => item.value > 0)
        : [],
    [allowPie, rows, label, series],
  );

  const totalPieValue = useMemo(
    () => pieData.reduce((total, item) => total + item.value, 0),
    [pieData],
  );

  const chartConfig = useMemo<ChartConfig>(() => {
    if (chartType === "pie" && allowPie) {
      const config: ChartConfig = {};
      pieData.forEach((item) => {
        config[item.key] = {
          label: item.name,
          color: item.fill,
        };
      });
      return config;
    }

    const config: ChartConfig = {};
    series.forEach((item, index) => {
      config[item.key] = {
        label: item.name,
        color: analyticsChartColors[index % analyticsChartColors.length],
      };
    });
    return config;
  }, [chartType, allowPie, pieData, series]);

  const dataState = chartDataState(
    rows,
    series.map((item) => item.key),
    unavailable,
    zeroValuesAreEmpty,
  );
  const isUnavailable = dataState === "unavailable";
  const isEmpty = dataState === "empty";

  function formatAxis(value: unknown) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    if (!monetary) return number.toLocaleString("vi-VN");
    const absolute = Math.abs(number);
    const [divisor, suffix] =
      absolute >= 1_000_000_000
        ? [1_000_000_000, "tỷ ₫"]
        : absolute >= 1_000_000
          ? [1_000_000, "tr ₫"]
          : absolute >= 1_000
            ? [1_000, "nghìn ₫"]
            : [1, "₫"];
    return `${(number / divisor).toLocaleString("vi-VN", {
      maximumFractionDigits: 1,
    })} ${suffix}`;
  }

  function formatXTick(value: unknown) {
    if (label !== "date" || typeof value !== "string") return String(value ?? "");
    const parsed = new Date(`${value}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
    });
  }

  function formatTooltipHeader(value: unknown) {
    if (label !== "date" || typeof value !== "string") return String(value ?? "");
    const parsed = new Date(`${value}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  const availableTypes = allowPie
    ? ([
        { type: "bar", icon: BarChart3, label: "Cột" },
        { type: "pie", icon: PieIcon, label: "Tròn" },
      ] as const)
    : ([
        { type: "bar", icon: BarChart3, label: "Cột" },
        { type: "area", icon: AreaIcon, label: "Vùng" },
        { type: "line", icon: LineIcon, label: "Đường" },
      ] as const);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex-wrap gap-y-2 pb-3">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        {description ? (
          <CardDescription className="text-xs leading-5">
            {description}
          </CardDescription>
        ) : null}
        {!isUnavailable && !isEmpty ? (
          <CardAction>
            <div
              role="group"
              aria-label={`Chọn loại biểu đồ: ${title}`}
              className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5"
            >
              {availableTypes.map((item) => {
                const Icon = item.icon;
                const isActive = chartType === item.type;
                return (
                  <Button
                    key={item.type}
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setChartType(item.type)}
                    className={cn(
                      "h-7 gap-1.5 rounded-md px-2 text-xs font-medium",
                      isActive
                        ? "bg-background text-foreground shadow-xs hover:bg-background"
                        : "text-muted-foreground hover:bg-transparent hover:text-foreground",
                    )}
                    title={`Xem dạng biểu đồ ${item.label}`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{item.label}</span>
                  </Button>
                );
              })}
            </div>
          </CardAction>
        ) : null}
      </CardHeader>

      <CardContent className="pt-0">
        {isUnavailable ? (
          <div
            role="alert"
            className="flex min-h-56 w-full flex-col items-center justify-center rounded-lg border border-dashed border-destructive/25 bg-destructive/[0.02] p-4 text-center text-xs text-muted-foreground"
          >
            <span className="font-semibold text-foreground">
              Dữ liệu tạm thời không khả dụng
            </span>
            <p className="mt-1">{errorMessage}</p>
          </div>
        ) : !isEmpty ? (
          <div className="w-full" role="img" aria-label={title}>
            <ChartContainer config={chartConfig} className="aspect-auto h-52 w-full sm:h-60">
              {chartType === "bar" ? (
                <BarChart
                  data={chartRows}
                  margin={{ top: 8, right: 8, left: -4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey={label}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={20}
                    tickFormatter={formatXTick}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <ChartTooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                    content={
                      <ChartTooltipContent
                        labelFormatter={formatTooltipHeader}
                        formatter={(value, name, item) => {
                          const key = String(item.dataKey ?? name);
                          const labelText = chartConfig[key]?.label ?? String(name);
                          const exactMap = item.payload?.__exact as
                            | Record<string, unknown>
                            | undefined;
                          const raw = exactMap?.[key];
                          const formatted = monetary
                            ? formatMoney(String(raw ?? value), "VNĐ")
                            : Number(value).toLocaleString("vi-VN");

                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                <span
                                  className="size-2 shrink-0 rounded-[2px]"
                                  style={{ backgroundColor: item.color }}
                                />
                                {labelText}
                              </span>
                              <span className="font-mono font-medium text-foreground tabular-nums">
                                {formatted}
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {series.map((item) => (
                    <Bar
                      key={item.key}
                      dataKey={item.key}
                      fill={`var(--color-${item.key})`}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              ) : chartType === "area" ? (
                <AreaChart
                  data={chartRows}
                  margin={{ top: 8, right: 8, left: -4, bottom: 0 }}
                >
                  <defs>
                    {series.map((item) => (
                      <linearGradient
                        key={item.key}
                        id={`${gradientPrefix}-${item.key}`}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={`var(--color-${item.key})`}
                          stopOpacity={0.28}
                        />
                        <stop
                          offset="95%"
                          stopColor={`var(--color-${item.key})`}
                          stopOpacity={0.02}
                        />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey={label}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={20}
                    tickFormatter={formatXTick}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        indicator="dot"
                        labelFormatter={formatTooltipHeader}
                        formatter={(value, name, item) => {
                          const key = String(item.dataKey ?? name);
                          const labelText = chartConfig[key]?.label ?? String(name);
                          const exactMap = item.payload?.__exact as
                            | Record<string, unknown>
                            | undefined;
                          const raw = exactMap?.[key];
                          const formatted = monetary
                            ? formatMoney(String(raw ?? value), "VNĐ")
                            : Number(value).toLocaleString("vi-VN");

                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                <span
                                  className="size-2 shrink-0 rounded-[2px]"
                                  style={{ backgroundColor: item.color }}
                                />
                                {labelText}
                              </span>
                              <span className="font-mono font-medium text-foreground tabular-nums">
                                {formatted}
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {series.map((item) => (
                    <Area
                      key={item.key}
                      type="monotone"
                      dataKey={item.key}
                      stroke={`var(--color-${item.key})`}
                      strokeWidth={2}
                      fill={`url(#${gradientPrefix}-${item.key})`}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              ) : chartType === "line" ? (
                <LineChart
                  data={chartRows}
                  margin={{ top: 8, right: 8, left: -4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 4" vertical={false} />
                  <XAxis
                    dataKey={label}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    minTickGap={20}
                    tickFormatter={formatXTick}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={58}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        labelFormatter={formatTooltipHeader}
                        formatter={(value, name, item) => {
                          const key = String(item.dataKey ?? name);
                          const labelText = chartConfig[key]?.label ?? String(name);
                          const exactMap = item.payload?.__exact as
                            | Record<string, unknown>
                            | undefined;
                          const raw = exactMap?.[key];
                          const formatted = monetary
                            ? formatMoney(String(raw ?? value), "VNĐ")
                            : Number(value).toLocaleString("vi-VN");

                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                <span
                                  className="size-2 shrink-0 rounded-[2px]"
                                  style={{ backgroundColor: item.color }}
                                />
                                {labelText}
                              </span>
                              <span className="font-mono font-medium text-foreground tabular-nums">
                                {formatted}
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <ChartLegend content={<ChartLegendContent />} />
                  {series.map((item) => (
                    <Line
                      key={item.key}
                      type="monotone"
                      dataKey={item.key}
                      stroke={`var(--color-${item.key})`}
                      strokeWidth={2.25}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              ) : (
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        hideLabel
                        nameKey="key"
                        formatter={(value, _name, item) => {
                          const count = Number(value);
                          const percentage = totalPieValue
                            ? (count / totalPieValue) * 100
                            : 0;
                          const sliceKey = String(item.payload?.key ?? "");
                          const labelText =
                            chartConfig[sliceKey]?.label ??
                            String(item.payload?.name ?? "");

                          return (
                            <div className="flex w-full items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 text-muted-foreground">
                                <span
                                  className="size-2 shrink-0 rounded-[2px]"
                                  style={{ backgroundColor: item.payload?.fill }}
                                />
                                {labelText}
                              </span>
                              <span className="font-mono font-medium text-foreground tabular-nums">
                                {count.toLocaleString("vi-VN")} khoản (
                                {percentage.toLocaleString("vi-VN", {
                                  maximumFractionDigits: 1,
                                })}
                                %)
                              </span>
                            </div>
                          );
                        }}
                      />
                    }
                  />
                  <ChartLegend
                    content={
                      <ChartLegendContent nameKey="key" className="flex-wrap gap-y-1" />
                    }
                  />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="key"
                    cx="50%"
                    cy="48%"
                    innerRadius={56}
                    outerRadius={86}
                    paddingAngle={pieData.length > 1 ? 3 : 0}
                    stroke="var(--card)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              )}
            </ChartContainer>
          </div>
        ) : (
          <div className="flex min-h-56 items-center justify-center rounded-lg border border-dashed border-border px-4 text-center text-xs text-muted-foreground">
            {emptyMessage}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
