import Link from "next/link";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import type { Queue } from "./analytics-api";
import { money } from "./analytics-format";
const kindLabels: Record<string, string> = { DISBURSEMENT: "Đối soát giải ngân", DEFAULTED: "Nợ xấu theo chính sách", OVERDUE: "Khoản vay quá hạn", FUNDING_DEADLINE: "Sắp hết hạn gọi vốn", LOAN_REVIEW: "Thẩm định hồ sơ vay", MOVEMENT: "Đối soát giao dịch", REFUND: "Hoàn tiền", PAYOUT: "Chi trả nhà đầu tư", INVESTOR_EXIT: "Chuyển nhượng khoản đầu tư", INVESTOR_SETTLEMENT: "Tất toán khoản đầu tư", EKYC_REVIEW: "Duyệt định danh" };
const statusLabels: Record<string, string> = { FAILED: "Cần xử lý", RECONCILIATION_REQUIRED: "Cần đối soát", PENDING: "Đang chờ", PROCESSING: "Đang xử lý", FUNDING: "Đang gọi vốn", ACTIVE: "Đang vay", OVERDUE: "Quá hạn", SUBMITTED: "Chờ duyệt", PENDING_REVIEW: "Chờ duyệt", DEFAULTED: "Nợ xấu", COMPENSATION_REQUIRED: "Cần bù trừ", PAYMENT_PENDING: "Chờ thanh toán", TRANSFER_PENDING: "Chờ chuyển nhượng", STALE_REQUIRES_REVIEW: "Cần kiểm tra lại" };
export function PriorityQueue({ data, onPage }: { data: Queue; onPage: (page: number) => void }) {
  return <SectionCard title="Công việc cần xử lý" description="Ưu tiên xử lý tại thời điểm hiện tại" className="rounded-2xl" contentClassName="justify-start">
    {data.warnings.length > 0 && <p role="alert" className="mb-4 rounded-xl border border-amber-500/20 p-3 text-sm text-amber-400">Có lưu ý về nguồn dữ liệu. Xem chi tiết đối soát công việc.</p>}
    <div className="divide-y divide-border">
      {data.items.map((item) => <div key={item.id} className="grid min-w-0 gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-md px-2 py-1 text-xs font-medium ${item.priority === 0 ? "bg-amber-500/10 text-amber-400" : "bg-primary/10 text-primary"}`}>{item.priority === 0 ? "Ưu tiên cao" : item.priority === 1 ? "Cần chú ý" : "Chờ xử lý"}</span><p className="text-sm font-medium">{kindLabels[item.kind] ?? "Công việc cần kiểm tra"}</p></div><p className="mt-2 break-all text-xs text-muted-foreground">Mã: {item.targetId}</p><p className="mt-1 text-xs text-muted-foreground">{statusLabels[item.status] ?? "Cần kiểm tra trạng thái"} · {item.ageHours == null ? "Chưa có mốc thời gian" : `Tồn đọng ${Math.floor(item.ageHours).toLocaleString("vi-VN")} giờ`}</p></div>
        <div className="flex items-center justify-between gap-4 sm:justify-end"><div className="text-right"><p className="text-sm font-semibold tabular-nums">{item.amount == null ? "—" : item.amountCurrency === "VND" ? money(item.amount) : "Chưa xác minh đơn vị"}</p>{item.amount != null && <p className="mt-1 text-xs text-muted-foreground">{item.amountBasis === "ORIGINAL_LOAN_PRINCIPAL" ? "Gốc hợp đồng" : "Số tiền giao dịch"}</p>}</div><Button asChild size="sm" variant="outline"><Link href={item.href}>Chi tiết<ArrowUpRight className="ml-2 h-4 w-4"/></Link></Button></div>
      </div>)}
      {!data.items.length && <div className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground"><CheckCircle2 className="h-7 w-7 text-emerald-400"/><p>Không có công việc cần xử lý trong danh sách này.</p></div>}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><span className="text-sm text-muted-foreground">{data.total.toLocaleString("vi-VN")} công việc · Trang {data.page}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Trước</Button><Button size="sm" variant="outline" disabled={data.page * data.limit >= data.total} onClick={() => onPage(data.page + 1)}>Sau</Button></div></div>
    <details className="mt-4 text-sm text-muted-foreground"><summary className="cursor-pointer">Chi tiết đối soát công việc</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify({aging: data.aging, warnings: data.warnings, items: data.items}, null, 2)}</pre></details>
  </SectionCard>;
}
