import type { RoleCatalogResponse } from "./types";

export const FIXED_STAFF_ROLE_PERMISSIONS = {
  ADMIN: [
    "SUPPORT_MANAGE",
    "SYSTEM_CONFIG_MANAGE",
    "USER_CREATE",
    "USER_MANAGE",
    "USER_READ",
    "USER_UPDATE",
    "FINANCIAL_DATA_READ",
    "DISBURSEMENT_APPROVE",
    "DISBURSEMENT_RETRY",
    "FINANCIAL_ORCHESTRATION",
    "FUNDING_RETRY",
    "FUNDING_REFUND_RETRY",
    "INVESTMENT_REFUND",
    "INVESTOR_RETURN_RECONCILE",
  ],
  EMPLOYEE: [
    "SUPPORT_MANAGE",
    "USER_READ",
    "FINANCIAL_DATA_READ",
    "FUNDING_REFUND_RETRY",
  ],
} as const;

const expectedPermissionCodes = [
  ...new Set(Object.values(FIXED_STAFF_ROLE_PERMISSIONS).flat()),
].sort();

function sameCodes(actual: string[], expected: readonly string[]) {
  if (actual.length !== expected.length) return false;
  const sortedActual = [...actual].sort();
  const sortedExpected = [...expected].sort();
  return sortedActual.every((code, index) => code === sortedExpected[index]);
}

export function matchesFixedStaffRbacBaseline(catalog: RoleCatalogResponse) {
  if (
    !sameCodes(
      catalog.roles.map((role) => role.code),
      Object.keys(FIXED_STAFF_ROLE_PERMISSIONS),
    ) ||
    !sameCodes(
      catalog.permissions.map((permission) => permission.code),
      expectedPermissionCodes,
    )
  ) {
    return false;
  }

  return catalog.roles.every((role) => {
    if (!(role.code in FIXED_STAFF_ROLE_PERMISSIONS)) return false;
    const expected =
      FIXED_STAFF_ROLE_PERMISSIONS[
        role.code as keyof typeof FIXED_STAFF_ROLE_PERMISSIONS
      ];
    return sameCodes(role.permissions, expected);
  });
}
