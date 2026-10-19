"use client";
import { useState } from "react";
import type { Period } from "./analytics-api";
import { datePreset, vietnamToday } from "./analytics-format";
import { AdminDatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
      <div className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        <span>Khoảng thời gian</span>
        <Select
          value={preset}
          onValueChange={(val) => {
            if (val !== "custom") {
              change(datePreset(Number(val)));
            }
          }}
        >
          <SelectTrigger aria-label="Khoảng thời gian" className="h-10 min-w-0 w-full">
            <SelectValue placeholder="Chọn khoảng thời gian" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="custom">Tùy chỉnh</SelectItem>
            <SelectItem value="1">Hôm nay</SelectItem>
            <SelectItem value="7">7 ngày</SelectItem>
            <SelectItem value="30">30 ngày</SelectItem>
            <SelectItem value="90">90 ngày</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        <span>Từ</span>
        <AdminDatePicker
          aria-label="Từ ngày"
          className="h-10 min-w-0 w-full"
          value={value.from}
          maxDate={value.to}
          onChange={(nextFrom) => {
            if (nextFrom) change({ ...value, from: nextFrom });
          }}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        <span>Đến</span>
        <AdminDatePicker
          aria-label="Đến ngày"
          className="h-10 min-w-0 w-full"
          value={value.to}
          minDate={value.from}
          maxDate={vietnamToday()}
          onChange={(nextTo) => {
            if (nextTo) change({ ...value, to: nextTo });
          }}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
        <span>Nhóm biểu đồ</span>
        <Select
          value={value.bucket}
          onValueChange={(val) =>
            change({ ...value, bucket: val as Period["bucket"] })
          }
        >
          <SelectTrigger aria-label="Nhóm theo" className="h-10 min-w-0 w-full">
            <SelectValue placeholder="Chọn nhóm" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="day">Ngày</SelectItem>
            <SelectItem value="week">Tuần</SelectItem>
            <SelectItem value="month">Tháng</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2 lg:col-span-4">
          {error}
        </p>
      )}
    </div>
  );
}
