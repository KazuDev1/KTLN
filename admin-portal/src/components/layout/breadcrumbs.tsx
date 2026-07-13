"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { navigationGroups } from "@/config/navigation";

const titleKeyByHref = new Map(
  navigationGroups.flatMap((group) =>
    group.items.map((item) => [item.href, item.titleKey] as const),
  ),
);

export function Breadcrumbs() {
  const pathname = usePathname();
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");
  const segments = pathname.split("/").filter(Boolean);

  return (
    <nav aria-label="Breadcrumb" className="hidden items-center text-sm md:flex">
      <Link className="text-muted-foreground hover:text-foreground" href="/">
        {tCommon("app.admin")}
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const isLast = index === segments.length - 1;

        return (
          <span className="flex items-center" key={href}>
            <ChevronRight className="mx-2 h-4 w-4 text-muted-foreground" />
            {isLast ? (
              <span className="font-medium text-foreground">
                {tSidebar(titleKeyByHref.get(href) ?? "items.dashboard")}
              </span>
            ) : (
              <Link className="text-muted-foreground hover:text-foreground" href={href}>
                {tSidebar(titleKeyByHref.get(href) ?? "items.dashboard")}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
