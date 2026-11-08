"use client";

import * as React from "react";
import { format, parse } from "date-fns";
import { vi } from "date-fns/locale";
import { Calendar as CalendarIcon, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface DatePickerProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  minDate?: string;
  maxDate?: string;
  showClear?: boolean;
  "aria-label"?: string;
}

export function AdminDatePicker({
  value,
  onChange,
  placeholder = "Chọn ngày",
  className,
  disabled = false,
  minDate,
  maxDate,
  showClear = true,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);

  const date = React.useMemo(() => {
    if (!value) return undefined;
    const parsed = parse(value, "yyyy-MM-dd", new Date());
    return isNaN(parsed.getTime()) ? undefined : parsed;
  }, [value]);

  const fromDate = React.useMemo(() => {
    if (!minDate) return undefined;
    const parsed = parse(minDate, "yyyy-MM-dd", new Date());
    return isNaN(parsed.getTime()) ? undefined : parsed;
  }, [minDate]);

  const toDate = React.useMemo(() => {
    if (!maxDate) return undefined;
    const parsed = parse(maxDate, "yyyy-MM-dd", new Date());
    return isNaN(parsed.getTime()) ? undefined : parsed;
  }, [maxDate]);

  const handleSelect = (newDate: Date | undefined) => {
    if (!onChange) return;
    if (!newDate) {
      onChange("");
    } else {
      onChange(format(newDate, "yyyy-MM-dd"));
    }
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onChange?.("");
    setOpen(false);
  };

  const disabledMatchers = React.useMemo(() => {
    const matchers = [];
    if (fromDate) matchers.push({ before: fromDate });
    if (toDate) matchers.push({ after: toDate });
    return matchers.length > 0 ? matchers : undefined;
  }, [fromDate, toDate]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="relative shrink-0">
        <PopoverTrigger asChild>
          <Button
            variant={"outline"}
            disabled={disabled}
            aria-label={ariaLabel}
            className={cn(
              "w-full justify-between text-left font-normal bg-card px-3 hover:bg-primary-soft/45 hover:text-foreground",
              !date && "text-muted-foreground",
              className,
              date && !disabled && showClear && "pr-8",
            )}
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <CalendarIcon className="h-4 w-4 opacity-50 shrink-0" />
              <span className="truncate">
                {date ? format(date, "dd/MM/yyyy") : placeholder}
              </span>
            </div>
          </Button>
        </PopoverTrigger>
        {date && !disabled && showClear && (
          <button
            type="button"
            aria-label={`Xóa ${ariaLabel?.toLowerCase() ?? "ngày"}`}
            title="Xóa ngày đã chọn"
            onClick={handleClear}
            className="absolute right-1 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={date}
          onSelect={handleSelect}
          fromDate={fromDate}
          toDate={toDate}
          disabled={disabledMatchers}
          locale={vi}
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
