import type { AuthUser, Permission, UserRole } from "@/types/auth";

const adminRoles: UserRole[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "LOAN_OFFICER",
  "RISK_OFFICER",
  "COMPLIANCE_OFFICER",
  "FINANCE_OFFICER",
  "CUSTOMER_SUPPORT",
  "ACCOUNTANT",
  "HR",
];

const adminPermissions: Permission[] = [
  "SYSTEM_CONFIG_MANAGE",
  "USER_CREATE",
  "USER_MANAGE",
  "USER_READ",
  "USER_UPDATE",
];

export function canAccessAdminPortal(user: AuthUser) {
  return (
    user.roles.some((role) => adminRoles.includes(role)) ||
    user.permissions.some((permission) => adminPermissions.includes(permission))
  );
}

export function hasPermission(user: AuthUser | null, permission?: Permission) {
  return !permission || Boolean(user?.permissions.includes(permission));
}
