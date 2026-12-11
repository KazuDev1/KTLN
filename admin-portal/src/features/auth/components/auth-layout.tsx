import type { ReactNode } from "react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden bg-background px-3 py-8 min-[400px]:px-4 sm:py-12 text-foreground transition-colors sm:px-6">
      <div className="relative z-10 w-full max-w-[420px]">
        {children}
      </div>
    </main>
  );
}
