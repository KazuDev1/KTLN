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
    <main className={cn("mx-auto flex w-full max-w-none flex-1 flex-col gap-6 px-5 py-6 md:px-6 lg:px-8", className)}>
      {children}
    </main>
  );
}
