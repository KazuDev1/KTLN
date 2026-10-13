"use client";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import { SectionCard } from "@/components/cards/section-card";
import type { Point } from "./analytics-api";
import { formatDate } from "@/lib/business-format";
import { money } from "./analytics-format";
import { chartHasValues } from "./dashboard-model";
const colors = ["#a78bfa", "#34d399", "#38bdf8"];
export function AnalyticsChart({
  title,
  description,
  rows,
  label,
  series,
  monetary = false,
  unavailable = false,
}: {
  title: string;
  description: string;
  rows: Point[];
  label: string;
  series: { key: string; name: string }[];
  monetary?: boolean;
  unavailable?: boolean;
}) {
  const chartRows = rows.map((row) => ({
    ...Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        key === label ? value : Number(value),
      ]),
    ),
    __exact: row,
  }));
  return (
    <SectionCard title={title} description={description} className="min-w-0 rounded-2xl" contentClassName="justify-start">
      {unavailable || (rows.length > 0 && !chartHasValues(rows, series.map((item) => item.key))) ? (
        <p role="alert" className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-amber-500/25 p-6 text-sm text-amber-400">
          Chưa xác minh · Chưa đủ dữ liệu để hiển thị biểu đồ.
        </p>
      ) : rows.length ? (
        <>
          <div className="h-72 min-w-0 w-full" role="img" aria-label={title}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} margin={{ top: 12, right: 8, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--border)" />
                <XAxis dataKey={label} tick={{ fontSize: 12, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} minTickGap={25} tickFormatter={(value) => label === "date" ? new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN", {day: "2-digit", month: "2-digit"}) : String(value)} />
                <YAxis
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  axisLine={false}
                  tickLine={false}
                  width={65}
                  allowDecimals={monetary}
                  tickFormatter={(value) =>
                    monetary ? `${(Number(value) / 1000000).toLocaleString("vi-VN")} tr` : Number(value).toLocaleString("vi-VN")
                  }
                />
                <Tooltip
                  cursor={{ fill: "rgba(167,139,250,0.08)" }}
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, color: "var(--foreground)", fontSize: 12 }}
                  formatter={(value, _name, item) =>
                    monetary
                      ? money(
                          String(item.payload.__exact[String(item.dataKey)]),
                        )
                      : String(value)
                  }
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                {series.map((item, index) => (
                  <Bar
                    key={item.key}
                    dataKey={item.key}
                    name={item.name}
                    fill={colors[index % colors.length]}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer">Dữ liệu chính xác</summary>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>{label === "date" ? "Ngày" : "Trạng thái"}</th>
                    {series.map((s) => (
                      <th key={s.key}>{s.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index}>
                      <td>{label === "date" ? formatDate(row[label]) : row[label]}</td>
                      {series.map((s) => (
                        <td key={s.key}>
                          {monetary ? money(String(row[s.key])) : row[s.key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="flex min-h-64 items-center justify-center rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Không có dữ liệu trong khoảng này.
        </p>
      )}
    </SectionCard>
  );
}
