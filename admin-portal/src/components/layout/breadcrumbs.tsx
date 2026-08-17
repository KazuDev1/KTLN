"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { navigationGroups } from "@/config/navigation";
import { Button } from "@/components/ui/button";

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

/** Display the full ID. */
function shortId(id: string): string {
  return id;
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");
  const tLoanReview = useTranslations("loan-review");
  const segments = pathname.split("/").filter(Boolean);

  // Build breadcrumb items, merging dynamic ID segments into their parent.
  const items: { href: string; label: string; fullLabel?: string; isLink: boolean }[] = [
    { href: "/", label: tCommon("app.admin"), isLink: true },
  ];

  let skip = false;
  segments.forEach((segment, index) => {
    if (skip) { skip = false; return; }
    const href = `/${segments.slice(0, index + 1).join("/")}`;
    const isLast = index === segments.length - 1;
    const navTitleKey = titleKeyByHref.get(href);

    if (!navTitleKey && isDynamicId(segment)) {
      // Dynamic ID segment: merge it with the previous segment's label.
      const parentLabel = items.length > 1 ? items[items.length - 1].label : "";
      // Replace last item as a link to parent, then add this as current page.
      if (items.length > 1) items[items.length - 1].isLink = true;
      items.push({
        href,
        label: `${parentLabel} / ${shortId(segment)}`,
        fullLabel: segment,
        isLink: false,
      });
      return;
    }

    // Check if next segment is a dynamic ID that belongs to this route.
    const nextSegment = segments[index + 1];
    const nextHref = nextSegment ? `/${segments.slice(0, index + 2).join("/")}` : null;
    const nextIsId = nextSegment && !titleKeyByHref.get(nextHref ?? "") && isDynamicId(nextSegment);

    if (navTitleKey) {
      const navLabel = tSidebar(navTitleKey);
      if (isLast) {
        items.push({ href, label: navLabel, isLink: false });
      } else if (nextIsId) {
        // This segment will be the parent part in the merged next item.
        items.push({ href, label: navLabel, isLink: true });
      } else {
        items.push({ href, label: navLabel, isLink: !isLast });
      }
    } else {
      // Unknown segment (no nav entry, not a dynamic ID) – show as-is.
      const detailLabel = tLoanReview.has?.("detailTitle") ? tLoanReview("detailTitle") : segment;
      items.push({ href, label: detailLabel, isLink: !isLast });
    }
  });

  const parentItem = items.length > 2 ? items[items.length - 2] : null;
  const isDetailPage = items.length > 2 && parentItem && parentItem.isLink && parentItem.href !== "/";

  return (
    <div className="hidden items-center justify-between gap-4 text-sm md:flex min-w-0">
      <nav aria-label="Breadcrumb" className="flex items-center text-sm min-w-0">
        {items.map((item, index) => (
          <span className="flex items-center" key={item.href}>
            {index > 0 && <ChevronRight className="mx-2 h-4 w-4 text-muted-foreground shrink-0" />}
            {item.isLink ? (
              <Link className="text-muted-foreground hover:text-foreground truncate" href={item.href}>
                {item.label}
              </Link>
            ) : (
              <span
                className="font-medium text-foreground truncate"
                title={item.fullLabel ?? undefined}
              >
                {item.label}
              </span>
            )}
          </span>
        ))}
      </nav>
      {isDetailPage && parentItem ? (
        <Button
          asChild
          size="sm"
          variant="outline"
          className="h-7 px-2.5 text-xs gap-1.5 shrink-0 border border-border bg-card shadow-2xs hover:bg-muted"
        >
          <Link href={parentItem.href}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{tCommon.has?.("actions.back") ? tCommon("actions.back") : "Quay lại"}</span>
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
