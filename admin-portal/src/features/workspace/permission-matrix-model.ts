import type { RoleCatalogResponse } from "../oversight/types";

const actionLabels = {
  VIEW: "Xem",
  CREATE: "Thêm",
  UPDATE: "Sửa",
  DELETE: "Xóa",
} as const;

// A permission is the editable unit. Several menu actions may share that unit.
export function permissionRows(catalog: RoleCatalogResponse, role: string) {
  const rows = new Map<
    string,
    { key: string; group: string; scopes: string[] }
  >();
  for (const item of catalog.matrix) {
    if (item.roles && !item.roles.includes(role)) continue;
    const actionsByKey = new Map<string, string[]>();
    for (const action of Object.keys(
      actionLabels,
    ) as (keyof typeof actionLabels)[]) {
      const key = item.actions[action];
      if (!key) continue;
      const labels = actionsByKey.get(key) ?? [];
      labels.push(actionLabels[action]);
      actionsByKey.set(key, labels);
    }
    for (const [key, labels] of actionsByKey) {
      const row = rows.get(key) ?? {
        key,
        group: "Quyền truy cập & quản trị",
        scopes: [],
      };
      const scope = `${item.label} (${labels.join(", ")})`;
      if (!row.scopes.includes(scope)) row.scopes.push(scope);
      rows.set(key, row);
    }
  }
  for (const key of catalog.specialPermissions) {
    if (!rows.has(key))
      rows.set(key, { key, group: "Quyền nghiệp vụ riêng", scopes: [] });
  }
  return [...rows.values()];
}

export function changedPermissions(
  original: readonly string[],
  draft: readonly string[],
) {
  const before = new Set(original);
  const after = new Set(draft);
  return [...new Set([...before, ...after])].filter(
    (key) => before.has(key) !== after.has(key),
  );
}

export function togglePermission(
  draft: readonly string[],
  key: string,
  checked: boolean,
) {
  return checked
    ? [...new Set([...draft, key])].sort()
    : draft.filter((item) => item !== key);
}
