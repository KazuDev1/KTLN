"use client";

import { Fragment, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Clock, Eye, RefreshCw, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyableId } from "@/components/ui/copyable-id";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDate, formatMoney } from "@/lib/business-format";
import { semanticBadgeClass } from "@/lib/status-badge";
import type { BlockchainDeliverySummary, BlockchainEvent } from "../types";

export const EVENT_LABELS: Record<string, string> = {
  LOAN_DRAFT_CREATED: "Tạo hồ sơ vay",
  LOAN_APPLICATION_SUBMITTED: "Nộp hồ sơ vay",
  LOAN_DOCUMENT_UPLOADED: "Thêm tài liệu",
  LOAN_DOCUMENT_REMOVED: "Gỡ tài liệu",
  LOAN_STATUS_CHANGED: "Cập nhật trạng thái hồ sơ",
  LOAN_DISBURSED: "Giải ngân khoản vay",
  LOAN_REPAYMENT_RECORDED: "Ghi nhận trả nợ",
  INVESTMENT_COMMITTED: "Xác nhận đầu tư và hợp đồng",
  INVESTOR_REPAYMENT_ALLOCATED: "Phân bổ tiền trả cho nhà đầu tư",
  CONTRACT_SIGNED: "Ký hợp đồng",
};

const ROLE_LABELS: Record<BlockchainEvent["actorRole"], string> = {
  BORROWER: "Người vay",
  INVESTOR: "Nhà đầu tư",
  ADMIN: "Quản trị viên",
  SYSTEM: "Hệ thống",
};

const DETAIL_LABELS: Record<string, string> = {
  amount: "Số tiền",
  currency: "Tiền tệ",
  termMonths: "Kỳ hạn",
  annualInterestRate: "Lãi suất năm",
  fromStatus: "Từ trạng thái",
  toStatus: "Sang trạng thái",
  documentType: "Loại tài liệu",
  repaymentMode: "Loại trả nợ",
  principalAmount: "Tiền gốc",
  interestAmount: "Tiền lãi",
  compensationAmount: "Tiền bồi hoàn",
  ownershipBps: "Tỷ lệ sở hữu",
  signatureMethod: "Cách ký",
  version: "Phiên bản",
  applicationHash: "Mã băm hồ sơ",
  documentHash: "Mã băm tài liệu",
  disbursementHash: "Mã băm giải ngân",
  paymentHash: "Mã băm thanh toán",
  contractHash: "Mã băm hợp đồng",
  acceptanceHash: "Mã băm xác nhận",
  signatureHash: "Mã băm chữ ký",
};

const HASH_FIELDS = new Set([
  "applicationHash",
  "documentHash",
  "disbursementHash",
  "paymentHash",
  "contractHash",
  "acceptanceHash",
  "signatureHash",
]);

const SIGNATURE_METHOD_LABELS: Record<string, string> = {
  HANDWRITTEN: "Ký tay điện tử",
  SMART_CA: "Ký số SmartCA",
};

const REPAYMENT_MODE_LABELS: Record<string, string> = {
  INSTALLMENT: "Trả theo kỳ",
  FULL_PAYOFF: "Tất toán toàn bộ",
};

const HIDDEN_TABLE_FIELDS = new Set([
  "loanId",
  "investmentId",
  "repaymentId",
  "currency",
]);

