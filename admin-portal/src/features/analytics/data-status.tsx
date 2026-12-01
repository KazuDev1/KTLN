export function DashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Đang tải tổng quan tài chính"
      className="space-y-6 animate-pulse"
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <div
            key={card}
            className="h-36 rounded-[9px] border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-28 rounded bg-muted" />
              <div className="h-8 w-8 rounded-md bg-muted" />
            </div>
            <div className="mt-4 h-7 w-3/5 rounded bg-muted" />
            <div className="mt-4 h-3 w-4/5 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((card) => (
          <div
            key={card}
            className="h-72 rounded-[10px] border border-border/70 bg-card p-4"
          />
        ))}
      </div>
      <span className="sr-only">Đang tải số liệu</span>
    </div>
  );
}
