"use client";

import {
  ArrowLeft,
  Check,
  Copy,
  FileSearch,
  Gauge,
  Home,
  Map,
  Route,
  RouteOff,
  ShieldCheck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-context";

const dashboardPath = "/dashboard";
const loginPath = "/auth/login";

export function NotFoundPage() {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("common.notFound");
  const { isAuthenticated, isLoading } = useAuth();
  const [copied, setCopied] = useState(false);
  const primaryPath = isAuthenticated ? dashboardPath : loginPath;

  const handleCopyRoute = async () => {
    await navigator.clipboard.writeText(pathname).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0b1020] px-4 py-8 text-slate-100 sm:px-6 lg:py-10">
      <div className="auth-glow-breathe pointer-events-none absolute left-1/2 top-1/2 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-400/8 blur-3xl" />
      <div className="auth-glow-breathe pointer-events-none absolute -left-28 -top-32 h-96 w-96 rounded-full bg-cyan-500/12 blur-3xl" />
      <div className="auth-glow-breathe pointer-events-none absolute -bottom-36 right-10 h-[28rem] w-[28rem] rounded-full bg-blue-500/10 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_32%_24%,rgba(56,189,248,0.12),transparent_34%),radial-gradient(circle_at_72%_78%,rgba(37,99,235,0.11),transparent_32%),linear-gradient(135deg,#0b1020_0%,#101827_48%,#141f35_100%)]" />
      <div className="auth-grid-drift pointer-events-none absolute inset-0 opacity-[0.16] [background-image:linear-gradient(rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.16)_1px,transparent_1px)] [background-size:44px_44px]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(2,6,23,0.24)_72%,rgba(2,6,23,0.72)_100%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_center,white_1px,transparent_1px)] [background-size:18px_18px]" />

      <Card className="not-found-enter relative z-10 w-full max-w-[880px] overflow-hidden rounded-2xl border-white/12 bg-[linear-gradient(145deg,rgba(30,41,59,0.72),rgba(15,23,42,0.88)_58%,rgba(8,47,73,0.30))] p-5 text-slate-100 shadow-[0_34px_130px_rgba(2,8,23,0.58),0_1px_0_rgba(255,255,255,0.08)_inset] backdrop-blur-xl sm:p-6 lg:p-7">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-cyan-100/55 to-transparent" />
        <div className="pointer-events-none absolute inset-0 rounded-2xl shadow-[inset_0_1px_36px_rgba(255,255,255,0.045)]" />
        <div className="pointer-events-none absolute left-16 top-16 h-64 w-64 rounded-full bg-cyan-300/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-blue-300/10 blur-3xl" />

        <div className="relative mb-5 flex items-center justify-end">
          <LanguageSwitcher compact />
        </div>

        <section className="relative grid items-center gap-8 md:grid-cols-[minmax(260px,0.42fr)_minmax(0,0.58fr)] lg:gap-10">
          <RouteIllustration loanRecordLabel={t("loanRecord")} />

          <div className="space-y-6">
            <div className="space-y-3.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-200/15 bg-cyan-200/[0.06] px-3 py-1 text-xs font-medium text-cyan-100 shadow-[0_0_30px_rgba(34,211,238,0.08)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("eyebrow")}
              </div>
              <div className="space-y-2">
                <p className="bg-gradient-to-b from-white via-cyan-100 to-slate-400 bg-clip-text text-7xl font-semibold leading-[0.88] tracking-normal text-transparent sm:text-8xl">
                  404
                </p>
                <h1 className="text-2xl font-semibold tracking-normal text-white sm:text-3xl">
                  {t("headline")}
                </h1>
              </div>
              <p className="max-w-xl text-sm leading-6 text-slate-400">
                {t("description")}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/28 px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-100/12 bg-cyan-100/[0.07] text-cyan-100">
                <Route className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  {t("requestedUrl")}
                </p>
                <p
                  className="truncate font-mono text-xs text-cyan-100"
                  title={pathname}
                >
                  {pathname}
                </p>
              </div>
              <Button
                aria-label={copied ? t("copyRouteDone") : t("copyRoute")}
                className="h-8 w-8 shrink-0 border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white focus-visible:ring-cyan-200/40"
                onClick={handleCopyRoute}
                size="icon"
                title={copied ? t("copyRouteDone") : t("copyRoute")}
                type="button"
                variant="outline"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  className="h-10 border border-cyan-100/15 bg-[linear-gradient(180deg,rgba(125,211,252,0.96),rgba(59,130,246,0.92))] text-slate-950 shadow-[0_14px_32px_rgba(14,165,233,0.20),inset_0_1px_0_rgba(255,255,255,0.45)] transition duration-200 hover:-translate-y-px hover:bg-[linear-gradient(180deg,rgba(165,243,252,0.98),rgba(96,165,250,0.95))] active:translate-y-0 active:shadow-[0_8px_22px_rgba(14,165,233,0.16),inset_0_2px_8px_rgba(15,23,42,0.16)] focus-visible:ring-cyan-200/40"
                  disabled={isLoading}
                  onClick={() => router.push(primaryPath)}
                >
                  {isAuthenticated ? (
                    <Gauge className="h-4 w-4" />
                  ) : (
                    <Home className="h-4 w-4" />
                  )}
                  {isAuthenticated ? t("backToDashboard") : t("backToLogin")}
                </Button>
                <Button
                  className="h-10 border-white/12 bg-slate-950/25 text-slate-100 transition duration-200 hover:-translate-y-px hover:bg-white/10 active:translate-y-0 focus-visible:ring-cyan-200/30"
                  onClick={() => router.back()}
                  variant="outline"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t("goBack")}
                </Button>
              </div>
              <p className="text-xs leading-5 text-slate-500">{t("support")}</p>
            </div>
          </div>
        </section>
      </Card>
    </main>
  );
}

