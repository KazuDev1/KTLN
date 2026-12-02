"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  UserRound,
} from "lucide-react";
import { navigationGroups } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { PermissionGate } from "@/features/auth/permission-gate";
import { useAuth } from "@/features/auth/auth-context";
import { visibleNavigation } from "@/features/auth/config/navigation-access";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const sidebarGroups = navigationGroups.filter(
  (group) => group.titleKey !== "groups.staff" && group.titleKey !== "groups.financial",
);

export function Sidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      className={cn(
        "group relative hidden h-screen shrink-0 border-r border-border-subtle bg-sidebar text-sidebar-foreground transition-[width] duration-300 lg:sticky lg:top-0 lg:flex lg:flex-col",
        collapsed ? "w-16" : "w-[272px]",
      )}
    >
      <SidebarContent collapsed={collapsed} onToggle={onToggle} isMobile={false} />
    </aside>
  );
}

export function MobileSidebar({ onClose }: { onClose: () => void }) {
  return (
    <div className="h-full w-80 border-r border-border bg-sidebar text-sidebar-foreground">
      <SidebarContent collapsed={false} onToggle={onClose} isMobile={true} />
    </div>
  );
}

function SidebarContent({
  collapsed,
  onToggle,
  isMobile = false,
}: {
  collapsed: boolean;
  onToggle: () => void;
  isMobile?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");
  const { logout, user } = useAuth();
  const groups = visibleNavigation(sidebarGroups, user);
  const displayName = "Admin";
  const handleSignOut = () => {
    logout();
    router.replace("/auth/login");
  };

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "relative flex h-16 items-center px-2",
          collapsed ? "justify-center" : "justify-between",
        )}
      >
        {collapsed ? (
          <button
            aria-label="Mở rộng thanh điều hướng"
            className="flex h-10 w-10 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            onClick={onToggle}
            title="Mở rộng thanh điều hướng"
            type="button"
          >
            <PanelLeftOpen aria-hidden="true" className="h-5 w-5" />
          </button>
        ) : (
          <Link
            className="absolute left-1/2 flex -translate-x-1/2 items-center"
            href="/"
          >
            <span className="relative h-11 w-[132px] shrink-0 overflow-hidden">
              <Image
                alt="PERA P2P Lending"
                className="absolute left-1/2 top-1/2 h-[67px] w-[202px] max-w-none -translate-x-1/2 -translate-y-1/2 dark:hidden"
                height={724}
                priority
                src="/pera-wordmark-color.png"
                width={2172}
              />
              <Image
                alt="PERA P2P Lending"
                className="absolute left-1/2 top-1/2 hidden h-[67px] w-[202px] max-w-none -translate-x-1/2 -translate-y-1/2 dark:block"
                height={724}
                priority
                src="/pera-wordmark-dark.png"
                width={2172}
              />
            </span>
          </Link>
        )}
        {!isMobile && !collapsed ? (
          <button
            onClick={onToggle}
            className="absolute right-0 top-1/2 flex h-9 w-9 -translate-y-1/2 shrink-0 items-center justify-center rounded-lg text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            aria-label="Thu gọn thanh điều hướng"
            title="Thu gọn"
          >
            <PanelLeftClose className="h-5 w-5" />
          </button>
        ) : isMobile ? (
          <Button
            aria-label={tSidebar("toggleCollapse")}
            className="absolute right-2 top-1/2 -translate-y-1/2"
            onClick={onToggle}
            size="icon"
            variant="ghost"
          >
            <PanelLeftClose className="h-3 w-3" />
          </Button>
        ) : null}
      </div>
      <Separator />
      <div className="flex-1 overflow-y-auto sidebar-scrollbar px-3 pt-3 pb-3">
        {groups.map((group) => (
          <section className="mb-1" key={group.titleKey}>
            {!collapsed && group.titleKey !== "groups.overview" ? (
              <h2 className="mb-1 px-3 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {tSidebar(group.titleKey)}
              </h2>
            ) : null}
            <div className="space-y-0">
              {group.items.map((item) => {
                const isActive =
                  item.href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);

                return (
                  <PermissionGate key={item.href} permission={item.permission}>
                    <Link
                      className={cn(
                        "relative flex min-h-9 items-center gap-3 rounded-md px-3 text-base font-medium text-sidebar-foreground/90 transition-all hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                        isActive &&
                          "border border-transparent bg-gradient-to-r from-primary/10 to-sidebar-accent font-semibold text-primary shadow-none before:absolute before:left-1 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-primary before:content-['']",
                        collapsed && "justify-center px-0",
                      )}
                      href={item.href}
                    >
                      <item.icon className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed ? <span>{tSidebar(item.titleKey)}</span> : null}
                    </Link>
                  </PermissionGate>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="shrink-0 border-t border-border-subtle px-3 py-2">
        <div
          className={cn(
            "flex min-h-11 items-center gap-2.5",
            collapsed && "justify-center",
          )}
        >
          {collapsed ? (
            <button
              aria-label={tCommon("actions.signOut")}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700 active:bg-red-100 active:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 dark:hover:bg-red-950/40 dark:hover:text-red-300 dark:active:bg-red-950/60 dark:active:text-red-300"
              onClick={handleSignOut}
              title={tCommon("actions.signOut")}
              type="button"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <UserRound className="h-4 w-4" />
            </div>
          )}
          {!collapsed ? (
            <div className="min-w-0 flex-1 text-center leading-tight">
              <p className="truncate text-base font-semibold text-sidebar-foreground">
                {displayName}
              </p>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {user?.email ?? ""}
              </p>
            </div>
          ) : null}
          {!collapsed ? (
            <button
              aria-label={tCommon("actions.signOut")}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700 active:bg-red-100 active:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 dark:hover:bg-red-950/40 dark:hover:text-red-300 dark:active:bg-red-950/60 dark:active:text-red-300"
              onClick={handleSignOut}
              title={tCommon("actions.signOut")}
              type="button"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
