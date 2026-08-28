"use client";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card aria-busy="true" className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-4 border-b border-border bg-muted/30 px-4 py-3">
        <Skeleton className="h-4 w-8" />
        <Skeleton className="h-4 flex-1" />
        <Skeleton className="hidden h-4 w-28 md:block" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="hidden h-4 w-32 sm:block" />
        <Skeleton className="ml-auto h-4 w-16" />
      </div>
      {Array.from({ length: rows }).map((_, index) => (
        <div className="flex items-center gap-4 border-t border-border px-4 py-3.5" key={index}>
          <Skeleton className="h-4 w-8" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="hidden h-4 w-28 md:block" />
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="hidden h-4 w-32 sm:block" />
          <Skeleton className="ml-auto h-8 w-20" />
        </div>
      ))}
      <div className="mt-auto flex items-center justify-between border-t border-border px-4 py-2.5">
        <Skeleton className="h-4 w-40" />
        <div className="flex gap-1.5">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton className="h-8 w-8" key={index} />
          ))}
        </div>
      </div>
    </Card>
  );
}

export function DetailCardsSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div aria-busy="true" className="space-y-4">
      {Array.from({ length: cards }).map((_, cardIndex) => (
        <Card key={cardIndex}>
          <div className="space-y-4 p-5">
            <Skeleton className="h-5 w-44" />
            <div className={`grid gap-4 ${cardIndex === 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
              {Array.from({ length: cardIndex === 0 ? 4 : 3 }).map((_, metricIndex) => (
                <div className="space-y-2" key={metricIndex}>
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-5 w-full max-w-[140px]" />
                </div>
              ))}
            </div>
            {cardIndex === 1 ? (
              <div className="grid gap-4 md:grid-cols-3">
                {Array.from({ length: 3 }).map((_, imageIndex) => (
                  <Skeleton className="h-36 w-full rounded-[var(--radius-md)]" key={imageIndex} />
                ))}
              </div>
            ) : null}
          </div>
        </Card>
      ))}
    </div>
  );
}
