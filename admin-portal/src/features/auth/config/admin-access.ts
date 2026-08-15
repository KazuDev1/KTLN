import type { AuthUser, Permission, UserRole } from "@/types/auth";

const adminRoles: UserRole[] = [
  "ADMIN",
  "EMPLOYEE",
];

export function canAccessAdminPortal(user: AuthUser) {
  return user.actorType === "STAFF" && user.roles.some((role) => adminRoles.includes(role));
}

export function hasPermission(user: AuthUser | null, permission?: Permission) {
  return !permission || Boolean(user?.permissions.includes(permission));
}
