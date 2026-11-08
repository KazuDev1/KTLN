"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Image from "next/image";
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
    <div className="w-full">
      <div className="fixed right-4 top-4 z-50 flex items-center gap-2 sm:right-6 sm:top-6">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>
      <div className="rounded-2xl border border-border bg-card px-6 py-7 shadow-[var(--shadow-sm)] sm:px-8 sm:py-8">
        <div className="text-center">
          <span className="relative mx-auto block h-12 w-[168px] overflow-hidden">
            <Image
              alt="PERA P2P Lending"
              className="absolute left-1/2 top-1/2 h-[86px] w-[258px] max-w-none -translate-x-1/2 -translate-y-1/2 dark:hidden"
              height={724}
              priority
              src="/pera-wordmark-color.png"
              width={2172}
            />
            <Image
              alt="PERA P2P Lending"
              className="absolute left-1/2 top-1/2 hidden h-[86px] w-[258px] max-w-none -translate-x-1/2 -translate-y-1/2 dark:block"
              height={724}
              priority
              src="/pera-wordmark-dark.png"
              width={2172}
            />
          </span>
          <p className="mt-3 text-sm text-muted-foreground">
            Hệ thống quản trị nền tảng P2P Lending
          </p>
        </div>

        <form
          className="mt-6 space-y-4"
          onSubmit={handleSubmit(onSubmit)}
          noValidate
        >
          <div className="space-y-1.5">
            <label
              className="text-sm font-semibold text-foreground dark:text-slate-200"
              htmlFor="email"
            >
              {tAuth("email")}
            </label>
            <div className="relative">
              <Mail
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <Input
                aria-describedby={errors.email ? "email-error" : undefined}
                aria-invalid={Boolean(errors.email)}
                autoComplete="email"
                className="h-11 rounded-[8px] border-border bg-card pl-10 text-sm text-foreground shadow-none placeholder:text-muted-foreground hover:border-primary/60 focus-visible:border-primary focus-visible:ring-primary/20 focus-visible:ring-offset-0"
                id="email"
                placeholder="Nhập email của bạn"
                type="email"
                {...register("email")}
              />
            </div>
            {errors.email ? (
              <p className="text-xs text-red-600 dark:text-red-400" id="email-error">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <label
                className="text-sm font-semibold text-foreground dark:text-slate-200"
                htmlFor="password"
              >
                {tAuth("password")}
              </label>
            </div>
            <div className="relative">
              <LockKeyhole
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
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
                    className="h-11 rounded-[8px] border-border bg-card pl-10 pr-11 text-sm text-foreground shadow-none placeholder:text-muted-foreground hover:border-primary/60 focus-visible:border-primary focus-visible:ring-primary/20 focus-visible:ring-offset-0"
                    id="password"
                    placeholder="Nhập mật khẩu"
                    type={showPassword ? "text" : "password"}
                  />
                )}
              />
              <button
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                onClick={() => setShowPassword((shown) => !shown)}
                type="button"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {errors.password ? (
              <p className="text-xs text-red-600 dark:text-red-400" id="password-error">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          <LoadingButton
            className="!mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-[8px] border-0 bg-primary text-sm font-semibold text-primary-foreground shadow-none transition hover:bg-primary-hover"
            loading={isSubmitting || isLoading}
            type="submit"
          >
            {tAuth("button")}
          </LoadingButton>
        </form>

        <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          <span className="flex shrink-0 items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            Chỉ dành cho nhân sự được ủy quyền
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>
      </div>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        {tCommon("app.copyright")}
      </p>
    </div>
  );
}
