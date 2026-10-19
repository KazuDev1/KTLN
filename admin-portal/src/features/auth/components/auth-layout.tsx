import type { ReactNode } from "react";
import { BrandPanel } from "./brand-panel";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-full w-full overflow-x-hidden bg-[#f5f8fc] text-slate-900 dark:bg-[#0a1220] dark:text-slate-100">
      <div className="mx-auto grid min-h-screen w-full max-w-[1920px] lg:grid-cols-[minmax(0,1.65fr)_minmax(520px,0.95fr)]">
        <BrandPanel />
        <section className="relative flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#fbfdff,#f4f8fd)] px-5 py-10 dark:bg-[radial-gradient(ellipse_at_52%_18%,rgba(75,137,224,0.2),transparent_40%),linear-gradient(145deg,#111d30_0%,#15243a_52%,#192a41_100%)] sm:px-10 lg:px-[3.5vw]">
          {children}
        </section>
      </div>
    </main>
  );
}
