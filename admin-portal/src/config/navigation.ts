import {
  FileSearch,
  FileSignature,
  Fingerprint,
  Gauge,
  HandCoins,
  HardDrive,
  History,
  PiggyBank,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Boxes,
  ReceiptText,
  WalletCards,
  ArrowLeftRight,
  Handshake,
} from "lucide-react";
import type { Permission, UserRole } from "@/types/auth";

export interface NavigationItem {
  children?: NavigationItem[];
  href: string;
  icon: typeof Gauge;
  permission?: Permission;
  roles?: UserRole[];
  titleKey: string;
}

export interface NavigationGroup {
  items: NavigationItem[];
  titleKey: string;
}

const item = (
  href: string,
  icon: typeof Gauge,
  titleKey: string,
  permission: Permission = "FINANCIAL_DATA_READ",
): NavigationItem => ({
  href,
  icon,
  titleKey: `items.${titleKey}`,
  permission,
});
export const navigationGroups: NavigationGroup[] = [
  {
    titleKey: "groups.overview",
    items: [item("/dashboard", Gauge, "dashboard")],
  },
  {
    titleKey: "groups.users",
    items: [
      item("/borrowers", Users, "borrowers", "USER_READ"),
      item("/investors", PiggyBank, "investors", "USER_READ"),
    ],
  },
  {
    titleKey: "groups.lending",
    items: [
      item("/loan-applications", FileSearch, "loanApplications"),
      item("/contracts", FileSignature, "contracts"),
    ],
  },
  {
    titleKey: "groups.investment",
    items: [
      item("/investments", HandCoins, "investments"),
      item("/investor-exits", ArrowLeftRight, "investorExits"),
      item("/investor-settlements", Handshake, "investorSettlements"),
    ],
  },
  {
    titleKey: "groups.financial",
    items: [
      item("/payments", History, "repayments"),
      item("/fineract/savings-accounts", WalletCards, "savingsAccounts"),
    ],
  },
  {
    titleKey: "groups.verification",
    items: [item("/ekyc-reviews", Fingerprint, "ekycReviews", "USER_READ")],
  },
  {
    titleKey: "groups.support",
    items: [
      item("/support", Handshake, "support", "SUPPORT_MANAGE"),
      item("/notifications", ReceiptText, "notifications"),
    ],
  },
  {
    titleKey: "groups.reports",
    items: [item("/reports", ReceiptText, "reports")],
  },
  {
    titleKey: "groups.monitoring",
    items: [
      item("/jobs", Gauge, "jobs", "SYSTEM_CONFIG_MANAGE"),
      item("/sync-drift", History, "syncDrift", "SYSTEM_CONFIG_MANAGE"),
      item("/blockchain", Boxes, "blockchain"),
      item("/audit-logs", History, "auditLogs", "SYSTEM_CONFIG_MANAGE"),
    ],
  },
  {
    titleKey: "groups.fineract",
    items: [
      item("/fineract/users", Users, "fineractUsers"),
      item("/fineract/loan-products", Boxes, "loanProducts"),
      item("/fineract/savings-products", PiggyBank, "savingsProducts"),
      item("/fineract/charges", ReceiptText, "charges"),
    ],
  },
  {
    titleKey: "groups.configuration",
    items: [
      item("/documents", FileSearch, "documents", "SYSTEM_CONFIG_MANAGE"),
      item("/policy-history", History, "policyHistory", "SYSTEM_CONFIG_MANAGE"),
      item("/settings", Settings, "settings", "SYSTEM_CONFIG_MANAGE"),
      item("/storage", HardDrive, "storage", "SYSTEM_CONFIG_MANAGE"),
    ],
  },
  {
    titleKey: "groups.staff",
    items: [
      {
        ...item("/users", ShieldCheck, "staffAccounts", "USER_READ"),
        roles: ["ADMIN"],
      },
      { ...item("/roles", UserCog, "roles", "USER_MANAGE"), roles: ["ADMIN"] },
    ],
  },
];
