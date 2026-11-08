"use client";

import { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import { AreaChart as AreaIcon, BarChart3, LineChart as LineIcon, PieChart as PieIcon } from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import type { Point } from "./analytics-api";
import { formatMoney } from "@/lib/business-format";
import { chartDataState } from "./dashboard-model";
import { cn } from "@/lib/utils";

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
  const [chartType, setChartType] = useState<"bar" | "line" | "area" | "pie">(
    allowPie ? "pie" : "bar",
  );

  const chartRows = rows.map((row) => ({
    ...Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key === label ? value : Number(value),
      ]),
    ),
    __exact: row,
  }));

  const pieData = allowPie
    ? rows
        .map((row) => ({
          name: String(row[label]),
          value: Number(row[series[0]?.key ?? "count"] || 0),
        }))
        .filter((item) => item.value > 0)
    : [];
  const totalPieValue = pieData.reduce((total, item) => total + item.value, 0);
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
    <SectionCard
      title={title}
      description={description}
      className="min-w-0 rounded-[10px] border border-border/70 bg-card shadow-2xs"
      contentClassName="flex min-h-[248px] items-center justify-center pt-2"
      actions={
        !isUnavailable && !isEmpty ? (
          <div className="flex items-center gap-1 rounded-[6px] bg-muted/60 p-0.5">
            {availableTypes.map((item) => {
              const Icon = item.icon;
              const isActive = chartType === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => setChartType(item.type)}
                  className={cn(
                    "flex cursor-pointer items-center gap-1 rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors",
                    isActive
                      ? "bg-background font-semibold text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title={`Xem dạng biểu đồ ${item.label}`}
                >
                  <Icon className="h-3 w-3" />
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </div>
        ) : undefined
      }
    >
      {isUnavailable ? (
          <div
            role="alert"
            className="flex min-h-44 w-full flex-col items-center justify-center rounded-[8px] border border-dashed border-destructive/25 bg-destructive/[0.02] p-4 text-center text-xs text-muted-foreground"
          >
            <span className="font-semibold text-foreground">Dữ liệu tạm thời không khả dụng</span>
            <p className="mt-1">{errorMessage}</p>
          </div>
      ) : !isEmpty ? (
          <div className="h-60 w-full" role="img" aria-label={title}>
            <ResponsiveContainer width="100%" height="100%">
              {chartType === "bar" ? (
                <BarChart
                  data={chartRows}
                  margin={{ top: 12, right: 12, left: -4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/40"
                  />
                  <XAxis
                    dataKey={label}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)", opacity: 0.4 }}
                    minTickGap={20}
                    tickFormatter={(value) =>
                      label === "date"
                        ? new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                          })
                        : String(value)
                    }
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <Tooltip
                    cursor={{ fill: "currentColor", opacity: 0.05 }}
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      boxShadow: "var(--shadow-md)",
                      fontSize: 12,
                      padding: "6px 10px",
                    }}
                    formatter={(value, _name, item) =>
                      monetary
                        ? formatMoney(
                            String(item.payload.__exact[String(item.dataKey)]),
                            "VNĐ",
                          )
                        : Number(value).toLocaleString("vi-VN")
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  {series.map((item, index) => (
                    <Bar
                      key={item.key}
                      dataKey={item.key}
                      name={item.name}
                      fill={analyticsChartColors[index % analyticsChartColors.length]}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              ) : chartType === "area" ? (
                <AreaChart
                  data={chartRows}
                  margin={{ top: 12, right: 12, left: -4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/40"
                  />
                  <XAxis
                    dataKey={label}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)", opacity: 0.4 }}
                    minTickGap={20}
                    tickFormatter={(value) =>
                      label === "date"
                        ? new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                          })
                        : String(value)
                    }
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      boxShadow: "var(--shadow-md)",
                      fontSize: 12,
                      padding: "6px 10px",
                    }}
                    formatter={(value, _name, item) =>
                      monetary
                        ? formatMoney(
                            String(item.payload.__exact[String(item.dataKey)]),
                            "VNĐ",
                          )
                        : Number(value).toLocaleString("vi-VN")
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  {series.map((item, index) => (
                    <Area
                      key={item.key}
                      type="monotone"
                      dataKey={item.key}
                      name={item.name}
                      stroke={analyticsChartColors[index % analyticsChartColors.length]}
                      strokeWidth={2}
                      fillOpacity={0.12}
                      fill={analyticsChartColors[index % analyticsChartColors.length]}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              ) : chartType === "line" ? (
                <LineChart
                  data={chartRows}
                  margin={{ top: 12, right: 12, left: -4, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    vertical={false}
                    stroke="currentColor"
                    className="text-border/40"
                  />
                  <XAxis
                    dataKey={label}
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    tickLine={false}
                    axisLine={{ stroke: "var(--border)", opacity: 0.4 }}
                    minTickGap={20}
                    tickFormatter={(value) =>
                      label === "date"
                        ? new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN", {
                            day: "2-digit",
                            month: "2-digit",
                          })
                        : String(value)
                    }
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    allowDecimals={monetary}
                    tickFormatter={formatAxis}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      boxShadow: "var(--shadow-md)",
                      fontSize: 12,
                      padding: "6px 10px",
                    }}
                    formatter={(value, _name, item) =>
                      monetary
                        ? formatMoney(
                            String(item.payload.__exact[String(item.dataKey)]),
                            "VNĐ",
                          )
                        : Number(value).toLocaleString("vi-VN")
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  {series.map((item, index) => (
                    <Line
                      key={item.key}
                      type="monotone"
                      dataKey={item.key}
                      name={item.name}
                      stroke={analyticsChartColors[index % analyticsChartColors.length]}
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              ) : (
                <PieChart>
                  <Tooltip
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      boxShadow: "var(--shadow-md)",
                      fontSize: 12,
                      padding: "6px 10px",
                    }}
                    formatter={(value) => {
                      const count = Number(value);
                      const percentage = totalPieValue
                        ? (count / totalPieValue) * 100
                        : 0;
                      return [
                        `${count.toLocaleString("vi-VN")} khoản (${percentage.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%)`,
                        "Số lượng",
                      ];
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                    isAnimationActive={false}
                  >
                    {pieData.map((_entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={analyticsChartColors[index % analyticsChartColors.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
      ) : (
          <div className="flex min-h-44 items-center justify-center rounded-[8px] border border-dashed border-border/70 px-4 text-center text-xs text-muted-foreground">
            {emptyMessage}
          </div>
      )}
    </SectionCard>
  );
}