function RouteIllustration({ loanRecordLabel }: { loanRecordLabel: string }) {
  return (
    <div aria-hidden="true" className="auth-float-slow relative mx-auto h-72 w-full max-w-[330px]">
      <div className="absolute inset-0 rounded-[1.75rem] border border-white/10 bg-[radial-gradient(circle_at_50%_35%,rgba(56,189,248,0.22),transparent_42%),linear-gradient(145deg,rgba(255,255,255,0.10),rgba(255,255,255,0.035))] shadow-[0_28px_100px_rgba(2,8,23,0.45)] backdrop-blur-2xl" />
      <div className="absolute inset-5 rounded-[1.35rem] border border-white/10 bg-slate-950/24" />
      <svg
        className="absolute inset-0 h-full w-full opacity-90"
        fill="none"
        viewBox="0 0 330 288"
      >
        <path
          d="M52 190 C88 86 132 210 174 126 C208 58 246 95 278 62"
          stroke="url(#routeGlow)"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <path
          className="route-dash-slow"
          d="M64 86 L116 130 L148 104 L202 166 L270 126"
          stroke="rgba(148,163,184,0.28)"
          strokeDasharray="7 9"
          strokeLinecap="round"
          strokeWidth="1.7"
        />
        <path
          d="M74 216 C124 178 154 240 210 196 C246 168 262 176 286 156"
          stroke="rgba(125,211,252,0.22)"
          strokeDasharray="5 12"
          strokeLinecap="round"
          strokeWidth="1.4"
        />
        <defs>
          <linearGradient id="routeGlow" x1="52" x2="278" y1="190" y2="62">
            <stop stopColor="#64748b" stopOpacity="0.18" />
            <stop offset="0.52" stopColor="#67e8f9" stopOpacity="0.82" />
            <stop offset="1" stopColor="#60a5fa" stopOpacity="0.36" />
          </linearGradient>
        </defs>
      </svg>

      <div className="absolute left-9 top-12 flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-100/15 bg-cyan-100/[0.08] text-cyan-100 shadow-[0_16px_46px_rgba(34,211,238,0.12)] backdrop-blur-xl">
        <Map className="h-7 w-7" />
      </div>
      <div className="absolute right-9 top-20 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/12 bg-slate-950/44 text-slate-100 shadow-[0_18px_58px_rgba(2,8,23,0.34)] backdrop-blur-xl">
        <RouteOff className="h-7 w-7 text-cyan-100" />
      </div>
      <div className="absolute bottom-12 left-12 w-40 rotate-[-3deg] rounded-2xl border border-white/12 bg-white/[0.07] p-3 shadow-[0_18px_58px_rgba(2,8,23,0.34)] backdrop-blur-xl">
        <div className="mb-3 flex items-center gap-2 text-[11px] text-slate-300">
          <FileSearch className="h-3.5 w-3.5 text-cyan-200" />
          <span>{loanRecordLabel}</span>
        </div>
        <div className="h-2 rounded-full bg-white/40" />
        <div className="mt-2 h-2 w-4/5 rounded-full bg-white/20" />
        <div className="mt-2 h-2 w-3/5 rounded-full bg-cyan-200/45" />
      </div>
      <div className="absolute bottom-20 right-11 flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-100/15 bg-slate-950/50 text-cyan-100 shadow-[0_12px_34px_rgba(2,8,23,0.32)] backdrop-blur-xl">
        <ShieldCheck className="h-4 w-4" />
      </div>
      {[
        "left-[29%] top-[33%]",
        "left-[60%] top-[39%]",
        "left-[42%] top-[68%]",
        "left-[76%] top-[57%]",
      ].map((position) => (
        <span
          className={`route-node-pulse absolute ${position} h-3 w-3 rounded-full border border-cyan-100/40 bg-cyan-200/70 shadow-[0_0_22px_rgba(103,232,249,0.65)]`}
          key={position}
        />
      ))}
    </div>
  );
}
