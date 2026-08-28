"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, ChevronDown, LogOut, Menu, Search, ShieldCheck, User } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
      <div className="flex-1 min-w-0 mr-2">
        <Breadcrumbs />
      </div>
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
            <Button className="gap-2.5 px-2.5 py-1.5 h-auto border border-border-subtle bg-card hover:bg-muted/80 rounded-full sm:rounded-lg transition-colors" variant="ghost">
              <Avatar className="h-8 w-8 bg-primary/10 text-primary font-semibold">
                <AvatarFallback className="bg-transparent text-primary text-xs font-semibold">{initials}</AvatarFallback>
              </Avatar>
              <div className="hidden flex-col items-start text-left md:flex">
                <span className="text-xs font-semibold leading-tight text-foreground">{displayName}</span>
                <span className="text-[11px] text-muted-foreground leading-tight">{user?.roles?.[0] ?? "Administrator"}</span>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden md:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 p-1.5 shadow-lg border border-border">
            <div className="flex items-center gap-3 px-2 py-2 mb-1 rounded-md bg-muted/40">
              <Avatar className="h-9 w-9 border border-primary/30 shrink-0">
                <AvatarFallback className="bg-primary/20 text-primary font-bold text-sm">{initials}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-semibold text-foreground truncate">{displayName}</span>
                <span className="text-[11px] text-muted-foreground truncate">{user?.email ?? t("header.noSession")}</span>
              </div>
            </div>
            
            <DropdownMenuSeparator />

            <DropdownMenuItem className="gap-2.5 py-2 cursor-pointer focus:bg-primary/10 focus:text-primary rounded-md" onClick={() => router.push("/settings")}>
              <User className="h-4 w-4 text-muted-foreground" />
              <span>{t("header.profile")}</span>
            </DropdownMenuItem>

            <DropdownMenuItem className="gap-2.5 py-2 cursor-pointer focus:bg-primary/10 focus:text-primary rounded-md" onClick={() => router.push("/settings")}>
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              <span>{t("header.security")}</span>
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem
              className="gap-2.5 py-2 cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive rounded-md"
              onSelect={handleSignOut}
            >
              <LogOut className="h-4 w-4 text-destructive" />
              <span className="font-medium">{t("actions.signOut")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
