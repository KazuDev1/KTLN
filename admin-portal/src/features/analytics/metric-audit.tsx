import { displayText } from "@/lib/display-labels";
import Link from "next/link";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Metric, Overview, Period } from "./analytics-api";
import { metricLabels, metricState, reportHref } from "./dashboard-model";
import { DataStatus } from "./data-status";
import { money, operationLabels } from "./analytics-format";

export function MetricAudit({ selection, data, period, onClose }: { selection: string | null; data: Overview; period: Period; onClose: () => void }) {
  const metric = data.metrics.find((item) => item.id === selection);
  const operation = data.operations.find((item) => item.id === selection);
  return <Dialog open={selection !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="left-auto right-0 top-0 h-dvh w-full max-w-xl translate-x-0 translate-y-0 overflow-y-auto rounded-none p-6 sm:p-8">
      <DialogTitle className="pr-8 text-xl font-semibold">{metric ? metricLabels[metric.id] ?? "Chỉ tiêu tài chính" : operation ? operationLabels[operation.id] ?? "Chỉ tiêu vận hành" : "Đối soát dữ liệu"}</DialogTitle>
      <DialogDescription className="mt-2 text-sm text-muted-foreground">Nguồn dữ liệu và phạm vi ghi nhận để kiểm tra, đối chiếu.</DialogDescription>
      <DialogClose asChild><Button variant="outline" size="sm" className="mt-4">Đóng đối soát</Button></DialogClose>
      <div className="mt-6 space-y-6 text-sm">
        {metric ? <MetricDetails metric={metric} period={period}/> : operation ? <><dl className="space-y-4"><AuditRow label="Nguồn" value={operation.source}/><AuditRow label="Phạm vi" value="Trạng thái hiện tại; không phụ thuộc khoảng ngày"/><AuditRow label="Thời điểm truy vấn" value={data.asOf}/><AuditRow label="Số lượng" value={data.sections.operations === "AVAILABLE" ? String(operation.count) : "Chưa xác minh"}/></dl><Link className="text-primary underline" href={operation.href}>Mở danh sách đối chiếu</Link></> : <>
          <p className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">Giá trị chưa có nguồn xác minh được giữ là chưa xác minh. Dòng tiền trong kỳ và trạng thái hiện tại có phạm vi riêng.</p>
          <details><summary className="cursor-pointer font-medium">Cảnh báo nguồn ({data.warnings.length})</summary><div className="mt-3 space-y-2 break-words">{data.warnings.length ? data.warnings.map((warning) => <p key={warning} title={warning}>{displayText(warning)}</p>) : <p>Không có cảnh báo bổ sung.</p>}</div></details>
          {data.metrics.map((item) => <details key={item.id} className="rounded-xl border p-4"><summary className="cursor-pointer font-medium">{metricLabels[item.id] ?? "Chỉ tiêu bổ sung"}</summary><div className="mt-4"><MetricDetails metric={item} period={period}/></div></details>)}
          <details className="rounded-xl border p-4"><summary className="cursor-pointer font-medium">Nguồn vận hành, biểu đồ và nhật ký</summary><pre className="mt-4 overflow-x-auto whitespace-pre-wrap break-all text-xs leading-relaxed">{JSON.stringify({asOf: data.asOf, sections: data.sections, operations: data.operations, applications: data.applications, cashflow: data.cashflow, lifecycle: data.lifecycle, fees: data.fees, risk: data.risk, aiRisk: data.aiRisk, activity: data.activity}, null, 2)}</pre></details>
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
function AuditRow({ label, value }: { label: string; value?: string | null }) { return <div><dt className="text-muted-foreground">{label}</dt><dd title={value ?? undefined} className="mt-1 whitespace-pre-wrap break-words">{value == null ? "Chưa có thông tin" : displayText(value)}</dd></div>; }
function MetricDetails({ metric, period }: { metric: Metric; period: Period }) { return <div className="space-y-4"><DataStatus state={metricState(metric)}/>{metric.id === "outstandingPrincipal" && !metric.lastSyncedAt && <p className="text-amber-400">Chưa có bằng chứng đồng bộ dư nợ từ Fineract. Giá trị nguồn chưa được dùng làm dư nợ đã xác minh.</p>}<dl className="space-y-4">
  <AuditRow label="Giá trị nguồn" value={metric.unit === "count" ? metric.value : metric.value == null ? "Chưa xác minh" : money(metric.value)}/>
  <AuditRow label="Trạng thái nguồn" value={metric.status}/><AuditRow label="Phạm vi" value={metric.timeBasis === "SELECTED_PERIOD" ? `Trong kỳ: ${period.from} – ${period.to}` : "Trạng thái hiện tại; không phụ thuộc khoảng ngày"}/>
  <AuditRow label="Nguồn" value={metric.source}/><AuditRow label="Cách tính" value={metric.calculation}/><AuditRow label="Đối tượng ghi nhận" value={metric.population}/><AuditRow label="Trường thời gian" value={metric.timestampField}/><AuditRow label="Khử trùng lặp" value={metric.deduplication}/><AuditRow label="Xử lý hoàn / đảo giao dịch" value={metric.reversalTreatment}/><AuditRow label="Thời điểm truy vấn" value={metric.asOf}/><AuditRow label="Giao dịch gần nhất" value={metric.lastEventAt}/><AuditRow label="Đồng bộ nguồn gần nhất" value={metric.lastSyncedAt}/>
  </dl><Link className="inline-block text-primary underline" href={reportHref(metric.href, period)}>Mở báo cáo đối chiếu</Link></div>; }
