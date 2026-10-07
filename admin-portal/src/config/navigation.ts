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
    items: [{ href: "/dashboard", icon: Gauge, titleKey: "items.dashboard" }],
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
      {
        href: "/investments",
        icon: HandCoins,
        titleKey: "items.investments",
      },
      {
        href: "/investor-exits",
        icon: ArrowLeftRight,
        permission: "FINANCIAL_DATA_READ",
        titleKey: "items.investorExits",
      },
      {
        href: "/investor-settlements",
        icon: Handshake,
        permission: "FINANCIAL_DATA_READ",
        titleKey: "items.investorSettlements",
      },
      {
        href: "/contracts",
        icon: FileSignature,
        titleKey: "items.contracts",
      },
      {
        href: "/payments",
        icon: History,
        titleKey: "items.repayments",
      },
    ],
    titleKey: "groups.lending",
  },
  {
    items: [
      {
        href: "/ekyc-reviews",
        icon: Fingerprint,
        titleKey: "items.ekycReviews",
      },
    ],
    titleKey: "groups.verification",
  },
  {
    items: [
      { href: "/fineract/users", icon: Users, permission: "FINANCIAL_DATA_READ", titleKey: "items.fineractUsers" },
      { href: "/fineract/loan-products", icon: Boxes, permission: "FINANCIAL_DATA_READ", titleKey: "items.loanProducts" },
      { href: "/fineract/savings-products", icon: PiggyBank, permission: "FINANCIAL_DATA_READ", titleKey: "items.savingsProducts" },
      { href: "/fineract/savings-accounts", icon: WalletCards, permission: "FINANCIAL_DATA_READ", titleKey: "items.savingsAccounts" },
      { href: "/fineract/charges", icon: ReceiptText, permission: "FINANCIAL_DATA_READ", titleKey: "items.charges" },
    ],
    titleKey: "groups.fineract",
  },
  {
    items: [
      {
        href: "/users",
        icon: ShieldCheck,
        permission: "USER_MANAGE",
        titleKey: "items.staffAccounts",
      },
      {
        href: "/roles",
        icon: UserCog,
        permission: "USER_MANAGE",
        titleKey: "items.roles",
      },
      {
        href: "/audit-logs",
        icon: History,
        permission: "SYSTEM_CONFIG_MANAGE",
        titleKey: "items.auditLogs",
      },
      {
        href: "/storage",
        icon: HardDrive,
        permission: "SYSTEM_CONFIG_MANAGE",
        titleKey: "items.storage",
      },
      { href: "/settings", permission: "SYSTEM_CONFIG_MANAGE", icon: Settings, titleKey: "items.settings" },
    ],
    titleKey: "groups.system",
  },
];
