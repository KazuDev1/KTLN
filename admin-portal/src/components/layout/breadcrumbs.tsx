"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { navigationGroups } from "@/config/navigation";
import { useCurrentBreadcrumbLabel } from "./breadcrumb-context";

const titleKeyByHref = new Map(
  navigationGroups.flatMap((group) =>
    group.items.map((item) => [item.href, item.titleKey] as const),
  ),
);

/** Heuristic: a segment that has no nav entry and resembles a UUID or numeric ID is a dynamic route child. */
function isDynamicId(segment: string): boolean {
  // UUID v4 or any hex-dominated segment (e.g. d26c8434-9a77-4a59-88ee-0edfe8412939)
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(segment) || /^\d+$/.test(segment);
}

/** Localized labels for structural (non-navigation) path segments. */
const STATIC_SEGMENT_KEYS: Record<string, string> = {
  ekyc: "items.ekycReviews",
  new: "items.createStaff",
};

function prettifySegment(segment: string): string {
  const decoded = decodeURIComponent(segment);
  return decoded.charAt(0).toUpperCase() + decoded.slice(1);
}

interface BreadcrumbItem {
  fullLabel?: string;
  href: string;
  isLink: boolean;
  label: string;
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const tSidebar = useTranslations("sidebar");
  const tUsers = useTranslations("users");
  const currentBreadcrumbLabel = useCurrentBreadcrumbLabel();
  const segments = pathname.split("/").filter(Boolean);
  const isUserDetail =
    segments.length === 2 &&
    (segments[0] === "borrowers" || segments[0] === "investors");
  const isLoanDetail =
    segments.length === 2 && segments[0] === "loan-applications";

  const items: BreadcrumbItem[] = [];

  let skip = false;
  segments.forEach((segment, index) => {
    if (skip) { skip = false; return; }
    const href = `/${segments.slice(0, index + 1).join("/")}`;
    const isLast = index === segments.length - 1;
    const navTitleKey = titleKeyByHref.get(href);

    if (isUserDetail && index === 0) {
      items.push({ href, label: tUsers("breadcrumbs.users"), isLink: true });
      return;
    }

    if (isUserDetail && index === 1) {
      if (currentBreadcrumbLabel) {
        items.push({
          href,
          fullLabel: currentBreadcrumbLabel,
          label: currentBreadcrumbLabel,
          isLink: false,
        });
      }
      return;
    }

    if (isLoanDetail && index === 1) {
      if (currentBreadcrumbLabel) {
        items.push({
          href,
          fullLabel: currentBreadcrumbLabel,
          label: currentBreadcrumbLabel,
          isLink: false,
        });
      }
      return;
    }

    if (!navTitleKey && isDynamicId(segment)) {
      // Dynamic ID segment: show the bare identifier as the current page.
      if (items.length > 0) items[items.length - 1].isLink = true;
      items.push({
        href,
        fullLabel: segment,
        isLink: false,
        label: segment,
      });
      return;
    }

    if (navTitleKey) {
      items.push({ href, label: tSidebar(navTitleKey), isLink: !isLast });
      return;
    }

    const staticLabelKey = STATIC_SEGMENT_KEYS[segment.toLowerCase()];
    if (staticLabelKey) {
      items.push({ href, label: tSidebar(staticLabelKey), isLink: !isLast });
      return;
    }

    items.push({ href, label: prettifySegment(segment), isLink: !isLast });
  });

  return (
    <div className="hidden items-center text-sm md:flex">
      <nav aria-label="Đường dẫn điều hướng" className="flex items-center whitespace-nowrap text-sm">
        {items.map((item, index) => (
          <span className="flex items-center min-w-0" key={item.href}>
            {index > 0 && <ChevronRight className="mx-1.5 h-3.5 w-3.5 text-muted-foreground shrink-0" />}
            {item.isLink ? (
              <Link className="text-muted-foreground hover:text-foreground whitespace-nowrap" href={item.href}>
                {item.label}
              </Link>
            ) : (
              <span
                className="font-medium text-foreground whitespace-nowrap"
                title={item.fullLabel ?? undefined}
              >
                {item.label}
              </span>
            )}
          </span>
        ))}
      </nav>
    </div>
  );
}
