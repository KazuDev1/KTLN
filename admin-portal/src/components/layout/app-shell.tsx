"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  ProtectedRoute,
  RoutePermissionGate,
} from "@/features/auth/protected-route";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AiChatWidget } from "@/features/ai-chat/ai-chat-widget";
import { cn } from "@/lib/utils";
import { AppSidebar } from "./sidebar";
import { TopHeader } from "./top-header";
import { BreadcrumbProvider } from "./breadcrumb-context";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <ProtectedRoute>
      <BreadcrumbProvider>
        <SidebarProvider className="h-svh w-full overflow-hidden bg-background text-foreground">
          <AppSidebar />
          <SidebarInset className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <TopHeader />
            <div
              className={cn(
                "flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overflow-x-clip scrollbar-thin",
                pathname === "/dashboard" ? "" : "admin-standard-screen",
              )}
            >
              <RoutePermissionGate>{children}</RoutePermissionGate>
              <AiChatWidget />
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </ProtectedRoute>
  );
}
