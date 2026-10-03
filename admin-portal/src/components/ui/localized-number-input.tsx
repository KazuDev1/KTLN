"use client";

import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";

type InputProps = Omit<ComponentProps<typeof Input>, "type" | "value" | "defaultValue" | "onChange" | "inputMode">;

function formatVnd(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? ""
    : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.trunc(value));
}

function groupDigits(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function caretAfterDigitCount(value: string, digitCount: number) {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/\d/.test(value[index])) {
      seen += 1;
      if (seen === digitCount) return index + 1;
    }
  }
  return value.length;
}

export function VndInput({
  value,
  onValueChange,
  ...props
}: InputProps & { value: number | null | undefined; onValueChange: (value: number | null) => void }) {
  const [draft, setDraft] = useState(() => formatVnd(value));
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaret = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (focused && pendingCaret.current !== null && inputRef.current) {
      const position = caretAfterDigitCount(draft, pendingCaret.current);
      inputRef.current.setSelectionRange(position, position);
      pendingCaret.current = null;
    }
  }, [draft, focused]);

  return <Input
    {...props}
    ref={inputRef}
    type="text"
    inputMode="numeric"
    value={focused ? draft : formatVnd(value)}
    onFocus={() => {
      setDraft(formatVnd(value));
      setFocused(true);
    }}
    onBlur={() => setFocused(false)}
    onChange={(event) => {
      const raw = event.target.value;
      const caret = event.target.selectionStart ?? raw.length;
      pendingCaret.current = raw.slice(0, caret).replace(/\D/g, "").length;
      const digits = raw.replace(/\D/g, "");
      setDraft(groupDigits(raw));
      onValueChange(digits ? Number(digits) : null);
    }}
  />;
}

function formatDecimal(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? ""
    : new Intl.NumberFormat("vi-VN", { useGrouping: false, maximumFractionDigits: 2 }).format(value);
}

function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  if (!/^\d*(?:\.\d*)?$/.test(normalized) || normalized === ".") return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function ViDecimalInput({
  value,
  onValueChange,
  ...props
}: InputProps & { value: number | null | undefined; onValueChange: (value: number | null) => void }) {
  const [draft, setDraft] = useState(() => formatDecimal(value));
  const [focused, setFocused] = useState(false);

  return <Input
    {...props}
    type="text"
    inputMode="decimal"
    value={focused ? draft : formatDecimal(value)}
    onFocus={() => {
      setDraft(formatDecimal(value));
      setFocused(true);
    }}
    onBlur={() => {
      setFocused(false);
    }}
    onChange={(event) => {
      const next = event.target.value;
      setDraft(next);
      onValueChange(parseDecimal(next));
    }}
  />;
}
