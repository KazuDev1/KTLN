import assert from "node:assert/strict";
import { test } from "node:test";
import { isStaffRoleCatalog } from "../src/features/oversight/staff-role-catalog.ts";

const catalog = () => ({
  permissions: [{ code: "USER_READ" }, { code: "SUPPORT_MANAGE" }],
  roles: [{ code: "EMPLOYEE", permissions: ["USER_READ"], revision: 0 }],
});
test("accepts a backend catalog and changed role grants without a fixed frontend permission mapping", () => {
  const dynamic = catalog();
  assert.equal(isStaffRoleCatalog(dynamic), true);
  dynamic.roles[0].permissions = ["SUPPORT_MANAGE"];
  dynamic.roles[0].revision = 1;
  assert.equal(isStaffRoleCatalog(dynamic), true);
});
test("rejects undeclared keys, duplicates and invalid revisions", () => {
  const invalid = catalog();
  invalid.roles[0].permissions.push("NOT_IN_CATALOG");
  assert.equal(isStaffRoleCatalog(invalid), false);
  const duplicated = catalog();
  duplicated.roles[0].permissions.push("USER_READ");
  assert.equal(isStaffRoleCatalog(duplicated), false);
  const staleContract = catalog();
  delete staleContract.roles[0].revision;
  assert.equal(isStaffRoleCatalog(staleContract), false);
});
