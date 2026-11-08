"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import { Menu } from "lucide-react";
import { NotificationBell } from "@/features/workspace/notification-bell";
import { Button } from "@/components/ui/button";
import { GlobalSearch } from "@/features/global-search/global-search";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { Breadcrumbs } from "./breadcrumbs";
import { MobileSidebar } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";

export function TopHeader() {
  const t = useTranslations("common");
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/60 bg-card px-4 backdrop-blur-md lg:px-6">
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Trigger asChild>
          <Button aria-label={t("header.openNavigation")} className="lg:hidden rounded-[8px]" size="icon" variant="ghost">
            <Menu className="h-5 w-5" />
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-background/80 lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 lg:hidden">
            <MobileSidebar onClose={() => setMobileOpen(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div className="hidden min-w-0 shrink-0 md:block max-w-[480px] xl:max-w-[600px]">
        <Breadcrumbs />
      </div>
      <div className="ml-auto min-w-0 max-w-2xl flex-1">
        <GlobalSearch />
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <NotificationBell />
        <LanguageSwitcher compact />
        <ThemeToggle />
      </div>
    </header>
  );
}
