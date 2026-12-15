import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <main className={cn("mx-auto flex w-full max-w-none flex-1 flex-col gap-4 px-3 py-4 sm:px-4 md:px-6 md:py-5", className)}>
      {children}
    </main>
  );
}
