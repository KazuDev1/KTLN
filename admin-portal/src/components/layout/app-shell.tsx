"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  ProtectedRoute,
  RoutePermissionGate,
} from "@/features/auth/protected-route";
import { Sidebar } from "./sidebar";
import { TopHeader } from "./top-header";
import { BreadcrumbProvider } from "./breadcrumb-context";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  return (
    <ProtectedRoute>
      <BreadcrumbProvider>
        <div className="h-screen w-screen overflow-hidden bg-background text-foreground">
          <div className="flex h-full w-full overflow-hidden">
            <Sidebar
              collapsed={collapsed}
              onToggle={() => setCollapsed((value) => !value)}
            />
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
              <TopHeader />
              <div className={`flex-1 min-h-0 overflow-y-auto scrollbar-thin flex flex-col ${pathname === "/dashboard" ? "" : "admin-standard-screen"}`}>
                <RoutePermissionGate>{children}</RoutePermissionGate>
              </div>
            </div>
          </div>
        </div>
      </BreadcrumbProvider>
    </ProtectedRoute>
  );
}