function displayDetail(key: string, value: string) {
  if (HASH_FIELDS.has(key)) {
    return (
      <span className="inline-flex items-center gap-1">
        {DETAIL_LABELS[key] ?? "Hash"}:
        <CopyableId id={value} label={DETAIL_LABELS[key] ?? "mã băm"} prefixLength={8} suffixLength={6} maxLength={18} />
      </span>
    );
  }
  if (["amount", "principalAmount", "interestAmount", "compensationAmount"].includes(key)) {
    return `${DETAIL_LABELS[key]}: ${formatMoney(Number(value))}`;
  }
  if (key === "termMonths") return `${DETAIL_LABELS[key]}: ${value} tháng`;
  if (key === "annualInterestRate") return `${DETAIL_LABELS[key]}: ${value}%`;
  if (key === "ownershipBps") return `${DETAIL_LABELS[key]}: ${(Number(value) / 100).toFixed(2)}%`;
  if (key === "signatureMethod") {
    return `${DETAIL_LABELS[key]}: ${SIGNATURE_METHOD_LABELS[value] ?? value}`;
  }
  if (key === "repaymentMode") {
    return `${DETAIL_LABELS[key]}: ${REPAYMENT_MODE_LABELS[value] ?? value}`;
  }
  return `${DETAIL_LABELS[key] ?? key}: ${value}`;
}

type AggregateEventGroup = {
  key: string;
  aggregateType: BlockchainEvent["aggregateType"];
  aggregateId: string;
  label: string;
  events: BlockchainEvent[];
  latestRecordedAt: string;
  confirmedCount: number;
  summary: string;
};

function buildGroupSummary(groupEvents: BlockchainEvent[]): string {
  const preferred =
    groupEvents.find((e) => e.eventType === "LOAN_APPLICATION_SUBMITTED") ??
    groupEvents.find((e) => e.eventType === "LOAN_DRAFT_CREATED") ??
    groupEvents.find((e) => e.eventType === "INVESTMENT_COMMITTED") ??
    groupEvents.find((e) => e.details.amount) ??
    groupEvents[0];

  if (!preferred) return "—";
  const parts: string[] = [];
  if (preferred.details.amount) {
    parts.push(`Số tiền: ${formatMoney(Number(preferred.details.amount))}`);
  }
  if (preferred.details.termMonths) {
    parts.push(`${preferred.details.termMonths} tháng`);
  }
  if (preferred.details.annualInterestRate) {
    parts.push(`${preferred.details.annualInterestRate}%/năm`);
  }
  if (preferred.details.ownershipBps) {
    parts.push(`Tỷ lệ: ${(Number(preferred.details.ownershipBps) / 100).toFixed(2)}%`);
  }
  if (parts.length) return parts.join(" · ");
  return EVENT_LABELS[preferred.eventType] ?? preferred.eventType;
}

function groupEventsByAggregate(events: BlockchainEvent[]): AggregateEventGroup[] {
  const map = new Map<string, BlockchainEvent[]>();
  for (const event of events) {
    const key = `${event.aggregateType}:${event.aggregateId}`;
    const list = map.get(key);
    if (list) {
      list.push(event);
    } else {
      map.set(key, [event]);
    }
  }
  return Array.from(map.entries()).map(([key, groupEvents]) => {
    const [first] = groupEvents;
    return {
      key,
      aggregateType: first.aggregateType,
      aggregateId: first.aggregateId,
      label: first.aggregateType === "INVESTMENT" ? "Khoản đầu tư" : "Khoản vay",
      events: groupEvents,
      latestRecordedAt: first.recordedAt ?? "",
      confirmedCount: groupEvents.filter((e) => Boolean(e.txId && e.txId.trim().length > 0)).length,
      summary: buildGroupSummary(groupEvents),
    };
  });
}

export interface BlockchainEventTimelineProps {
  customerRole?: "BORROWER" | "INVESTOR";
  events: BlockchainEvent[];
  loading: boolean;
  error?: string;
  blockchainAvailable?: boolean;
  deliverySummary?: BlockchainDeliverySummary;
  eventTypeFilter?: string;
  onEventTypeChange?: (value: string) => void;
  hasMore?: boolean;
  hasPrevPage?: boolean;
  pageNumber?: number;
  onNextPage?: () => void;
  onPrevPage?: () => void;
  onRefresh?: () => void;
}

