import assert from "node:assert/strict";
import test from "node:test";
import {
  FIXED_STAFF_ROLE_PERMISSIONS,
  matchesFixedStaffRbacBaseline,
} from "../src/features/oversight/staff-rbac-baseline.ts";

const permissionCodes = [
  ...new Set(Object.values(FIXED_STAFF_ROLE_PERMISSIONS).flat()),
];

function baselineCatalog() {
  return {
    roles: Object.entries(FIXED_STAFF_ROLE_PERMISSIONS).map(
      ([code, permissions]) => ({
        code,
        description: "",
        permissions: [...permissions],
        staffCount: 0,
        activeStaffCount: 0,
      }),
    ),
    permissions: permissionCodes.map((code) => ({ code, description: "" })),
    p2pRoles: [],
  };
}

test("accepts the fixed two-role permission catalog", () => {
  assert.equal(matchesFixedStaffRbacBaseline(baselineCatalog()), true);
});

test("detects changed permissions or extra staff roles", () => {
  const changedPermission = baselineCatalog();
  changedPermission.roles
    .find((role) => role.code === "EMPLOYEE")
    .permissions.push("USER_MANAGE");
  assert.equal(matchesFixedStaffRbacBaseline(changedPermission), false);

  const extraRole = baselineCatalog();
  extraRole.roles.push({
    code: "SUPERVISOR",
    description: "",
    permissions: [],
    staffCount: 0,
    activeStaffCount: 0,
  });
  assert.equal(matchesFixedStaffRbacBaseline(extraRole), false);
});
