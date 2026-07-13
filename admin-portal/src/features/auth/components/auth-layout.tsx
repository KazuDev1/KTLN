import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { BrandPanel } from "./brand-panel";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="relative h-full min-h-full w-full overflow-x-hidden overflow-y-auto bg-[#0b1020] text-slate-100 flex items-center justify-center">
      {/* Background decorations wrapped to prevent scrolling overflow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
        <div className="auth-glow-breathe absolute -left-28 -top-32 h-96 w-96 rounded-full bg-cyan-500/12 blur-3xl" />
        <div className="auth-glow-breathe absolute -bottom-36 right-10 h-[28rem] w-[28rem] rounded-full bg-blue-500/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_18%,rgba(56,189,248,0.13),transparent_34%),radial-gradient(circle_at_74%_78%,rgba(37,99,235,0.12),transparent_32%),linear-gradient(135deg,#0b1020_0%,#101827_48%,#141f35_100%)]" />
        <div className="auth-grid-drift absolute inset-0 opacity-[0.18] [background-image:linear-gradient(rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:44px_44px]" />
        <div className="absolute inset-0 opacity-[0.08] [background-image:radial-gradient(circle_at_center,white_1px,transparent_1px)] [background-size:18px_18px]" />
      </div>

      <div className="relative z-10 flex w-full flex-col justify-center px-[clamp(24px,2vw,40px)] py-6 sm:py-8 lg:py-10">
        <div className="grid w-full items-stretch lg:grid-cols-[minmax(0,1.7fr)_minmax(480px,0.9fr)] gap-8 lg:gap-12 xl:gap-14">
          <BrandPanel />
          <section className="relative z-10 flex min-h-full items-center justify-center py-2">
            <div className="absolute right-0 top-0">
              <ThemeToggle />
            </div>
            {children}
          </section>
        </div>
      </div>
    </main>
  );
}
