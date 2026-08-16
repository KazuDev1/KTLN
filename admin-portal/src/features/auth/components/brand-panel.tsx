"use client";

import {
  Activity,
  BadgeCheck,
  BrainCircuit,
  Landmark,
  LockKeyhole,
  Network,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import { useTranslations } from "next-intl";

const features = [
  {
    icon: BrainCircuit,
    labelKey: "featureA",
    valueKey: "featureAValue",
  },
  {
    icon: LockKeyhole,
    labelKey: "featureB",
    valueKey: "featureBValue",
  },
  {
    icon: Activity,
    labelKey: "featureC",
    valueKey: "featureCValue",
  },
  {
    icon: ShieldCheck,
    labelKey: "featureD",
    valueKey: "featureDValue",
  },
];

export function BrandPanel() {
  const tAuth = useTranslations("auth.brand");
  const tCommon = useTranslations("common");

  return (
    <section className="relative z-10 hidden overflow-hidden border-r border-white/10 pr-6 lg:pr-8 xl:pr-10 lg:flex lg:flex-col justify-between py-2">
      <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(15,23,42,0.68),rgba(15,23,42,0.22)_48%,rgba(8,47,73,0.18))]" />
      <div className="absolute left-10 top-24 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
      <div className="absolute bottom-24 right-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative flex flex-col w-full justify-between gap-[clamp(16px,2.5vh,28px)]">
        {/* Brand logo & name */}
        <div className="relative flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/[0.08] shadow-[0_14px_44px_rgba(8,47,73,0.32)] backdrop-blur-xl">
            <div className="absolute inset-x-1 top-1 h-3 rounded-full bg-white/20 blur-sm" />
            <Landmark className="relative h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">{tCommon("app.brand")}</p>
            <p className="text-[11px] text-slate-400">
              {tCommon("app.enterprisePortal")}
            </p>
          </div>
        </div>

        {/* Hero Content */}
        <div className="relative flex items-center py-1">
          <div className="w-full space-y-[clamp(16px,2.8vh,32px)]">
            <div className="space-y-[clamp(8px,1.2vh,14px)]">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary shadow-[0_0_32px_rgba(124,58,237,0.16)] backdrop-blur-xl">
                <BadgeCheck className="h-3 w-3" />
                {tAuth("badge")}
              </div>
              <h1 className="max-w-2xl text-[clamp(34px,3.2vw,50px)] xl:text-[clamp(40px,3.7vw,58px)] max-h-[800px]:text-[clamp(30px,2.9vw,46px)] font-semibold leading-[1.02] tracking-tight text-white">
                {tAuth("headline")}
              </h1>
              <p className="max-w-2xl text-[clamp(14px,0.9vw,16px)] max-h-[800px]:text-[13px] leading-relaxed text-slate-300">
                {tAuth("subHeadline")}
              </p>
            </div>

            <FinanceHeroIllustration />

            <div className="grid w-full items-stretch grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {features.map((feature) => (
                <div
                  className="group flex h-full min-h-[110px] w-full flex-col justify-between rounded-[var(--radius-md)] border border-white/10 bg-white/[0.055] p-4.5 shadow-[0_14px_42px_rgba(2,8,23,0.20)] backdrop-blur-xl transition duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/10 lg:min-h-[124px]"
                  key={feature.labelKey}
                >
                  <div>
                    <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-primary/25 bg-primary/10 text-primary shadow-[0_8px_22px_rgba(124,58,237,0.16)]">
                      <feature.icon className="h-4.5 w-4.5" />
                    </div>
                    <p className="text-[13px] lg:text-sm font-semibold leading-4 text-white">
                      {tAuth(feature.labelKey)}
                    </p>
                  </div>
                  <p className="mt-1.5 text-[11px] lg:text-xs text-slate-400">
                    {tAuth(feature.valueKey)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Status Bar */}
        <div className="relative flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.055] px-5 py-3 text-[12px] lg:text-xs text-slate-300 shadow-[0_14px_44px_rgba(2,8,23,0.22)] backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_18px_rgba(167,139,250,0.85)]" />
            <span>{tAuth("statusText")}</span>
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>{tAuth("protectedSession")}</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function FinanceHeroIllustration() {
  const tAuth = useTranslations("auth.brand.illustration");

  return (
    <div className="relative h-[clamp(240px,26vh,350px)] w-full overflow-hidden rounded-[var(--radius-xl)] border border-white/10 bg-[radial-gradient(circle_at_50%_34%,rgba(124,58,237,0.24),transparent_38%),linear-gradient(145deg,rgba(255,255,255,0.10),rgba(255,255,255,0.035))] shadow-[0_28px_90px_rgba(2,8,23,0.42)] backdrop-blur-2xl">
      <div className="absolute inset-0 bg-[linear-gradient(rgba(148,163,184,0.10)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.10)_1px,transparent_1px)] bg-[size:34px_34px] opacity-45" />
      <svg
        aria-hidden="true"
        className="absolute inset-0 h-full w-full opacity-70"
        fill="none"
        viewBox="0 0 680 400"
      >
        <path
          d="M108 222 C192 138 250 278 340 196 C430 114 498 214 584 132"
          stroke="url(#flow)"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <path
          d="M124 278 C222 216 294 318 390 252 C486 186 520 258 590 220"
          stroke="rgba(125,211,252,0.28)"
          strokeDasharray="8 10"
          strokeLinecap="round"
          strokeWidth="1.5"
        />
        <defs>
          <linearGradient id="flow" x1="108" x2="584" y1="222" y2="132">
            <stop stopColor="#64748b" stopOpacity="0.2" />
            <stop offset="0.48" stopColor="#a78bfa" stopOpacity="0.76" />
            <stop offset="1" stopColor="#7c3aed" stopOpacity="0.36" />
          </linearGradient>
        </defs>
      </svg>

      <div className="auth-float-slow absolute left-8 top-9 w-44 lg:w-48 rotate-[-7deg] rounded-2xl border border-white/12 bg-slate-900/50 p-4 shadow-[0_22px_70px_rgba(2,8,23,0.38)] backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <span className="text-xs lg:text-[13px] text-slate-400">{tAuth("loanVolume")}</span>
          <WalletCards className="h-4.5 w-4.5 text-primary" />
        </div>
        <p className="mt-3 text-2xl lg:text-3xl font-semibold text-white">$8.4M</p>
        <div className="mt-3 h-1.5 rounded-full bg-white/10">
          <div className="h-1.5 w-2/3 rounded-full bg-primary/80 shadow-[0_0_22px_rgba(167,139,250,0.55)]" />
        </div>
      </div>

      <div className="auth-float-delayed absolute right-10 top-11 w-40 rotate-[8deg] rounded-[var(--radius-lg)] border border-primary/25 bg-white/[0.08] p-4 shadow-[0_20px_62px_rgba(8,47,73,0.32)] backdrop-blur-xl lg:w-44">
        <div className="mb-3 flex items-center gap-2 text-xs text-primary lg:text-[13px]">
          <ShieldCheck className="h-4 w-4" />
          {tAuth("riskShield")}
        </div>
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[var(--radius-lg)] border border-primary/25 bg-primary/10 shadow-[inset_0_1px_20px_rgba(255,255,255,0.08),0_14px_42px_rgba(124,58,237,0.18)] lg:h-18 lg:w-18">
          <span className="text-xl lg:text-2xl font-semibold text-white">92</span>
        </div>
      </div>

      <div className="absolute bottom-9 left-20 w-52 lg:w-56 rotate-[4deg] rounded-2xl border border-white/12 bg-white/[0.07] p-4 shadow-[0_22px_70px_rgba(2,8,23,0.34)] backdrop-blur-xl">
        <div className="mb-3 flex items-center gap-2 text-[13px] lg:text-[14px] font-medium text-white">
          <Network className="h-4 w-4 text-primary" />
          {tAuth("moneyFlow")}
        </div>
        <div className="grid grid-cols-5 items-center gap-2">
          {[0, 1, 2, 3, 4].map((item) => (
            <div
              className="h-3 rounded-full bg-gradient-to-r from-slate-500/40 to-primary/80 shadow-[0_0_18px_rgba(167,139,250,0.25)]"
              key={item}
            />
          ))}
        </div>
        <p className="mt-3 text-xs lg:text-[13px] text-slate-400">{tAuth("settlement")}</p>
      </div>

      <div className="absolute bottom-12 right-20 w-40 lg:w-44 rotate-[-5deg] rounded-2xl border border-white/12 bg-slate-950/38 p-4 shadow-[0_18px_58px_rgba(2,8,23,0.34)] backdrop-blur-xl">
        <p className="text-xs lg:text-[13px] text-slate-400">{tAuth("contractQueue")}</p>
        <div className="mt-3 space-y-1.5">
          <div className="h-2 rounded-full bg-white/40" />
          <div className="h-2 w-4/5 rounded-full bg-white/20" />
          <div className="h-2 w-3/5 rounded-full bg-primary/45" />
        </div>
      </div>

      {[
        "left-[46%] top-[18%]",
        "left-[36%] top-[48%]",
        "left-[68%] top-[51%]",
        "left-[18%] top-[61%]",
        "left-[82%] top-[34%]",
      ].map((position) => (
        <span
          className={`absolute ${position} h-3 w-3 rounded-full border border-primary/45 bg-primary/70 shadow-[0_0_22px_rgba(167,139,250,0.65)]`}
          key={position}
        />
      ))}
    </div>
  );
}
