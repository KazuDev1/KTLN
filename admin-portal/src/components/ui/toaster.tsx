"use client";

import { Toaster as SonnerToaster } from "sonner";
import { useTheme } from "next-themes";

export function Toaster() {
  const { resolvedTheme } = useTheme();

  return (
    <SonnerToaster
      closeButton
      duration={4500}
      position="top-right"
      richColors={false}
      theme={resolvedTheme === "light" ? "light" : "dark"}
      toastOptions={{
        classNames: {
          closeButton: "border-border bg-muted text-muted-foreground hover:bg-primary-soft hover:text-foreground",
          description: "text-sm leading-5 text-muted-foreground",
          icon: "text-primary",
          title: "text-sm font-semibold text-foreground",
          toast: "rounded-[var(--radius-lg)] border border-border bg-card text-card-foreground shadow-[var(--shadow-md)]",
        },
      }}
    />
  );
}
