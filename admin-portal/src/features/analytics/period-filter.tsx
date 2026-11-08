"use client";

import { CalendarDays, ChevronDown, Layers3 } from "lucide-react";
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

const presetOptions = [
  { days: 1, label: "Hôm nay" },
  { days: 7, label: "7 ngày" },
  { days: 30, label: "30 ngày" },
  { days: 90, label: "90 ngày" },
] as const;

const bucketOptions = [
  { value: "day", label: "Ngày" },
  { value: "week", label: "Tuần" },
  { value: "month", label: "Tháng" },
] as const;

const DAY_MS = 86_400_000;

function shiftDate(value: string, days: number) {
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp)
    ? new Date(timestamp + days * DAY_MS).toISOString().slice(0, 10)
    : value;
}

export function PeriodFilter({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) {
  const [error, setError] = useState("");
  const effectiveTo = value.to || vietnamToday();
  const effectiveFrom = value.from || shiftDate(effectiveTo, -29);
  const selectedDays =
    (Date.parse(effectiveTo) - Date.parse(effectiveFrom)) / DAY_MS + 1;
  const activePreset =
    value.from &&
    value.to === vietnamToday() &&
    [1, 7, 30, 90].includes(selectedDays)
      ? selectedDays
      : null;

  function change(next: Period) {
    const nextTo = next.to || vietnamToday();
    let nextFrom = next.from || shiftDate(nextTo, -29);
    let normalized = next;
    let days = (Date.parse(nextTo) - Date.parse(nextFrom)) / DAY_MS;
    if (!next.to && next.from && days >= 366) {
      nextFrom = shiftDate(nextTo, -365);
      normalized = { ...next, from: nextFrom };
      days = (Date.parse(nextTo) - Date.parse(nextFrom)) / DAY_MS;
    }
    if (
      !Number.isFinite(days) ||
      days < 0 ||
      days >= 366 ||
      nextTo > vietnamToday()
    ) {
      setError("Khoảng thời gian không hợp lệ (tối đa 366 ngày, không vượt quá hôm nay).");
      return;
    }
    setError("");
    onChange(normalized);
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex max-w-full flex-wrap items-center gap-3">
        <Select
          value={activePreset ? String(activePreset) : ""}
          onValueChange={(nextDays) => {
            const selected = presetOptions.find(
              (option) => String(option.days) === nextDays,
            );
            if (selected) change(datePreset(selected.days));
          }}
        >
          <SelectTrigger
            aria-label="Khoảng thời gian"
            className="h-10 w-[170px] shrink-0 rounded-md border-border/80 bg-card px-4 text-[15px] font-semibold shadow-[var(--shadow-md)] hover:bg-card"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <CalendarDays
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-muted-foreground"
              />
              <SelectValue placeholder="Tùy chỉnh" />
            </div>
          </SelectTrigger>
          <SelectContent>
            {presetOptions.map((option) => (
              <SelectItem key={option.days} value={String(option.days)}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Custom Date Range and Granularity */}
        <div className="flex max-w-full flex-wrap items-center gap-3">
          {/* Custom Date Range */}
          <div className="flex items-center text-sm text-muted-foreground">
            <div className="flex h-10 w-[326px] items-center gap-1.5 rounded-md border border-primary/15 bg-card px-3 shadow-[var(--shadow-md)]">
              <AdminDatePicker
                aria-label="Từ ngày"
                className="h-8 w-[132px] rounded-sm border-0 bg-transparent px-0 text-sm font-medium text-foreground shadow-none hover:bg-primary-soft/40 focus-visible:ring-0 focus-visible:ring-offset-0"
                value={value.from}
                maxDate={value.to || vietnamToday()}
                showClear={false}
                onChange={(nextFrom) => change({ ...value, from: nextFrom })}
              />
              <span aria-hidden="true" className="h-6 w-px shrink-0 bg-border/80" />
              <AdminDatePicker
                aria-label="Đến ngày"
                className="h-8 w-[132px] rounded-sm border-0 bg-transparent px-0 text-sm font-medium text-foreground shadow-none hover:bg-primary-soft/40 focus-visible:ring-0 focus-visible:ring-offset-0"
                value={value.to}
                minDate={value.from || undefined}
                maxDate={vietnamToday()}
                showClear={false}
                onChange={(nextTo) => change({ ...value, to: nextTo })}
              />
              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-muted-foreground/80"
              />
            </div>
          </div>

          {/* Granularity selector */}
          <Select
            value={value.bucket}
            onValueChange={(bucket) =>
              change({ ...value, bucket: bucket as Period["bucket"] })
            }
          >
            <SelectTrigger
              aria-label="Nhóm thời gian"
              className="h-10 w-[136px] shrink-0 rounded-md border-border/80 bg-card px-4 text-[15px] font-semibold shadow-[var(--shadow-md)] hover:bg-card"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Layers3
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-muted-foreground"
                />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent>
              {bucketOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error ? (
        <p className="text-xs font-medium text-destructive px-1" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
