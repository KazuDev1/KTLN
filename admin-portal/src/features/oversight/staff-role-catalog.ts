import type { RoleCatalogResponse } from "./types";

export function isStaffRoleCatalog(catalog: RoleCatalogResponse) {
  const codes = catalog.permissions.map((permission) => permission.code);
  const known = new Set(codes);
  return (
    known.size === codes.length &&
    codes.every((key) => key.length > 0) &&
    catalog.roles.length > 0 &&
    new Set(catalog.roles.map((role) => role.code)).size ===
      catalog.roles.length &&
    catalog.roles.every(
      (role) =>
        Array.isArray(role.permissions) &&
        new Set(role.permissions).size === role.permissions.length &&
        role.permissions.every((key) => known.has(key)) &&
        Number.isSafeInteger(role.revision) &&
        role.revision! >= 0,
    )
  );
}
