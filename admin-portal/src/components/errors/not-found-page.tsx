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
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground sm:px-6 lg:py-10">
      <div className="auth-glow-breathe pointer-events-none absolute left-1/2 top-1/2 h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl" />
      <div className="auth-glow-breathe pointer-events-none absolute -left-28 -top-32 h-96 w-96 rounded-full bg-primary/20 blur-3xl" />
      <div className="auth-glow-breathe pointer-events-none absolute -bottom-36 right-10 h-[28rem] w-[28rem] rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_32%_24%,rgba(var(--primary-rgb),0.08),transparent_34%),radial-gradient(circle_at_72%_78%,rgba(var(--primary-rgb),0.05),transparent_32%)]" />
      <div className="auth-grid-drift pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(rgba(var(--muted-foreground-rgb),0.12)_1px,transparent_1px),linear-gradient(90deg,rgba(var(--muted-foreground-rgb),0.12)_1px,transparent_1px)] [background-size:44px_44px]" />

      <Card className="not-found-enter relative z-10 w-full max-w-[880px] overflow-hidden rounded-[var(--radius-xl)] border-border bg-card p-5 text-foreground shadow-[var(--shadow-md)] sm:p-6 lg:p-7">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent" />
        <div className="pointer-events-none absolute inset-0 rounded-2xl shadow-[var(--shadow-xs)]" />
        <div className="pointer-events-none absolute left-16 top-16 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />

        <div className="relative mb-5 flex items-center justify-end">
          <LanguageSwitcher compact />
        </div>

        <section className="relative grid items-center gap-8 md:grid-cols-[minmax(260px,0.42fr)_minmax(0,0.58fr)] lg:gap-10">
          <RouteIllustration loanRecordLabel={t("loanRecord")} />

          <div className="space-y-6">
            <div className="space-y-3.5">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary shadow-[0_0_30px_rgba(var(--primary-rgb),0.16)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t("eyebrow")}
              </div>
              <div className="space-y-2">
                <p className="bg-gradient-to-b from-primary via-primary to-primary-hover bg-clip-text text-7xl font-semibold leading-[0.88] tracking-normal text-transparent sm:text-8xl">
                  404
                </p>
                <h1 className="text-2xl font-semibold tracking-normal text-foreground sm:text-3xl">
                  {t("headline")}
                </h1>
              </div>
              <p className="max-w-xl text-sm leading-6 text-muted-foreground">
                {t("description")}
              </p>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-border bg-muted/60 px-3.5 py-3 shadow-[var(--shadow-xs)]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-primary/25 bg-primary/10 text-primary">
                <Route className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {t("requestedUrl")}
                </p>
                <p
                  className="truncate font-mono text-xs text-primary"
                  title={pathname}
                >
                  {pathname}
                </p>
              </div>
              <Button
                aria-label={copied ? t("copyRouteDone") : t("copyRoute")}
                className="h-8 w-8 shrink-0 border-border bg-card text-muted-foreground hover:bg-primary-soft hover:text-primary focus-visible:ring-primary/40"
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
                  className="h-10 border border-primary/30 bg-primary text-primary-foreground shadow-[var(--shadow-sm)] transition duration-200 hover:-translate-y-px hover:bg-primary-hover active:translate-y-0 focus-visible:ring-primary/40"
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
                  className="h-10 border-border bg-card text-foreground transition duration-200 hover:-translate-y-px hover:bg-primary-soft hover:text-primary active:translate-y-0 focus-visible:ring-primary/30"
                  onClick={() => router.back()}
                  variant="outline"
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t("goBack")}
                </Button>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">{t("support")}</p>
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
      <div className="absolute inset-0 rounded-[var(--radius-xl)] border border-border bg-[radial-gradient(circle_at_50%_35%,rgba(var(--primary-rgb),0.08),transparent_42%),linear-gradient(145deg,var(--card),var(--background))] shadow-[var(--shadow-sm)]" />
      <div className="absolute inset-5 rounded-[1.35rem] border border-border bg-card/70" />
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
          stroke="var(--border)"
          strokeDasharray="7 9"
          strokeLinecap="round"
          strokeWidth="1.7"
        />
        <path
          d="M74 216 C124 178 154 240 210 196 C246 168 262 176 286 156"
          stroke="var(--primary)"
          strokeDasharray="5 12"
          strokeLinecap="round"
          strokeWidth="1.4"
        />
        <defs>
          <linearGradient id="routeGlow" x1="52" x2="278" y1="190" y2="62">
            <stop stopColor="var(--muted-foreground)" stopOpacity="0.18" />
            <stop offset="0.52" stopColor="var(--primary-hover)" stopOpacity="0.82" />
            <stop offset="1" stopColor="var(--primary)" stopOpacity="0.36" />
          </linearGradient>
        </defs>
      </svg>

      <div className="absolute left-9 top-12 flex h-16 w-16 items-center justify-center rounded-[var(--radius-lg)] border border-primary/25 bg-primary/10 text-primary shadow-[var(--shadow-sm)]">
        <Map className="h-7 w-7" />
      </div>
      <div className="absolute right-9 top-20 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card text-foreground shadow-[var(--shadow-sm)]">
        <RouteOff className="h-7 w-7 text-primary" />
      </div>
      <div className="absolute bottom-12 left-12 w-40 rotate-[-3deg] rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-sm)]">
        <div className="mb-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <FileSearch className="h-3.5 w-3.5 text-primary" />
          <span>{loanRecordLabel}</span>
        </div>
        <div className="h-2 rounded-full bg-muted" />
        <div className="mt-2 h-2 w-4/5 rounded-full bg-muted/70" />
        <div className="mt-2 h-2 w-3/5 rounded-full bg-primary/45" />
      </div>
      <div className="absolute bottom-20 right-11 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-primary/25 bg-card text-primary shadow-[var(--shadow-sm)]">
        <ShieldCheck className="h-4 w-4" />
      </div>
      {[
        "left-[29%] top-[33%]",
        "left-[60%] top-[39%]",
        "left-[42%] top-[68%]",
        "left-[76%] top-[57%]",
      ].map((position) => (
        <span
          className={`route-node-pulse absolute ${position} h-3 w-3 rounded-full border border-primary/45 bg-primary/70 shadow-[0_0_22px_rgba(var(--primary-rgb),0.65)]`}
          key={position}
        />
      ))}
    </div>
  );
}
