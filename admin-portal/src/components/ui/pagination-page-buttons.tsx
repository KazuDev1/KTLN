"use client";

import { Button } from "@/components/ui/button";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";

export function PaginationPageButtons({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  return getPaginationPages(page, totalPages).map((pageItem, idx) =>
    typeof pageItem === "number" ? (
      <Button
        className={cn(
          "h-8 min-w-8 px-2 text-xs font-medium",
          pageItem !== page && "hidden sm:inline-flex",
          pageItem === page
            ? "bg-primary font-semibold text-primary-foreground shadow-xs"
            : "hover:bg-muted",
        )}
        key={pageItem}
        onClick={() => onPageChange(pageItem)}
        size="sm"
        variant={pageItem === page ? "default" : "outline"}
      >
        {pageItem}
      </Button>
    ) : (
      <span
        className="hidden select-none px-1 text-xs text-muted-foreground sm:inline"
        key={`ellipsis-${idx}`}
      >
        ...
      </span>
    ),
  );
}
