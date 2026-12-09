"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronsUpDown, LogOut, Settings } from "lucide-react";
import { navigationGroups } from "@/config/navigation";
import { PermissionGate } from "@/features/auth/permission-gate";
import { useAuth } from "@/features/auth/auth-context";
import { visibleNavigation } from "@/features/auth/config/navigation-access";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar as ShadcnSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";

const sidebarGroups = navigationGroups.filter(
  (group) => group.titleKey !== "groups.staff" && group.titleKey !== "groups.financial",
);

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");
  const { logout, user } = useAuth();
  const { isMobile, state, setOpenMobile } = useSidebar();

  const groups = visibleNavigation(sidebarGroups, user);
  const displayName = user?.fullName?.trim() || user?.name?.trim() || "Admin";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "AD";

  const handleSignOut = () => {
    logout();
    router.replace("/auth/login");
  };

  return (
    <ShadcnSidebar collapsible="icon" variant="sidebar">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="h-10 hover:bg-transparent active:bg-transparent group-data-[collapsible=icon]:justify-center"
              size="lg"
              tooltip="PERA P2P Lending"
            >
              <Link
                href="/dashboard"
                onClick={() => {
                  if (isMobile) setOpenMobile(false);
                }}
              >
                {state === "collapsed" && !isMobile ? (
                  <Image
                    alt="PERA P2P Lending"
                    className="size-7 shrink-0 object-contain"
                    height={32}
                    priority
                    src="/p2p-brand-icon.png"
                    width={32}
                  />
                ) : (
                  <span className="relative block h-9 w-[112px] shrink-0 overflow-hidden">
                    <Image
                      alt="PERA P2P Lending"
                      className="pointer-events-none absolute left-1/2 top-1/2 h-[58px] w-[174px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain dark:hidden"
                      height={724}
                      priority
                      src="/pera-wordmark-color.png"
                      width={2172}
                    />
                    <Image
                      alt="PERA P2P Lending"
                      className="pointer-events-none absolute left-1/2 top-1/2 hidden h-[58px] w-[174px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain dark:block"
                      height={724}
                      priority
                      src="/pera-wordmark-dark.png"
                      width={2172}
                    />
                  </span>
                )}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="sidebar-scrollbar py-2">
        {groups.map((group) => (
          <SidebarGroup key={group.titleKey} className="py-1.5">
            {group.titleKey !== "groups.overview" ? (
              <SidebarGroupLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {tSidebar(group.titleKey)}
              </SidebarGroupLabel>
            ) : null}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : item.href === "/loans"
                        ? pathname === "/loans" ||
                          pathname.startsWith("/loans/") ||
                          pathname === "/loan-applications" ||
                          pathname.startsWith("/loan-applications/")
                        : pathname === item.href ||
                          pathname.startsWith(`${item.href}/`);
                  const label = tSidebar(item.titleKey);

                  return (
                    <PermissionGate key={item.href} permission={item.permission}>
                      <SidebarMenuItem>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={label}
                        >
                          <Link
                            aria-current={isActive ? "page" : undefined}
                            href={item.href}
                            onClick={() => {
                              if (isMobile) setOpenMobile(false);
                            }}
                          >
                            <item.icon className="size-4 shrink-0" />
                            <span>{label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </PermissionGate>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarSeparator className="mx-0" />

      <SidebarFooter className="p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  size="lg"
                  tooltip={displayName}
                >
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold text-sidebar-foreground">
                      {displayName}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {user?.email ?? ""}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-56 rounded-lg"
                side={isMobile ? "bottom" : "right"}
                sideOffset={8}
              >
                <DropdownMenuLabel className="p-2 font-normal">
                  <div className="flex items-center gap-2.5 text-left text-sm">
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">{displayName}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {user?.email ?? ""}
                      </span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <PermissionGate permission="SYSTEM_CONFIG_MANAGE">
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      if (isMobile) setOpenMobile(false);
                      router.push("/settings");
                    }}
                  >
                    <Settings className="size-4 text-muted-foreground" />
                    <span>{tSidebar("items.settings")}</span>
                  </DropdownMenuItem>
                </PermissionGate>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onSelect={handleSignOut}
                >
                  <LogOut className="size-4" />
                  <span>{tCommon("actions.signOut")}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </ShadcnSidebar>
  );
}

export { AppSidebar as Sidebar };
