import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatMoney } from '@/lib/business-format';
export interface BorrowingCapacity {
  creditScore: number; scoreBand: string | null; maxLoanAmount: number; totalBorrowingLimit: number;
  outstandingExposure: number; reservedExposure: number; usedExposure: number; availableBorrowingLimit: number;
  activeLoanCount: number; maxConcurrentLoans: number; canBorrow: boolean; blockedReason: string | null;
}
const reasons: Record<string, string> = {
 DEFAULTED_LOAN: 'Có khoản nợ xấu', RISK_DATA_UNAVAILABLE: 'Chưa có đủ dữ liệu rủi ro', SEVERE_DELINQUENCY: 'Nhóm nợ không đủ điều kiện',
 MAX_CONCURRENT_LOANS_REACHED: 'Đã đạt số khoản tối đa', BORROWING_LIMIT_EXHAUSTED: 'Đã sử dụng hết hạn mức',
};
export function BorrowingCapacityCard({ capacity }: { capacity: BorrowingCapacity | null }) {
 return <Card><CardHeader><CardTitle>Khả năng vay hiện tại</CardTitle></CardHeader><CardContent>
 {capacity ? <dl className="grid gap-3 sm:grid-cols-3">
 {([['Hạn mức mỗi khoản', capacity.maxLoanAmount], ['Tổng hạn mức', capacity.totalBorrowingLimit], ['Dư nợ đang sử dụng', capacity.outstandingExposure],
 ['Khoản giữ chỗ', capacity.reservedExposure], ['Tổng đã sử dụng', capacity.usedExposure], ['Hạn mức còn lại', capacity.availableBorrowingLimit]] as const)
 .map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{formatMoney(value)}</dd></div>)}
 <div><dt>Số khoản hiện tại / tối đa</dt><dd>{capacity.activeLoanCount} / {capacity.maxConcurrentLoans}</dd></div>
 <div><dt>Có thể vay mới</dt><dd>{capacity.canBorrow ? 'Có' : 'Không'}</dd></div>
 <div><dt>Lý do bị chặn</dt><dd>{capacity.blockedReason ? reasons[capacity.blockedReason] ?? capacity.blockedReason : '—'}</dd></div>
 </dl> : <p>Chưa có dữ liệu khả năng vay.</p>}
 </CardContent></Card>;
}
