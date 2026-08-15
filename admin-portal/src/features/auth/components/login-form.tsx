"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Landmark, LockKeyhole, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useAuth } from "@/features/auth/auth-context";
import { appToast, showLoginErrorToast } from "@/lib/toast";
import { createLoginSchema, type LoginFormValues } from "../schemas/login.schema";
import { LoadingButton } from "./loading-button";
import { PasswordField } from "./password-field";

export function LoginForm() {
  const router = useRouter();
  const tAuth = useTranslations("auth.login");
  const tCommon = useTranslations("common");
  const tToast = useTranslations("auth.toast");
  const tValidation = useTranslations("validation");
  const { isAuthenticated, isLoading, login } = useAuth();
  const loginSchema = useMemo(
    () => createLoginSchema((key) => tValidation(key)),
    [tValidation],
  );
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<LoginFormValues>({
    defaultValues: {
      email: "admin@p2p.local",
      password: "P2pAdmin!2026#Review",
      remember: false,
    },
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isAuthenticated, router]);

  async function onSubmit(values: LoginFormValues) {
    try {
      await login(
        {
          email: values.email,
          password: values.password,
        },
        {
          remember: values.remember,
        },
      );
      appToast.success({
        description: tToast("successDescription"),
        title: tToast("successTitle"),
      });
      router.replace("/dashboard");
    } catch (caughtError) {
      showLoginErrorToast(
        caughtError instanceof Error
          ? caughtError.message
          : tToast("invalidDescription"),
        {
          forbiddenDescription: tToast("forbiddenDescription"),
          forbiddenTitle: tToast("forbiddenTitle"),
          invalidDescription: tToast("invalidDescription"),
          invalidTitle: tToast("invalidTitle"),
          networkDescription: tToast("networkDescription"),
          networkTitle: tToast("networkTitle"),
          sessionExpiredDescription: tToast("sessionExpiredDescription"),
          sessionExpiredTitle: tToast("sessionExpiredTitle"),
        },
      );
    }
  }

  return (
    <div className="w-full max-w-[560px] mx-auto">
      <div className="mb-5 flex items-center gap-3 lg:hidden">
        <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/[0.08] shadow-[0_14px_40px_rgba(8,47,73,0.32)] backdrop-blur-xl">
          <div className="absolute inset-x-1 top-1 h-3 rounded-full bg-white/20 blur-sm" />
          <Landmark className="relative h-4 w-4 text-cyan-100" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white">{tCommon("app.brand")}</p>
          <p className="text-xs text-slate-400">{tCommon("app.enterprisePortal")}</p>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[1.6rem] border border-white/12 bg-white/[0.075] p-6 lg:p-7 shadow-[0_28px_88px_rgba(2,8,23,0.40)] backdrop-blur-2xl">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-cyan-100/50 to-transparent" />
        <div className="pointer-events-none absolute -right-20 -top-24 h-52 w-52 rounded-full bg-cyan-300/10 blur-3xl" />

        <div className="absolute right-4 top-4 z-20">
          <LanguageSwitcher />
        </div>

        <div className="mb-6 space-y-4">
          <div className="hidden items-center gap-3 lg:flex">
            <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/[0.08] shadow-[0_14px_42px_rgba(8,47,73,0.32)] backdrop-blur-xl">
              <div className="absolute inset-x-1 top-1 h-3 rounded-full bg-white/20 blur-sm" />
              <Landmark className="relative h-4 w-4 text-cyan-100" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">{tCommon("app.brand")}</p>
              <p className="text-xs text-slate-400">{tCommon("app.portal")}</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200/15 bg-cyan-200/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-cyan-100">
              <ShieldCheck className="h-3 w-3" />
              {tAuth("badge")}
            </div>
            <h1 className="text-[1.75rem] lg:text-[1.9rem] font-semibold leading-tight tracking-normal text-white">
              {tAuth("title")}
            </h1>
            <p className="text-sm lg:text-[15px] leading-relaxed text-slate-400">
              {tAuth("subtitle")}
            </p>
          </div>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="space-y-1.5">
            <label className="text-sm lg:text-[15px] font-medium text-slate-200" htmlFor="email">
              {tAuth("email")}
            </label>
            <Input
              aria-describedby={errors.email ? "email-error" : undefined}
              aria-invalid={Boolean(errors.email)}
              autoComplete="email"
              className="h-11 text-sm lg:text-[15px] border-white/12 bg-slate-950/35 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_28px_rgba(2,8,23,0.16)] transition duration-200 placeholder:text-slate-500 hover:border-cyan-100/25 hover:bg-slate-950/45 focus-visible:border-cyan-200/45 focus-visible:ring-cyan-200/30"
              id="email"
              placeholder="admin@company.com"
              type="email"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-sm text-red-300" id="email-error">
                {errors.email.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <label className="text-sm lg:text-[15px] font-medium text-slate-200" htmlFor="password">
                {tAuth("password")}
              </label>
              <Link
                className="text-sm lg:text-[15px] text-slate-400 transition hover:text-cyan-100"
                href="#"
              >
                {tAuth("forgotPassword")}
              </Link>
            </div>
            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <PasswordField
                  describedBy={errors.password ? "password-error" : undefined}
                  error={Boolean(errors.password)}
                  id="password"
                  inputClassName="h-11 text-sm lg:text-[15px] border-white/12 bg-slate-950/35 pr-11 text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_28px_rgba(2,8,23,0.16)] transition duration-200 placeholder:text-slate-500 hover:border-cyan-100/25 hover:bg-slate-950/45 focus-visible:border-cyan-200/45 focus-visible:ring-cyan-200/30"
                  toggleClassName="right-1 top-1 text-slate-400 hover:bg-white/10 hover:text-cyan-100"
                  {...field}
                />
              )}
            />
            {errors.password ? (
              <p className="text-sm text-red-300" id="password-error">
                {errors.password.message}
              </p>
            ) : null}
          </div>
          <label className="flex items-center gap-2 text-sm lg:text-[15px] text-slate-400">
            <input
              className="h-4 w-4 rounded border-white/20 bg-slate-950/40 accent-cyan-200"
              type="checkbox"
              {...register("remember")}
            />
            {tAuth("remember")}
          </label>
          <LoadingButton
            className="h-11 w-full text-sm lg:text-[15px] font-semibold border border-cyan-100/15 bg-[linear-gradient(180deg,rgba(125,211,252,0.95),rgba(59,130,246,0.92))] text-slate-950 shadow-[0_14px_32px_rgba(14,165,233,0.20),inset_0_1px_0_rgba(255,255,255,0.45)] transition duration-200 hover:-translate-y-0.5 hover:bg-[linear-gradient(180deg,rgba(165,243,252,0.98),rgba(96,165,250,0.95))] active:translate-y-0 active:shadow-[0_8px_22px_rgba(14,165,233,0.16),inset_0_2px_8px_rgba(15,23,42,0.16)]"
            loading={isSubmitting || isLoading}
            type="submit"
          >
            {tAuth("button")}
          </LoadingButton>
        </form>

        <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-slate-950/26 px-3 py-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <LockKeyhole className="h-3.5 w-3.5 text-cyan-200" />
            <span>{tAuth("encryptedSession")}</span>
          </div>
          <span>{tCommon("app.version")}</span>
        </div>
      </div>

      <p className="mt-4 text-center text-[11px] text-slate-500">
        {tCommon("app.copyright")}
      </p>
    </div>
  );
}
