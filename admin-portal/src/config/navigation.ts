import {
  Activity,
  BadgeDollarSign,
  BarChart3,
  BookOpenCheck,
  BriefcaseBusiness,
  CircleDollarSign,
  FileCheck2,
  FileClock,
  FileSearch,
  Fingerprint,
  Gauge,
  History,
  Landmark,
  LifeBuoy,
  PiggyBank,
  ReceiptText,
  ScrollText,
  Settings,
  ShieldCheck,
  ShieldQuestion,
  TrendingUp,
  Users,
  WalletCards,
} from "lucide-react";
import type { Permission } from "@/types/auth";

export interface NavigationItem {
  children?: NavigationItem[];
  href: string;
  icon: typeof Gauge;
  permission?: Permission;
  titleKey: string;
}

export interface NavigationGroup {
  items: NavigationItem[];
  titleKey: string;
}

export const navigationGroups: NavigationGroup[] = [
  {
    items: [{ href: "/", icon: Gauge, titleKey: "items.dashboard" }],
    titleKey: "groups.overview",
  },
  {
    items: [
      {
        href: "/borrowers",
        icon: Users,
        titleKey: "items.borrowers",
      },
      { href: "/investors", icon: PiggyBank, titleKey: "items.investors" },
    ],
    titleKey: "groups.users",
  },
  {
    items: [
      {
        href: "/loan-applications",
        icon: FileSearch,
        titleKey: "items.loanApplications",
      },
      { href: "/loans", icon: BriefcaseBusiness, titleKey: "items.loans" },
      { href: "/repayments", icon: FileClock, titleKey: "items.repayments" },
      { href: "/contracts", icon: ScrollText, titleKey: "items.contracts" },
    ],
    titleKey: "groups.lending",
  },
  {
    items: [
      { href: "/investments", icon: BadgeDollarSign, titleKey: "items.investments" },
      { href: "/portfolios", icon: BookOpenCheck, titleKey: "items.portfolios" },
      { href: "/returns", icon: TrendingUp, titleKey: "items.returns" },
    ],
    titleKey: "groups.investment",
  },
  {
    items: [
      {
        href: "/risk-reviews",
        icon: ShieldQuestion,
        permission: "USER_READ",
        titleKey: "items.riskReviews",
      },
      { href: "/ekyc-reviews", icon: FileCheck2, titleKey: "items.ekycReviews" },
      { href: "/suspicious-cases", icon: Activity, titleKey: "items.suspiciousCases" },
    ],
    titleKey: "groups.riskCompliance",
  },
  {
    items: [
      { href: "/wallets", icon: WalletCards, titleKey: "items.wallets" },
      {
        href: "/transactions",
        icon: ReceiptText,
        permission: "USER_READ",
        titleKey: "items.transactions",
      },
      { href: "/reconciliation", icon: BarChart3, titleKey: "items.reconciliation" },
    ],
    titleKey: "groups.finance",
  },
  {
    items: [
      { href: "/support-tickets", icon: LifeBuoy, titleKey: "items.tickets" },
      {
        href: "/users",
        icon: ShieldCheck,
        permission: "USER_MANAGE",
        titleKey: "items.staffAccounts",
      },
      { href: "/roles", icon: Fingerprint, permission: "USER_MANAGE", titleKey: "items.roles" },
      {
        href: "/audit-logs",
        icon: History,
        permission: "SYSTEM_CONFIG_MANAGE",
        titleKey: "items.auditLogs",
      },
      { href: "/settings", icon: Settings, titleKey: "items.settings" },
    ],
    titleKey: "groups.system",
  },
];
