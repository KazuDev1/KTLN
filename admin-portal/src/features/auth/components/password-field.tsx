"use client";

import { Eye, EyeOff } from "lucide-react";
import type { ChangeEvent } from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function PasswordField({
  describedBy,
  error,
  id,
  inputClassName,
  name,
  onBlur,
  onChange,
  toggleClassName,
  value,
}: {
  describedBy?: string;
  error?: boolean;
  id: string;
  inputClassName?: string;
  name: string;
  onBlur: () => void;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  toggleClassName?: string;
  value: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        aria-describedby={describedBy}
        aria-invalid={error}
        autoComplete="current-password"
        id={id}
        name={name}
        onBlur={onBlur}
        onChange={onChange}
        className={inputClassName}
        type={visible ? "text" : "password"}
        value={value}
      />
      <Button
        aria-label={visible ? "Hide password" : "Show password"}
        className={cn("absolute", toggleClassName ?? "right-1 top-0")}
        onClick={() => setVisible((current) => !current)}
        size="icon"
        type="button"
        variant="ghost"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
}
