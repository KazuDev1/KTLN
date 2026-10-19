"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Landmark,
  PanelLeftClose,
} from "lucide-react";
import * as Collapsible from "@radix-ui/react-collapsible";
import { navigationGroups } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { PermissionGate } from "@/features/auth/permission-gate";
import { useAuth } from "@/features/auth/auth-context";
import { visibleNavigation } from "@/features/auth/config/navigation-access";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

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
        collapsed ? "w-[72px]" : "w-72",
      )}
    >
      <SidebarContent
        collapsed={collapsed}
        onToggle={onToggle}
        isMobile={false}
      />

      <button
        onClick={onToggle}
        className={cn(
          "absolute top-5 -right-3 z-50 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-sidebar text-sidebar-foreground shadow-xs transition-all duration-200",
          "opacity-0 group-hover:opacity-100 focus:opacity-100",
          "hover:scale-105 hover:border-primary/35 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-sm",
        )}
        aria-label={
          collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"
        }
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5" />
        ) : (
          <ChevronLeft className="h-3.5 w-3.5" />
        )}
      </button>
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
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");
  const { user } = useAuth();
  const groups = visibleNavigation(navigationGroups, user);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-3">
        <Link className="flex items-center gap-2" href="/">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-sidebar-primary text-sidebar-primary-foreground shadow-xs">
            <Landmark className="h-5 w-5" />
          </span>
          {!collapsed ? (
            <span className="text-sm font-semibold">
              {tCommon("app.brand")}
            </span>
          ) : null}
        </Link>
        {isMobile ? (
          <Button
            aria-label={tSidebar("toggleCollapse")}
            onClick={onToggle}
            size="icon"
            variant="ghost"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
      <Separator />
      <div className="flex-1 overflow-y-auto sidebar-scrollbar px-3 py-3">
        {groups.map((group) => (
          <div className="mb-4" key={group.titleKey}>
            {!collapsed ? (
              <p className="mb-2 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {tSidebar(group.titleKey)}
              </p>
            ) : null}
            <div className="space-y-1">
              {group.items.map((item) => (
                <PermissionGate key={item.href} permission={item.permission}>
                  {item.children?.length ? (
                    <Collapsible.Root>
                      <Collapsible.Trigger asChild>
                        <button className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                          <item.icon className="h-4 w-4" />
                          {!collapsed ? (
                            <>
                              <span className="flex-1 text-left">
                                {tSidebar(item.titleKey)}
                              </span>
                              <ChevronDown className="h-4 w-4" />
                            </>
                          ) : null}
                        </button>
                      </Collapsible.Trigger>
                    </Collapsible.Root>
                  ) : (
                    <Link
                      className={cn(
                        "group flex items-center gap-2 rounded-[var(--radius-sm)] border border-transparent px-2.5 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                        (item.href === "/dashboard"
                          ? pathname === "/dashboard"
                          : pathname === item.href ||
                            pathname.startsWith(`${item.href}/`)) &&
                          "border-primary/10 bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-xs",
                      )}
                      href={item.href}
                    >
                      <item.icon className="h-4 w-4" />
                      {!collapsed ? (
                        <span>{tSidebar(item.titleKey)}</span>
                      ) : null}
                    </Link>
                  )}
                </PermissionGate>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!collapsed ? (
        <div className="border-t border-border p-3 text-xs text-muted-foreground">
          {tCommon("system.status")}:{" "}
          <span className="font-medium text-success">
            {tCommon("system.operational")}
          </span>
        </div>
      ) : null}
    </div>
  );
}
