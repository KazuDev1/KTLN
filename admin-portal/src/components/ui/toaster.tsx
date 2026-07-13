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
          closeButton:
            "border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white",
          description: "text-sm leading-5 text-slate-400",
          icon: "text-cyan-200",
          title: "text-sm font-semibold text-slate-50",
          toast:
            "rounded-lg border border-white/12 bg-slate-950/95 text-slate-100 shadow-[0_18px_60px_rgba(2,8,23,0.34)] backdrop-blur-xl",
        },
      }}
    />
  );
}
