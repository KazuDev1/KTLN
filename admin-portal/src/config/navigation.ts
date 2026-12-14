import {
  Banknote,
  Bot,
  Building2,
  Clock,
  FileCheck2,
  HardDrive,
  History,
  Landmark,
  LayoutDashboard,
  Repeat,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import type { Permission, UserRole } from "@/types/auth";

export interface NavigationItem {
  children?: NavigationItem[];
  href: string;
  icon: LucideIcon;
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
  icon: LucideIcon,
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
    items: [item("/dashboard", LayoutDashboard, "dashboard")],
  },
  {
    titleKey: "groups.users",
    items: [
      item("/borrowers", Users, "borrowers", "USER_READ"),
      item("/investors", Landmark, "investors", "USER_READ"),
      item("/ekyc-reviews", ShieldCheck, "ekycReviews", "USER_READ"),
    ],
  },
  {
    titleKey: "groups.lending",
    items: [
      item("/loans", Wallet, "loans"),
      item("/contracts", FileCheck2, "contracts"),
      item("/ai-assessments", Sparkles, "aiAssessments"),
    ],
  },
  {
    titleKey: "groups.investment",
    items: [
      item("/investments", Banknote, "investments"),
      item("/auto-invest", Repeat, "autoInvest"),
      item("/investor-settlements", Building2, "investorSettlements"),
      item("/payments", Clock, "repayments"),
    ],
  },
  {
    titleKey: "groups.financial",
    items: [
      item("/fineract/savings-accounts", WalletCards, "savingsAccounts"),
      item("/policy-history", History, "policyHistory", "SYSTEM_CONFIG_MANAGE"),
      item("/storage", HardDrive, "storage", "SYSTEM_CONFIG_MANAGE"),
    ],
  },
  {
    titleKey: "groups.configuration",
    items: [
      item("/banking", Landmark, "banking"),
      { href: "/chatbot", icon: Bot, titleKey: "items.chatbot" },
      item("/settings", Settings, "settings", "SYSTEM_CONFIG_MANAGE"),
    ],
  },
  {
    titleKey: "groups.staff",
    items: [
      {
        ...item("/users", UserCheck, "staffAccounts", "USER_READ"),
        roles: ["ADMIN"],
      },
      { ...item("/roles", UserCog, "roles", "USER_MANAGE"), roles: ["ADMIN"] },
    ],
  },
];
