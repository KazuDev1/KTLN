"use client";

import type { ReactNode } from "react";
import type { Permission } from "@/types/auth";
import { useAuth } from "./auth-context";

export function PermissionGate({
  children,
  permission,
}: {
  children: ReactNode;
  permission?: Permission;
}) {
  const { hasPermission } = useAuth();

  if (!hasPermission(permission)) {
    return null;
  }

  return children;
}
