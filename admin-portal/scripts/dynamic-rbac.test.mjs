import assert from "node:assert/strict";
import { test } from "node:test";
import {
  changedPermissions,
  permissionRows,
  togglePermission,
} from "../src/features/workspace/permission-matrix-model.ts";
import {
  visibleNavigation,
  canAccessPath,
} from "../src/features/auth/config/navigation-access.ts";
import { navigationGroups } from "../src/config/navigation.ts";

const employee = {
  actorType: "STAFF",
  roles: ["EMPLOYEE"],
  permissions: ["USER_READ", "SUPPORT_MANAGE"],
};
test("toggling one permission leaves all other permissions unchanged and cancelling restores the original set", () => {
  const saved = ["USER_READ"];
  const draft = togglePermission(
    togglePermission(saved, "SUPPORT_MANAGE", true),
    "SUPPORT_MANAGE",
    true,
  );
  assert.deepEqual(saved, ["USER_READ"]);
  assert.equal(changedPermissions(saved, draft).length, 1);
  assert.deepEqual(togglePermission(draft, "SUPPORT_MANAGE", false), saved);
});

test("each actual permission has one editable row even when many menus and actions share it", () => {
  const catalog = {
    matrix: [
      {
        id: "dashboard",
        label: "Tổng quan",
        actions: { VIEW: "FINANCIAL_DATA_READ" },
      },
      {
        id: "loans",
        label: "Khoản vay",
        actions: { VIEW: "FINANCIAL_DATA_READ" },
      },
      {
        id: "support",
        label: "Hỗ trợ",
        actions: {
          VIEW: "SUPPORT_MANAGE",
          CREATE: "SUPPORT_MANAGE",
          UPDATE: "SUPPORT_MANAGE",
        },
      },
      {
        id: "staff",
        label: "Nhân viên",
        roles: ["ADMIN"],
        actions: { CREATE: "USER_CREATE" },
      },
    ],
    specialPermissions: [
      "DISBURSEMENT_APPROVE",
      "DISBURSEMENT_APPROVE",
      "SUPPORT_MANAGE",
    ],
  };
  const rows = permissionRows(catalog, "ADMIN");
  assert.deepEqual(
    rows.map(({ key }) => key),
    [
      "FINANCIAL_DATA_READ",
      "SUPPORT_MANAGE",
      "USER_CREATE",
      "DISBURSEMENT_APPROVE",
    ],
  );
  assert.deepEqual(rows[0].scopes, ["Tổng quan (Xem)", "Khoản vay (Xem)"]);
  assert.deepEqual(rows[1].scopes, ["Hỗ trợ (Xem, Thêm, Sửa)"]);
  assert.ok(
    !permissionRows(catalog, "EMPLOYEE").some(
      ({ key }) => key === "USER_CREATE",
    ),
  );
  const saved = rows.map(({ key }) => key);
  const draft = togglePermission(saved, "FINANCIAL_DATA_READ", false);
  assert.deepEqual(changedPermissions(saved, draft), ["FINANCIAL_DATA_READ"]);
  assert.ok(draft.includes("SUPPORT_MANAGE"));
  assert.ok(draft.includes("USER_CREATE"));
  assert.ok(draft.includes("DISBURSEMENT_APPROVE"));
});
test("employee sidebar follows backend permissions and hides staff administration", () => {
  const groups = visibleNavigation(navigationGroups, employee);
  const paths = groups.flatMap((group) => group.items.map((item) => item.href));
  for (const path of ["/borrowers", "/investors", "/ekyc-reviews"])
    assert.ok(paths.includes(path));
  for (const path of ["/users", "/roles", "/dashboard", "/settings"])
    assert.ok(!paths.includes(path));
  assert.ok(groups.every((group) => group.items.length));
});
test("direct URL access and CREATE are checked against the same permissions and role restrictions", () => {
  assert.equal(canAccessPath(navigationGroups, employee, "/roles"), false);
  assert.equal(canAccessPath(navigationGroups, employee, "/users/new"), false);
  assert.equal(canAccessPath(navigationGroups, employee, "/dashboard"), false);
  assert.equal(
    canAccessPath(navigationGroups, employee, "/loans/loan-1"),
    false,
  );
  assert.equal(
    canAccessPath(navigationGroups, employee, "/users/customer-1/ekyc"),
    true,
  );
  assert.equal(
    canAccessPath(navigationGroups, employee, "/unknown-protected-route"),
    false,
  );
  const admin = { ...employee, roles: ["ADMIN"] };
  assert.equal(canAccessPath(navigationGroups, admin, "/dashboard"), false);
  assert.equal(canAccessPath(navigationGroups, admin, "/users/new"), false);
  assert.equal(
    canAccessPath(
      navigationGroups,
      { ...admin, permissions: [...admin.permissions, "USER_CREATE"] },
      "/users/new",
    ),
    true,
  );
});
test("a changed permission set removes sidebar groups and blocks an already open URL", () => {
  const before = {
    ...employee,
    permissions: [...employee.permissions, "FINANCIAL_DATA_READ"],
  };
  assert.equal(
    canAccessPath(navigationGroups, before, "/loan-applications/loan-1"),
    true,
  );
  assert.equal(
    canAccessPath(navigationGroups, employee, "/loan-applications/loan-1"),
    false,
  );
  assert.deepEqual(
    visibleNavigation(navigationGroups, { ...employee, permissions: [] }),
    [],
  );
});
