import type { AbstractIntlMessages } from "next-intl";
import type { AppLocale } from "./config";

const namespaceLoaders = {
  en: {
    auth: () => import("./messages/en/auth.json"),
    common: () => import("./messages/en/common.json"),
    dashboard: () => import("./messages/en/dashboard.json"),
    sidebar: () => import("./messages/en/sidebar.json"),
    status: () => import("./messages/en/status.json"),
    table: () => import("./messages/en/table.json"),
    users: () => import("./messages/en/users.json"),
    validation: () => import("./messages/en/validation.json"),
    settings: () => import("./messages/en/settings.json"),
    "audit-logs": () => import("./messages/en/audit-logs.json"),
    "loan-review": () => import("./messages/en/loan-review.json"),
    "customer-directory": () => import("./messages/en/customer-directory.json"),
    staff: () => import("./messages/en/staff.json"),
    fineract: () => import("./messages/en/fineract.json"),
    storage: () => import("./messages/en/storage.json"),
    oversight: () => import("./messages/en/oversight.json"),
  },
  vi: {
    auth: () => import("./messages/vi/auth.json"),
    common: () => import("./messages/vi/common.json"),
    dashboard: () => import("./messages/vi/dashboard.json"),
    sidebar: () => import("./messages/vi/sidebar.json"),
    status: () => import("./messages/vi/status.json"),
    table: () => import("./messages/vi/table.json"),
    users: () => import("./messages/vi/users.json"),
    validation: () => import("./messages/vi/validation.json"),
    settings: () => import("./messages/vi/settings.json"),
    "audit-logs": () => import("./messages/vi/audit-logs.json"),
    "loan-review": () => import("./messages/vi/loan-review.json"),
    "customer-directory": () => import("./messages/vi/customer-directory.json"),
    staff: () => import("./messages/vi/staff.json"),
    fineract: () => import("./messages/vi/fineract.json"),
    storage: () => import("./messages/vi/storage.json"),
    oversight: () => import("./messages/vi/oversight.json"),
  },
} satisfies Record<AppLocale, Record<string, () => Promise<{ default: object }>>>;

export async function loadMessages(locale: AppLocale): Promise<AbstractIntlMessages> {
  const entries = await Promise.all(
    Object.entries(namespaceLoaders[locale]).map(async ([namespace, loader]) => [
      namespace,
      (await loader()).default,
    ]),
  );

  return Object.fromEntries(entries) as AbstractIntlMessages;
}
