"use client";

import { useTranslations } from "next-intl";
import { NotificationBell } from "@/features/workspace/notification-bell";
import { GlobalSearch } from "@/features/global-search/global-search";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Breadcrumbs } from "./breadcrumbs";
import { ThemeToggle } from "./theme-toggle";

export function TopHeader() {
  const tSidebar = useTranslations("sidebar");

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarTrigger className="-ml-1 size-8 text-muted-foreground hover:text-foreground" />
          </TooltipTrigger>
          <TooltipContent side="bottom">{tSidebar("toggleCollapse")}</TooltipContent>
        </Tooltip>
        <Separator className="mx-1 hidden h-4 md:block" orientation="vertical" />
        <div className="hidden min-w-0 sm:block max-w-[160px] md:max-w-[360px] xl:max-w-[480px]">
          <Breadcrumbs />
        </div>
      </div>

      <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2">
        <div className="min-w-0 flex-1 max-w-md lg:max-w-lg">
          <GlobalSearch />
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <NotificationBell />
          <LanguageSwitcher compact />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
