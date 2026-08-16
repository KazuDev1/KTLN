"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, Menu, Search } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { Breadcrumbs } from "./breadcrumbs";
import { MobileSidebar } from "./sidebar";
import { ThemeToggle } from "./theme-toggle";

export function TopHeader() {
  const router = useRouter();
  const t = useTranslations("common");
  const [mobileOpen, setMobileOpen] = useState(false);
  const { logout, user } = useAuth();
  const displayName = user?.name ?? user?.email ?? t("header.operator");
  const initials = displayName.slice(0, 2).toUpperCase();

  const handleSignOut = () => {
    logout();
    router.replace("/auth/login");
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border-subtle bg-background/90 px-4 backdrop-blur-md lg:px-6">
      <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <Dialog.Trigger asChild>
          <Button aria-label={t("header.openNavigation")} className="lg:hidden" size="icon" variant="ghost">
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
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-2">
        <div className="relative hidden w-80 md:block">
          <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder={t("header.searchPlaceholder")} />
        </div>
        <Button aria-label={t("header.notifications")} size="icon" variant="ghost">
          <Bell className="h-4 w-4" />
        </Button>
        <LanguageSwitcher compact />
        <ThemeToggle />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="gap-2" variant="ghost">
              <Avatar>
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
              <span className="hidden text-sm md:inline">{displayName}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{user?.email ?? t("header.noSession")}</DropdownMenuLabel>
            <DropdownMenuItem>{t("header.profile")}</DropdownMenuItem>
            <DropdownMenuItem>{t("header.security")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={handleSignOut}>
              {t("actions.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
