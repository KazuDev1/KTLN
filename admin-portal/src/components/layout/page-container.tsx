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
    <main className={cn("mx-auto flex w-full max-w-none flex-1 flex-col gap-3.5 px-3.5 py-3.5 md:px-5 lg:px-6", className)}>
      {children}
    </main>
  );
}
