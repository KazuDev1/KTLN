import type { ComponentType, SVGProps } from "react";
import {
  ArrowsRightLeftIcon,
  BanknotesIcon,
  BuildingLibraryIcon,
  ChartPieIcon,
  ClockIcon,
  Cog6ToothIcon,
  DocumentCheckIcon,
  DocumentTextIcon,
  FingerPrintIcon,
  ShieldCheckIcon,
  UserGroupIcon,
  UsersIcon,
  WalletIcon,
} from "@heroicons/react/24/solid";
import type { Permission, UserRole } from "@/types/auth";

export interface NavigationItem {
  children?: NavigationItem[];
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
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
  icon: ComponentType<SVGProps<SVGSVGElement>>,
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
    items: [item("/dashboard", ChartPieIcon, "dashboard")],
  },
  {
    titleKey: "groups.users",
    items: [
      item("/borrowers", UsersIcon, "borrowers", "USER_READ"),
      item("/investors", BanknotesIcon, "investors", "USER_READ"),
    ],
  },
  {
    titleKey: "groups.lending",
    items: [
      item("/loan-applications", DocumentTextIcon, "loanApplications"),
      item("/contracts", DocumentCheckIcon, "contracts"),
    ],
  },
  {
    titleKey: "groups.investment",
    items: [
      item("/investments", BanknotesIcon, "investments"),
      item("/investor-exits", ArrowsRightLeftIcon, "investorExits"),
      item("/investor-settlements", BuildingLibraryIcon, "investorSettlements"),
    ],
  },
  {
    titleKey: "groups.financial",
    items: [
      item("/payments", ClockIcon, "repayments"),
      item("/fineract/savings-accounts", WalletIcon, "savingsAccounts"),
    ],
  },
  {
    titleKey: "groups.verification",
    items: [item("/ekyc-reviews", FingerPrintIcon, "ekycReviews", "USER_READ")],
  },
  {
    titleKey: "groups.configuration",
    items: [
      item("/policy-history", ClockIcon, "policyHistory", "SYSTEM_CONFIG_MANAGE"),
      item("/settings", Cog6ToothIcon, "settings", "SYSTEM_CONFIG_MANAGE"),
      item("/storage", BuildingLibraryIcon, "storage", "SYSTEM_CONFIG_MANAGE"),
    ],
  },
  {
    titleKey: "groups.staff",
    items: [
      {
        ...item("/users", ShieldCheckIcon, "staffAccounts", "USER_READ"),
        roles: ["ADMIN"],
      },
      { ...item("/roles", UserGroupIcon, "roles", "USER_MANAGE"), roles: ["ADMIN"] },
    ],
  },
];
