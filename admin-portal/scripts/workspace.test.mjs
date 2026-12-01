import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { navigationGroups } from "../src/config/navigation.ts";
import { visibleNavigation } from "../src/features/auth/config/navigation-access.ts";

test("each menu entry has an existing route and Vietnamese/English messages", () => {
  const vi = JSON.parse(
    readFileSync(
      new URL("../src/i18n/messages/vi/sidebar.json", import.meta.url),
    ),
  );
  const en = JSON.parse(
    readFileSync(
      new URL("../src/i18n/messages/en/sidebar.json", import.meta.url),
    ),
  );
  const paths = new Set();
  for (const group of navigationGroups) {
    for (const catalog of [vi, en])
      assert.ok(catalog.groups[group.titleKey.split(".")[1]]);
    for (const item of group.items) {
      assert.ok(!paths.has(item.href), `duplicate ${item.href}`);
      paths.add(item.href);
      assert.ok(
        existsSync(
          new URL(
            `../src/app/(protected)${item.href}/page.tsx`,
            import.meta.url,
          ),
        ),
        item.href,
      );
      for (const catalog of [vi, en])
        assert.ok(catalog.items[item.titleKey.split(".")[1]], item.titleKey);
    }
  }
});
test("employee menu excludes configuration and staff management", () => {
  const allowed = new Set([
    "USER_READ",
    "FINANCIAL_DATA_READ",
    "SUPPORT_MANAGE",
    "FUNDING_REFUND_RETRY",
  ]);
  const visible = visibleNavigation(navigationGroups, {
    roles: ["EMPLOYEE"],
    permissions: [...allowed],
  })
    .flatMap((g) => g.items)
    .map((i) => i.href);
  for (const path of [
    "/borrowers",
    "/investors",
    "/ekyc-reviews",
  ])
    assert.ok(visible.includes(path));
  for (const path of ["/policy-history", "/settings", "/storage", "/users", "/roles"])
    assert.ok(!visible.includes(path));
});
test("workspace message catalogs have matching keys", () => {
  const vi = JSON.parse(
    readFileSync(
      new URL("../src/i18n/messages/vi/workspace.json", import.meta.url),
    ),
  );
  const en = JSON.parse(
    readFileSync(
      new URL("../src/i18n/messages/en/workspace.json", import.meta.url),
    ),
  );
  function keys(value, prefix = "") {
    return Object.entries(value).flatMap(([key, item]) =>
      typeof item === "object"
        ? keys(item, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    );
  }
  assert.deepEqual(keys(vi).sort(), keys(en).sort());
});
