"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useAuth } from "@/features/auth/auth-context";
import { appToast, showLoginErrorToast } from "@/lib/toast";
import {
  createLoginSchema,
  type LoginFormValues,
} from "../schemas/login.schema";
import { LoadingButton } from "./loading-button";
import { BrandIcon } from "./brand-icon";

export function LoginForm() {
  const router = useRouter();
  const tAuth = useTranslations("auth.login");
  const tCommon = useTranslations("common");
  const tToast = useTranslations("auth.toast");
  const tValidation = useTranslations("validation");
  const { isAuthenticated, isLoading, login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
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
      email: process.env.NODE_ENV === "development" ? "admin@p2p.local" : "",
      password: process.env.NODE_ENV === "development" ? "Admin123456789!" : "",
      remember: false,
    },
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (isAuthenticated) router.replace("/dashboard");
  }, [isAuthenticated, router]);

  async function onSubmit(values: LoginFormValues) {
    try {
      await login(
        { email: values.email, password: values.password },
        { remember: values.remember },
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
    <div className="w-full max-w-[430px]">
      <div className="absolute right-5 top-5 z-20 flex items-center gap-2 sm:right-8 sm:top-8">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
      <div className="rounded-[20px] border border-white bg-white/90 px-6 py-7 shadow-[0_16px_50px_rgba(30,64,175,0.07)] dark:border-[#344b68] dark:bg-[linear-gradient(145deg,rgba(31,49,74,0.98),rgba(25,41,63,0.98))] dark:shadow-[0_24px_70px_rgba(3,10,22,0.3),0_0_64px_rgba(54,115,205,0.1)] sm:px-8 sm:py-8">
        <div className="text-center">
          <BrandIcon size={84} className="mx-auto" />
          <h1 className="mt-3 text-[27px] font-bold tracking-tight text-slate-950 dark:text-white">
            Admin Portal
          </h1>
          <p className="mt-1 text-[15px] text-slate-500 dark:text-slate-400">
            Hệ thống quản trị nền tảng P2P Lending
          </p>
        </div>

        <form
          className="mt-7 space-y-4"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
        >
          <div className="space-y-2">
            <label
              className="text-sm font-semibold text-slate-800 dark:text-slate-200"
              htmlFor="email"
            >
              {tAuth("email")}
            </label>
            <div className="relative">
              <Mail
                aria-hidden="true"
                className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              />
              <Input
                aria-describedby={errors.email ? "email-error" : undefined}
                aria-invalid={Boolean(errors.email)}
                autoComplete="email"
                className="h-[46px] rounded-[10px] border-slate-200 bg-white pl-11 text-sm text-slate-900 shadow-none placeholder:text-slate-400 hover:border-blue-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/20 focus-visible:ring-offset-0 dark:border-[#3a506d] dark:bg-[#14243a] dark:text-slate-100 dark:placeholder:text-slate-400 dark:hover:border-blue-400/70"
                id="email"
                placeholder="Nhập email của bạn"
                type="email"
                {...register("email")}
              />
            </div>
            {errors.email ? (
              <p className="text-sm text-red-600" id="email-error">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                className="text-sm font-semibold text-slate-800 dark:text-slate-200"
                htmlFor="password"
              >
                {tAuth("password")}
              </label>
            </div>
            <div className="relative">
              <LockKeyhole
                aria-hidden="true"
                className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              />
              <Controller
                control={control}
                name="password"
                render={({ field }) => (
                  <Input
                    {...field}
                    aria-describedby={
                      errors.password ? "password-error" : undefined
                    }
                    aria-invalid={Boolean(errors.password)}
                    autoComplete="current-password"
                    className="h-[46px] rounded-[10px] border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-900 shadow-none placeholder:text-slate-400 hover:border-blue-300 focus-visible:border-blue-500 focus-visible:ring-blue-500/20 focus-visible:ring-offset-0 dark:border-[#3a506d] dark:bg-[#14243a] dark:text-slate-100 dark:placeholder:text-slate-400 dark:hover:border-blue-400/70"
                    id="password"
                    placeholder="Nhập mật khẩu"
                    type={showPassword ? "text" : "password"}
                  />
                )}
              />
              <button
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                onClick={() => setShowPassword((shown) => !shown)}
                type="button"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
            {errors.password ? (
              <p className="text-sm text-red-600" id="password-error">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5 sm:gap-3">
            <label className="flex min-w-0 cursor-pointer items-center gap-2 text-sm leading-5 text-slate-700 dark:text-slate-300 sm:gap-2.5">
              <input
                className="m-0 h-4 w-4 shrink-0 rounded border-slate-300 accent-blue-600 focus:ring-blue-500 sm:h-[18px] sm:w-[18px]"
                type="checkbox"
                {...register("remember")}
              />
              <span>{tAuth("remember")}</span>
            </label>
          </div>

          <LoadingButton
            className="flex h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border-0 bg-gradient-to-r from-blue-700 to-blue-500 text-sm font-semibold text-white shadow-none transition hover:from-blue-800 hover:to-blue-600"
            loading={isSubmitting || isLoading}
            type="submit"
          >
            {tAuth("button")}
          </LoadingButton>
        </form>
        <div className="mt-6 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200 dark:bg-[#3a506d]" />
          <span className="flex shrink-0 items-center gap-2">
            <ShieldCheck className="h-4 w-4" />
            Chỉ dành cho nhân sự được ủy quyền
          </span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-[#3a506d]" />
        </div>
      </div>
      <p className="mt-5 text-center text-xs text-slate-400 lg:hidden">
        {tCommon("app.copyright")}
      </p>
    </div>
  );
}
