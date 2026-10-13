"use client";
import { displayText } from "@/lib/display-labels";
import { useRef, useState } from 'react';
import { useAuth } from '@/features/auth/auth-context';
import { financialActionErrorMessage } from '@/lib/financial-action-error';
import { apiRequest } from '@/services/api-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatDate, formatMoney, loanStatusLabel } from '@/lib/business-format';
import type { StaffFunding, StaffServicing } from '../types';
export function LoanOperationsCard({ id, funding, servicing, reload }: {
 id: string; funding: StaffFunding | null; servicing: StaffServicing; reload: () => Promise<void>;
}) {
 const { accessToken, hasPermission } = useAuth(); const locked = useRef(false);
 const [busy, setBusy] = useState(false); const [error, setError] = useState('');
 const [action, setAction] = useState<'extend' | 'cancel' | 'refund' | null>(null);
 const [reason, setReason] = useState(''); const [days, setDays] = useState(1);
 const run = async () => {
  const permission = action === 'refund' ? 'FUNDING_REFUND_RETRY' : 'FINANCIAL_ORCHESTRATION';
  if (!accessToken || !funding || !action || locked.current || !hasPermission(permission)) return;
  if ((action === 'extend' && !funding.canExtend) || (action === 'cancel' && !funding.canCancel) || (action === 'refund' && !funding.refund?.canRetry)) return;
  if (action !== 'refund' && reason.trim().length < 5) return;
  if (action === 'extend' && (!Number.isInteger(days) || days < 1 || days > 365)) return;
  locked.current = true; setBusy(true); setError('');
  try {
   const path = action === 'refund' ? `/api/v1/staff/investments/refund-batches/${encodeURIComponent(funding.refund!.id)}/retry`
    : `/api/v1/staff/loans/${encodeURIComponent(id)}/${action === 'extend' ? 'extend-funding' : 'cancel-funding'}`;
   await apiRequest(path, { accessToken, method: 'POST', ...(action !== 'refund' ? { body: JSON.stringify({ reason: reason.trim(), ...(action === 'extend' ? { additionalDays: days } : {}) }) } : {}) });
   setAction(null); setReason(''); await reload();
  } catch (caught) { setError(financialActionErrorMessage(caught, 'Không thực hiện được thao tác funding.')); }
  finally { locked.current = false; setBusy(false); }
 };
 return <>
 <Card><CardHeader><CardTitle>Gọi vốn và hoàn tiền</CardTitle></CardHeader><CardContent className="space-y-3">
 {funding ? <>
 <dl className="grid gap-3 sm:grid-cols-3">
 {([['Bắt đầu', formatDate(funding.startedAt)], ['Hạn gọi vốn', formatDate(funding.deadline)], ['Thời hạn (ngày)', funding.durationDays],
 ['Vốn mục tiêu', formatMoney(funding.targetAmount)], ['Đã gọi', formatMoney(funding.fundedAmount)], ['Còn lại', formatMoney(funding.remainingAmount)],
 ['Tỷ lệ', funding.percentage == null ? '—' : `${funding.percentage.toFixed(2)}%`], ['Số nhà đầu tư', funding.investorCount],
 ['Trạng thái', loanStatusLabel(funding.status, funding.cancellationReason)], ['Lý do hủy', funding.cancellationReason ?? '—']] as const)
 .map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value ?? "—"}</dd></div>)}
 </dl>
 {funding.refund ? <div className="rounded border p-3"><p>Đợt hoàn tiền: {funding.refund.id} · {displayText(funding.refund.status)}</p>
 <p>Đã hoàn {formatMoney(funding.refund.refundedAmount)} / {formatMoney(funding.refund.totalAmount)}</p>
 <p>Đang chờ {formatMoney(funding.refund.pendingAmount)} · Thất bại {formatMoney(funding.refund.failedAmount)}</p>
 <p>{funding.refund.completedItems} / {funding.refund.totalItems} khoản đã hoàn; {funding.refund.failedItems} thất bại</p>
 </div> : <p className="text-xs text-muted-foreground">{funding.refundBatchId ? `Refund batch ${funding.refundBatchId}: chưa có dữ liệu đối soát.` : "Chưa có refund batch."}</p>}
 <div className="flex flex-wrap gap-2">
 {hasPermission('FINANCIAL_ORCHESTRATION') && funding.canExtend ? <Button disabled={busy} onClick={() => setAction('extend')}>Gia hạn gọi vốn</Button> : null}
 {hasPermission('FINANCIAL_ORCHESTRATION') && funding.canCancel ? <Button disabled={busy} variant="destructive" onClick={() => setAction('cancel')}>Hủy gọi vốn</Button> : null}
 {hasPermission('FUNDING_REFUND_RETRY') && funding.refund?.canRetry ? <Button disabled={busy} variant="outline" onClick={() => setAction('refund')}>Thử lại hoàn tiền</Button> : null}
 </div>
 {action ? <div className="space-y-2 rounded border p-3">
 <p>{action === 'refund' ? 'Xác nhận đối soát lại refund batch hiện tại?' : action === 'cancel' ? 'Hủy gọi vốn và tạo tiến trình hoàn tiền cho nhà đầu tư?' : 'Gia hạn thời hạn gọi vốn?'}</p>
 {action === 'extend' ? <label>Số ngày thêm <input type="number" min={1} max={365} value={days} onChange={(event) => setDays(Number(event.target.value))} /></label> : null}
 {action !== 'refund' ? <textarea aria-label="Lý do" placeholder="Lý do (5–1000 ký tự)" maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /> : null}
 <Button disabled={busy || (action !== 'refund' && reason.trim().length < 5)} onClick={() => void run()}>{busy ? 'Đang xử lý…' : 'Xác nhận'}</Button>
 <Button disabled={busy} variant="outline" onClick={() => setAction(null)}>Đóng</Button>
 </div> : null}
 </> : <p>Chưa có dữ liệu gọi vốn.</p>}
 {error ? <p role="alert" className="text-destructive">{error}</p> : null}
 </CardContent></Card>
 <Card><CardHeader><CardTitle>Tình trạng nghĩa vụ</CardTitle></CardHeader><CardContent className="space-y-2">
 <p>{servicing.repaymentStatus === 'DEFAULTED' ? 'Nợ xấu / DEFAULTED' : servicing.repaymentStatus ? `Quá hạn ${servicing.overdueDays ?? '—'} ngày · ${servicing.repaymentStatus}` : servicing.source === 'FINERACT' ? (servicing.overdueDays != null && servicing.overdueDays > 0 ? `Quá hạn ${servicing.overdueDays} ngày · Chưa phân loại theo policy` : 'Đúng hạn') : 'Chưa đồng bộ tình trạng nghĩa vụ'}</p>
 <p>Nhóm quá hạn: {servicing.overdueTier ?? '—'} · Ngày chuyển nợ xấu: {formatDate(servicing.defaultedAt)}</p>
 <p>Gốc quá hạn: {formatMoney(servicing.overduePrincipal)}</p><p>Lãi đến hạn chưa thanh toán: {formatMoney(servicing.unpaidDueInterest)}</p>
 <p>Phí phạt còn lại: {formatMoney(servicing.penaltyOutstanding)}</p>
 <p className="text-xs text-muted-foreground">Nguồn: {servicing.source}. Policy dừng lãi khi DEFAULTED: {servicing.stopNormalInterestAtDefault == null ? '—' : servicing.stopNormalInterestAtDefault ? 'Có' : 'Không'};
 dừng phí phạt: {servicing.stopPenaltyAtDefault == null ? '—' : servicing.stopPenaltyAtDefault ? 'Có' : 'Không'}.</p>
 </CardContent></Card>
 </>;
}
