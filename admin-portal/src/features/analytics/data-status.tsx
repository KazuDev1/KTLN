import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Đang tải tổng quan tài chính"
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <Card key={card}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="size-8 rounded-lg" />
              </div>
              <Skeleton className="mt-2 h-8 w-3/5" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3.5 w-4/5" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {[0, 1, 2, 3].map((card) => (
          <Card key={card}>
            <CardHeader className="pb-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-3.5 w-72" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-[240px] w-full rounded-lg" />
            </CardContent>
          </Card>
        ))}
      </div>
      <span className="sr-only">Đang tải số liệu</span>
    </div>
  );
}
