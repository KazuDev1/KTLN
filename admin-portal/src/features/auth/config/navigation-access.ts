import type { AuthUser } from "@/types/auth";
import type { NavigationGroup, NavigationItem } from "@/config/navigation";

export function canAccessNavigation(
  user: AuthUser | null,
  item: NavigationItem,
) {
  return Boolean(
    user &&
    (!item.permission || user.permissions.includes(item.permission)) &&
    (!item.roles || item.roles.some((role) => user.roles.includes(role))),
  );
}

export function visibleNavigation(
  groups: NavigationGroup[],
  user: AuthUser | null,
): NavigationGroup[] {
  const filter = (items: NavigationItem[]): NavigationItem[] =>
    items.flatMap((item) => {
      const children = item.children ? filter(item.children) : undefined;
      if (!canAccessNavigation(user, item) || (children && !children.length))
        return [];
      return [{ ...item, children }];
    });
  return groups
    .map((group) => ({ ...group, items: filter(group.items) }))
    .filter((group) => group.items.length > 0);
}

export function canAccessPath(
  groups: NavigationGroup[],
  user: AuthUser | null,
  path: string,
): boolean {
  path = path
    .replace(/\/$/, "")
    .replace(/^\/loan-applications(?=\/|$)/, "/loans");
  if (/^\/users\/[^/]+\/ekyc$/.test(path)) path = "/ekyc-reviews";
  const flatten = (items: NavigationItem[]): NavigationItem[] =>
    items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
  const item = flatten(groups.flatMap((group) => group.items))
    .filter((entry) => path === entry.href || path.startsWith(`${entry.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (!item) return false;
  if (
    (path === "/users/new" || path.startsWith("/users/new/")) &&
    !user?.permissions.includes("USER_CREATE")
  )
    return false;
  return canAccessNavigation(user, item);
}