export function BlockchainEventTimeline({
  events,
  loading,
  error = "",
  blockchainAvailable = true,
  deliverySummary,
  eventTypeFilter = "ALL",
  onEventTypeChange,
  hasMore = false,
  hasPrevPage = false,
  pageNumber = 1,
  onNextPage,
  onPrevPage,
  onRefresh,
}: BlockchainEventTimelineProps) {
  const [selectedEvent, setSelectedEvent] = useState<BlockchainEvent | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const groups = useMemo(() => groupEventsByAggregate(events), [events]);
  const allExpanded = groups.length > 0 && groups.every((g) => expandedGroups.has(g.key));
  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toggleAllGroups = () => {
    setExpandedGroups(allExpanded ? new Set() : new Set(groups.map((g) => g.key)));
  };
  const latestEvent = events[0] ?? null;
  const pendingCount = (deliverySummary?.pending ?? 0) + (deliverySummary?.retrying ?? 0);
  const failedCount = deliverySummary?.failed ?? 0;

  return (
    <TooltipProvider>
      <div className="space-y-3">
        {/* Audit Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Sự kiện trên trang</p>
            <p className="mt-1 text-base font-semibold tabular-nums">{events.length}</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Trạng thái đồng bộ</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {!blockchainAvailable ? (
                <Badge variant="outline" className={semanticBadgeClass("FAILED", "danger")}>
                  Không khả dụng
                </Badge>
              ) : failedCount > 0 ? (
                <Badge variant="outline" className={semanticBadgeClass("FAILED", "danger")}>
                  {failedCount} sự kiện lỗi
                </Badge>
              ) : pendingCount > 0 ? (
                <Badge variant="outline" className={semanticBadgeClass("PENDING", "warning")}>
                  {pendingCount} đang chờ ghi
                </Badge>
              ) : (
                <Badge variant="outline" className={semanticBadgeClass("ACTIVE", "success")}>
                  Đồng bộ
                </Badge>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Sự kiện gần nhất</p>
            <p className="mt-1 truncate text-sm font-medium">
              {latestEvent ? (EVENT_LABELS[latestEvent.eventType] ?? latestEvent.eventType) : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs text-muted-foreground">Ghi nhận gần nhất</p>
            <p className="mt-1 text-sm font-medium tabular-nums">
              {latestEvent ? formatDate(latestEvent.recordedAt) : "—"}
            </p>
          </div>
        </div>

        {/* Filter & Refresh Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onEventTypeChange ? (
              <Select value={eventTypeFilter} onValueChange={onEventTypeChange}>
                <SelectTrigger className="h-8 w-[220px] text-xs">
                  <SelectValue placeholder="Tất cả loại sự kiện" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Tất cả loại sự kiện</SelectItem>
                  {Object.entries(EVENT_LABELS).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {groups.length > 0 ? (
              <Button size="sm" variant="outline" onClick={toggleAllGroups} className="h-8 text-xs">
                {allExpanded ? "Thu gọn tất cả" : "Mở tất cả"}
              </Button>
            ) : null}
            {onRefresh ? (
              <Button size="sm" variant="outline" onClick={onRefresh} disabled={loading} className="h-8 gap-1.5 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Làm mới
              </Button>
            ) : null}
          </div>
        </div>

        {!blockchainAvailable ? (
          <Alert variant="warning">
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle className="text-xs font-semibold">Dịch vụ Blockchain tạm thời không khả dụng</AlertTitle>
            <AlertDescription className="text-xs">
              Không thể kết nối hệ thống lưu trữ chứng cứ ở thời điểm này. Dữ liệu giao dịch nghiệp vụ tại PERA vẫn được bảo toàn và các sự kiện chờ đồng bộ sẽ tự động gửi lại.
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle className="text-xs font-semibold">Lỗi tải nhật ký Blockchain</AlertTitle>
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        ) : null}

        {loading ? (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-3/4" />
          </div>
        ) : !events.length ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
            {pendingCount > 0
              ? `Hiện có ${pendingCount} sự kiện đang chờ ghi nhận chứng cứ.`
              : "Chưa có sự kiện nào phù hợp."}
          </div>
        ) : (
          <div className="w-full overflow-x-auto rounded-lg border border-border">
            <Table className="min-w-[720px] text-xs">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 text-center">STT</TableHead>
                  <TableHead>Sự kiện</TableHead>
                  <TableHead>Vai trò</TableHead>
                  <TableHead>Nội dung nghiệp vụ</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Thời điểm</TableHead>
                  <TableHead className="text-right">Chi tiết</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.map((group, groupIndex) => {
                  const isExpanded = expandedGroups.has(group.key);
                  const allConfirmed = group.confirmedCount === group.events.length;
                  return (
                    <Fragment key={group.key}>
                      <TableRow
                        onClick={() => toggleGroup(group.key)}
                        className="cursor-pointer bg-card hover:bg-muted/40"
                      >
                        <TableCell className="text-center font-medium tabular-nums text-muted-foreground">
                          {groupIndex + 1}
                        </TableCell>
                        <TableCell className="font-semibold whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            )}
                            <span>{group.label}</span>
                            <span onClick={(e) => e.stopPropagation()} className="font-normal">
                              <CopyableId id={group.aggregateId} label={group.label} prefixLength={8} suffixLength={5} maxLength={16} />
                            </span>
                            <span className="font-normal text-muted-foreground">({group.events.length})</span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">—</TableCell>
                        <TableCell className="text-foreground">{group.summary}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {allConfirmed ? (
                            <Badge variant="outline" className={`${semanticBadgeClass("APPROVED", "success")} gap-1`}>
                              <CheckCircle2 className="h-3 w-3" />
                              Đã lưu {group.confirmedCount}/{group.events.length}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className={`${semanticBadgeClass("PENDING", "warning")} gap-1`}>
                              <Clock className="h-3 w-3" />
                              {group.confirmedCount}/{group.events.length} đã lưu
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                          {formatDate(group.latestRecordedAt)}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {isExpanded ? "Thu gọn" : "Mở rộng"}
                        </TableCell>
                      </TableRow>

                      {isExpanded
                        ? group.events.map((event, eventIndex) => {
                            const hasValidTx = Boolean(event.txId && event.txId.trim().length > 0);
                            const visibleDetails = Object.entries(event.details).filter(
                              ([key]) => !HIDDEN_TABLE_FIELDS.has(key) && !HASH_FIELDS.has(key),
                            );
                            return (
                              <TableRow key={event.eventId} className="bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60">
                                <TableCell className="border-l-2 border-l-primary/50 text-center text-[11px] tabular-nums text-muted-foreground">
                                  {`${groupIndex + 1}.${eventIndex + 1}`}
                                </TableCell>
                                <TableCell className="pl-8 font-medium whitespace-nowrap">
                                  {EVENT_LABELS[event.eventType] ?? event.eventType}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  <Badge variant="outline" className="text-xs font-normal">
                                    {ROLE_LABELS[event.actorRole] ?? event.actorRole}
                                  </Badge>
                                </TableCell>
                                <TableCell>
                                  {visibleDetails.length ? (
                                    <div className="flex max-w-[380px] flex-wrap gap-x-3 gap-y-1 text-foreground">
                                      {visibleDetails.map(([key, value]) => (
                                        <span key={key}>{displayDetail(key, value)}</span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-foreground">Đã lưu dấu vết chứng cứ</span>
                                  )}
                                </TableCell>
                                <TableCell className="whitespace-nowrap">
                                  {hasValidTx ? (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Badge variant="outline" className={`${semanticBadgeClass("APPROVED", "success")} gap-1`}>
                                          <CheckCircle2 className="h-3 w-3" />
                                          Đã lưu chứng cứ
                                        </Badge>
                                      </TooltipTrigger>
                                      <TooltipContent className="text-xs">
                                        Sự kiện đã được ghi nhận bất biến và có mã đối chiếu trong mục Xem.
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : (
                                    <Badge variant="outline" className={`${semanticBadgeClass("PENDING", "warning")} gap-1`}>
                                      <Clock className="h-3 w-3" />
                                      Chờ ghi nhận
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="whitespace-nowrap tabular-nums">{formatDate(event.recordedAt)}</TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setSelectedEvent(event)}
                                    className="h-7 gap-1 px-2 text-xs"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Xem
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination Controls */}
        {(hasPrevPage || hasMore) && onNextPage && onPrevPage ? (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
            <span>Trang {pageNumber}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={onPrevPage} disabled={!hasPrevPage || loading} className="h-7 text-xs">
                Trang trước
              </Button>
              <Button size="sm" variant="outline" onClick={onNextPage} disabled={!hasMore || loading} className="h-7 text-xs">
                Trang sau
              </Button>
            </div>
          </div>
        ) : null}

        {/* Event Detail Modal */}
        <Dialog open={selectedEvent !== null} onOpenChange={(open) => { if (!open) setSelectedEvent(null); }}>
          <DialogContent className="left-auto right-0 top-0 h-dvh w-full max-w-[62rem] translate-x-0 translate-y-0 overflow-y-auto rounded-none border-l border-border bg-background p-4 shadow-2xl focus:outline-none sm:max-w-[62rem] sm:p-6 break-words">
            <DialogTitle className="text-base font-semibold">
              {selectedEvent ? (EVENT_LABELS[selectedEvent.eventType] ?? selectedEvent.eventType) : "Chi tiết sự kiện"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Bằng chứng bất biến ghi nhận trên Hyperledger Fabric (chỉ gồm mã tham chiếu băm SHA-256 và thông số nghiệp vụ).
            </DialogDescription>
            {selectedEvent ? (
              <div className="mt-3 space-y-4 text-xs">
                <div className="grid gap-3 sm:grid-cols-2 rounded-lg border border-border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Mã sự kiện (Event ID)</p>
                    <div className="mt-1"><CopyableId id={selectedEvent.eventId} label="Event ID" prefixLength={12} suffixLength={8} maxLength={24} /></div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Mã giao dịch Fabric (TxID)</p>
                    <div className="mt-1"><CopyableId id={selectedEvent.txId} label="TxID" prefixLength={12} suffixLength={8} maxLength={24} /></div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Details Hash (SHA-256)</p>
                    <div className="mt-1"><CopyableId id={selectedEvent.detailsHash} label="Details Hash" prefixLength={12} suffixLength={8} maxLength={24} /></div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Vai trò / Thực thể</p>
                    <p className="mt-1 font-medium">
                      {ROLE_LABELS[selectedEvent.actorRole] ?? selectedEvent.actorRole} · {selectedEvent.aggregateType} ({selectedEvent.aggregateId})
                    </p>
                  </div>
                  {selectedEvent.actorRef ? (
                    <div>
                      <p className="text-muted-foreground">Actor Reference (SHA-256)</p>
                      <div className="mt-1"><CopyableId id={selectedEvent.actorRef} label="Actor Ref" prefixLength={10} suffixLength={6} maxLength={20} /></div>
                    </div>
                  ) : null}
                  {selectedEvent.subjectRef ? (
                    <div>
                      <p className="text-muted-foreground">Subject Reference (SHA-256)</p>
                      <div className="mt-1"><CopyableId id={selectedEvent.subjectRef} label="Subject Ref" prefixLength={10} suffixLength={6} maxLength={20} /></div>
                    </div>
                  ) : null}
                  <div>
                    <p className="text-muted-foreground">Thời điểm nghiệp vụ</p>
                    <p className="mt-1 font-medium tabular-nums">{formatDate(selectedEvent.occurredAt)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Thời điểm ghi Ledger</p>
                    <p className="mt-1 font-medium tabular-nums">{formatDate(selectedEvent.recordedAt)}</p>
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3 space-y-2">
                  <p className="font-semibold text-foreground">Dữ liệu chi tiết on-chain</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(selectedEvent.details).map(([key, value]) => (
                      <div key={key} className="text-muted-foreground">
                        {displayDetail(key, value)}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
}
