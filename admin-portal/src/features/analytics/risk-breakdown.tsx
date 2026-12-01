"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import { formatMoney } from "@/lib/business-format";
import type { Overview } from "./analytics-api";

const buckets = [
  { id: "1–5", label: "1–5 ngày" },
  { id: "6–30", label: "6–30 ngày" },
  { id: "31–60", label: "31–60 ngày" },
  { id: "61–90", label: "61–90 ngày" },
  { id: "91+", label: "Trên 90 ngày" },
] as const;

export function RiskBreakdown({ data }: { data: Overview }) {
  const available = data.sections.risk === "AVAILABLE";
  const rows = data.risk ?? [];
  const totalOverdue = rows.reduce((total, row) => total + row.count, 0);
  const totalDefaulted = rows.reduce((total, row) => total + row.defaulted, 0);
  const maxCount = Math.max(1, ...rows.map((row) => row.count));

  return (
    <SectionCard
      title="Phân bổ rủi ro khoản vay"
      description="Tình hình các khoản quá hạn theo số ngày ghi nhận"
      className="rounded-[10px] border border-border/70 shadow-2xs"
      contentClassName="justify-start gap-4 pt-2"
    >
      {!available ? (
        <div
          role="status"
          className="flex min-h-40 flex-col items-center justify-center rounded-[8px] border border-dashed border-border/70 p-6 text-center"
        >
          <AlertTriangle className="mb-2 h-7 w-7 text-amber-500" />
          <p className="text-sm font-medium text-foreground">
            Chưa xác minh được dữ liệu rủi ro
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Không thể tải phân bổ khoản vay quá hạn tại thời điểm này.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[8px] border border-border/60 bg-muted/20 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">Khoản đang quá hạn</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {totalOverdue.toLocaleString("vi-VN")}
              </p>
            </div>
            <div className="rounded-[8px] border border-border/60 bg-muted/20 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">Trong đó nợ xấu</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                {totalDefaulted.toLocaleString("vi-VN")}
              </p>
            </div>
          </div>

          {totalOverdue === 0 ? (
            <div className="flex min-h-40 flex-col items-center justify-center rounded-[8px] border border-emerald-500/20 bg-emerald-500/[0.03] p-6 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
              <p className="mt-2 text-sm font-semibold text-foreground">
                Chưa ghi nhận khoản vay quá hạn
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Dữ liệu hiện có không ghi nhận dư nợ quá hạn trong danh mục.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {buckets.map((bucket) => {
                const row = rows.find((item) => item.bucket === bucket.id);
                const count = row?.count ?? 0;
                const defaulted = row?.defaulted ?? 0;
                const width = `${(count / maxCount) * 100}%`;
                const defaultedWidth =
                  count > 0 ? `${(defaulted / count) * 100}%` : "0%";

                return (
                  <article
                    key={bucket.id}
                    className="rounded-[8px] border border-border/60 bg-card p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-foreground">
                        {bucket.label}
                      </h3>
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold tabular-nums text-primary">
                        {count.toLocaleString("vi-VN")}
                      </span>
                    </div>
                    <div
                      role="img"
                      className="mt-3 h-2 overflow-hidden rounded-full bg-muted"
                      aria-label={`${count} khoản, ${defaulted} nợ xấu`}
                    >
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width }}
                    >
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{ width: defaultedWidth }}
                        />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">Nợ xấu</span>
                      <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                        {defaulted.toLocaleString("vi-VN")}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="shrink-0 text-muted-foreground">Dư nợ gốc</span>
                      <span
                        className="truncate font-semibold tabular-nums text-foreground"
                        title={row ? formatMoney(row.storedPrincipal) : undefined}
                      >
                        {row ? formatMoney(row.storedPrincipal) : "—"}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

        </>
      )}
    </SectionCard>
  );
}
