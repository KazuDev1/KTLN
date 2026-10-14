"use client";
import { useState } from "react";
import type { Period } from "./analytics-api";
import { datePreset, vietnamToday } from "./analytics-format";
export function PeriodFilter({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) {
  const [error, setError] = useState("");
  const selectedDays =
    (Date.parse(value.to) - Date.parse(value.from)) / 86400000 + 1;
  const preset =
    value.to === vietnamToday() && [1, 7, 30, 90].includes(selectedDays)
      ? String(selectedDays)
      : "custom";
  function change(next: Period) {
    const days = (Date.parse(next.to) - Date.parse(next.from)) / 86400000;
    if (
      !Number.isFinite(days) ||
      days < 0 ||
      days >= 366 ||
      next.to > vietnamToday()
    ) {
      setError("Chọn khoảng hợp lệ, tối đa 366 ngày, không vượt hôm nay.");
      return;
    }
    setError("");
    onChange(next);
  }
  return (
    <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        Khoảng thời gian{" "}
        <select
          aria-label="Khoảng thời gian"
          className="h-10 min-w-0 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          value={preset}
          onChange={(e) => {
            if (e.target.value !== "custom")
              change(datePreset(Number(e.target.value)));
          }}
        >
          <option value="custom">Tùy chỉnh</option>
          {[1, 7, 30, 90].map((days) => (
            <option key={days} value={days}>
              {days === 1 ? "Hôm nay" : `${days} ngày`}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        Từ{" "}
        <input
          aria-label="Từ ngày"
          className="h-10 min-w-0 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          type="date"
          value={value.from}
          max={value.to}
          onChange={(e) => change({ ...value, from: e.target.value })}
        />
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        Đến{" "}
        <input
          aria-label="Đến ngày"
          className="h-10 min-w-0 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          type="date"
          value={value.to}
          min={value.from}
          max={vietnamToday()}
          onChange={(e) => change({ ...value, to: e.target.value })}
        />
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">Nhóm biểu đồ
      <select
        aria-label="Nhóm theo"
        className="h-10 min-w-0 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
        value={value.bucket}
        onChange={(e) =>
          change({ ...value, bucket: e.target.value as Period["bucket"] })
        }
      >
        <option value="day">Ngày</option>
        <option value="week">Tuần</option>
        <option value="month">Tháng</option>
      </select></label>
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2 lg:col-span-4">
          {error}
        </p>
      )}
    </div>
  );
}
