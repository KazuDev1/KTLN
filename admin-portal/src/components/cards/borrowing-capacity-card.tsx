import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/business-format";

export interface BorrowingCapacity {
  creditScore: number;
  scoreBand: string | null;
  maxLoanAmount: number;
  totalBorrowingLimit: number;
  outstandingExposure: number;
  reservedExposure: number;
  usedExposure: number;
  availableBorrowingLimit: number;
  activeLoanCount: number;
  maxConcurrentLoans: number;
  canBorrow: boolean;
  blockedReason: string | null;
}

const reasons: Record<string, string> = {
  DEFAULTED_LOAN: "Có khoản nợ xấu",
  RISK_DATA_UNAVAILABLE: "Chưa có đủ dữ liệu rủi ro",
  SEVERE_DELINQUENCY: "Nhóm nợ không đủ điều kiện",
  MAX_CONCURRENT_LOANS_REACHED: "Đã đạt số khoản tối đa",
  BORROWING_LIMIT_EXHAUSTED: "Đã sử dụng hết hạn mức",
};

export function BorrowingCapacityCard({
  capacity,
}: {
  capacity: BorrowingCapacity | null;
}) {
  return (
    <Card>
      <CardHeader className="border-b border-border/60 pb-3">
        <CardTitle className="text-base font-semibold">
          Khả năng vay hiện tại
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        {capacity ? (
          <dl className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["Hạn mức mỗi khoản", capacity.maxLoanAmount],
                ["Tổng hạn mức", capacity.totalBorrowingLimit],
                ["Dư nợ đang sử dụng", capacity.outstandingExposure],
                ["Khoản giữ chỗ", capacity.reservedExposure],
                ["Tổng đã sử dụng", capacity.usedExposure],
                ["Hạn mức còn lại", capacity.availableBorrowingLimit],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                  {formatMoney(value)}
                </dd>
              </div>
            ))}
            <div>
              <dt className="text-xs text-muted-foreground">
                Số khoản hiện tại / tối đa
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                {capacity.activeLoanCount} / {capacity.maxConcurrentLoans}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Có thể vay mới</dt>
              <dd className="mt-1">
                <Badge
                  variant="outline"
                  className={
                    capacity.canBorrow
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-destructive/25 bg-destructive/10 text-destructive"
                  }
                >
                  {capacity.canBorrow ? "Có" : "Không"}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Lý do bị chặn</dt>
              <dd className="mt-1 text-sm font-medium text-foreground">
                {capacity.blockedReason
                  ? reasons[capacity.blockedReason] ?? capacity.blockedReason
                  : "—"}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            Chưa có dữ liệu khả năng vay.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
