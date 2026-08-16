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
            "group flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-border bg-card px-2.5 text-xs font-semibold text-muted-foreground shadow-xs transition-colors duration-150 hover:border-primary/35 hover:bg-primary-soft/45 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact && "h-7 px-2 text-[11px]"
          )}
          variant="ghost"
        >
          <Globe className="h-3.5 w-3.5 text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary" />
          <span className="font-semibold transition-colors group-hover:text-foreground">
            {localeShortLabels[locale] || locale.toUpperCase()}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="border-border bg-popover text-popover-foreground shadow-[var(--shadow-sm)]"
      >
        {locales.map((item) => (
          <DropdownMenuItem
            className={cn(
              "flex cursor-pointer items-center justify-between rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium transition duration-150 outline-none focus:bg-primary-soft focus:text-secondary-foreground",
              item === locale && "bg-primary-soft text-secondary-foreground focus:bg-primary-soft"
            )}
            key={item}
            onSelect={() => setLocale(item)}
          >
            <span>{t(localeLabels[item])}</span>
            {item === locale && (
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
