"use client";

import { Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { locales } from "@/i18n/config";
import { useLocalePreference } from "@/i18n/provider";

const localeLabels: Record<string, string> = {
  en: "language.english",
  vi: "language.vietnamese",
  ja: "language.japanese",
  ko: "language.korean",
  zh: "language.chinese",
};

const localeShortLabels: Record<string, string> = {
  en: "EN",
  vi: "VI",
  ja: "JA",
  ko: "KO",
  zh: "ZH",
};

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const t = useTranslations("common");
  const { locale, setLocale } = useLocalePreference();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={t("language.label")}
          className={cn(
            "group flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-300 transition-all duration-200 hover:border-cyan-200/25 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-200/40",
            compact && "h-7 px-2 text-[11px]"
          )}
          variant="ghost"
        >
          <Globe className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-cyan-200 group-focus-visible:text-cyan-200" />
          <span className="font-semibold transition-colors group-hover:text-white">
            {localeShortLabels[locale] || locale.toUpperCase()}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="border-white/10 bg-slate-950/90 text-slate-100 shadow-[0_10px_32px_rgba(2,8,23,0.35)] backdrop-blur-xl"
      >
        {locales.map((item) => (
          <DropdownMenuItem
            className={cn(
              "flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition duration-150 focus:bg-white/10 focus:text-white outline-none",
              item === locale && "bg-cyan-500/10 text-cyan-200 focus:bg-cyan-500/15 focus:text-cyan-200"
            )}
            key={item}
            onSelect={() => setLocale(item)}
          >
            <span>{t(localeLabels[item])}</span>
            {item === locale && (
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.85)]" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
