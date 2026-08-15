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
    <main className={cn("mx-auto w-full max-w-none px-5 py-5 md:px-6 lg:px-8", className)}>
      {children}
    </main>
  );
}
