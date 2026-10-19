import en_workspace from "./messages/en/workspace.json";
import en_auth from "./messages/en/auth.json";
import en_common from "./messages/en/common.json";
import en_dashboard from "./messages/en/dashboard.json";
import en_sidebar from "./messages/en/sidebar.json";
import en_status from "./messages/en/status.json";
import en_table from "./messages/en/table.json";
import en_users from "./messages/en/users.json";
import en_validation from "./messages/en/validation.json";
import en_settings from "./messages/en/settings.json";
import en_audit_logs from "./messages/en/audit-logs.json";
import en_loan_review from "./messages/en/loan-review.json";
import en_customer_directory from "./messages/en/customer-directory.json";
import en_staff from "./messages/en/staff.json";
import en_fineract from "./messages/en/fineract.json";
import en_storage from "./messages/en/storage.json";
import en_oversight from "./messages/en/oversight.json";
import en_policy_history from "./messages/en/policy-history.json";
import vi_workspace from "./messages/vi/workspace.json";
import vi_auth from "./messages/vi/auth.json";
import vi_common from "./messages/vi/common.json";
import vi_dashboard from "./messages/vi/dashboard.json";
import vi_sidebar from "./messages/vi/sidebar.json";
import vi_status from "./messages/vi/status.json";
import vi_table from "./messages/vi/table.json";
import vi_users from "./messages/vi/users.json";
import vi_validation from "./messages/vi/validation.json";
import vi_settings from "./messages/vi/settings.json";
import vi_audit_logs from "./messages/vi/audit-logs.json";
import vi_loan_review from "./messages/vi/loan-review.json";
import vi_customer_directory from "./messages/vi/customer-directory.json";
import vi_staff from "./messages/vi/staff.json";
import vi_fineract from "./messages/vi/fineract.json";
import vi_storage from "./messages/vi/storage.json";
import vi_oversight from "./messages/vi/oversight.json";
import vi_policy_history from "./messages/vi/policy-history.json";

import type { AbstractIntlMessages } from "next-intl";
import type { AppLocale } from "./config";

const messagesByLocale = {
  en: {
    workspace: en_workspace,
    auth: en_auth,
    common: en_common,
    dashboard: en_dashboard,
    sidebar: en_sidebar,
    status: en_status,
    table: en_table,
    users: en_users,
    validation: en_validation,
    settings: en_settings,
    "audit-logs": en_audit_logs,
    "loan-review": en_loan_review,
    "customer-directory": en_customer_directory,
    staff: en_staff,
    fineract: en_fineract,
    storage: en_storage,
    oversight: en_oversight,
    "policy-history": en_policy_history,
  },
  vi: {
    workspace: vi_workspace,
    auth: vi_auth,
    common: vi_common,
    dashboard: vi_dashboard,
    sidebar: vi_sidebar,
    status: vi_status,
    table: vi_table,
    users: vi_users,
    validation: vi_validation,
    settings: vi_settings,
    "audit-logs": vi_audit_logs,
    "loan-review": vi_loan_review,
    "customer-directory": vi_customer_directory,
    staff: vi_staff,
    fineract: vi_fineract,
    storage: vi_storage,
    oversight: vi_oversight,
    "policy-history": vi_policy_history,
  },
} satisfies Record<AppLocale, AbstractIntlMessages>;

export async function loadMessages(locale: AppLocale): Promise<AbstractIntlMessages> {
  return messagesByLocale[locale];
}
