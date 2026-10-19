"use client";
import { formatMoney, formatDate } from "@/lib/business-format";
import { useRouter, useSearchParams } from "next/navigation";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Banknote, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, RefreshCw, Wallet } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  ImportExcelButton,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import { financialActionErrorMessage } from "@/lib/financial-action-error";
import { AdminDatePicker } from "@/components/ui/date-picker";
import { getStaffPayments, reconcileStaffInvestorReturns, retryStaffInvestorReturn } from "../services/oversight-api";
import type { PaymentListResponse } from "../types";
import { UserIdentifier, LoanIdentifier } from "@/components/ui/business-id";


const PAGE_SIZE = 20;
type InvestorAction = { paymentId: string; action: "retry" | "reconcile" };



function statusClass(status: string) {
  if (status === "COMPLETED") return "border-success/30 bg-success/10 text-success font-semibold";
  if (status === "PROCESSING" || status === "PENDING") return "border-warning/30 bg-warning/10 text-warning font-semibold";
  if (status === "FAILED" || status === "REVERSED") return "border-destructive/30 bg-destructive/10 text-destructive font-semibold";
  return "border-border bg-muted text-muted-foreground font-semibold";
}

export function PaymentsPage() {
  const t = useTranslations("oversight.payments");
  const tSection = useTranslations("oversight");
  const { accessToken, hasPermission } = useAuth();
  const actionLock = useRef(false);
  const urlSearch = useSearchParams(); const router = useRouter();
  const search = urlSearch.get("search") ?? "";
  const status = urlSearch.get("status") ?? "";
  const type = urlSearch.get("type") ?? "";
  const page = Math.max(1,Number(urlSearch.get("page")) || 1);
  const fromDate = urlSearch.get("fromDate") ?? "";
  const toDate = urlSearch.get("toDate") ?? "";
  function updateQuery(values: Record<string,string>) { const params = new URLSearchParams(urlSearch.toString()); for (const [key,value] of Object.entries(values)) { if (value) params.set(key,value); else params.delete(key); } router.replace(`/payments?${params}`); }
  const setPage = (value: number) => updateQuery({page:String(value)});
  const [data, setData] = useState<PaymentListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryingPaymentId, setRetryingPaymentId] = useState<string | null>(null);
  const [investorAction, setInvestorAction] = useState<InvestorAction | null>(null);
  const [actionReason, setActionReason] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      setData(
        await getStaffPayments(accessToken, {
          page,
          limit: PAGE_SIZE,
          search: search || undefined,
          status: status || undefined,
          type: type || undefined,
          fromDate: fromDate ? `${fromDate}T00:00:00+07:00` : undefined,
          toDate: toDate ? `${toDate}T00:00:00+07:00` : undefined,
        }),
      );
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search, status, type, fromDate, toDate, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const requestInvestorAction = (paymentId: string, action: InvestorAction["action"]) => {
    if (!accessToken || retryingPaymentId || !hasPermission("INVESTOR_RETURN_RECONCILE")) return;
    setActionReason("");
    setInvestorAction({ paymentId, action });
  };

  const runInvestorAction = async () => {
    if (!accessToken || !investorAction || actionLock.current || !hasPermission("INVESTOR_RETURN_RECONCILE")) return;
    const reason = actionReason.trim();
    if (reason.length < 5) return;
    actionLock.current = true;
    const { paymentId, action } = investorAction;
    setRetryingPaymentId(paymentId);
    try {
      if (action === "retry") {
        await retryStaffInvestorReturn(accessToken, paymentId, reason);
      } else {
        await reconcileStaffInvestorReturns(accessToken, paymentId, reason);
      }
      await load();
      setInvestorAction(null);
    } catch (caught) {
      setError(
        financialActionErrorMessage(
          caught,
          "Không thể thực hiện thao tác phân bổ cho nhà đầu tư.",
        ),
      );
    } finally {
      actionLock.current = false;
      setRetryingPaymentId(null);
      setActionReason("");
    }
  };

  const columns = [
    t("columns.createdAt"),
    t("columns.payer"),
    t("columns.loan"),
    t("columns.type"),
    t("columns.amount"),
    t("columns.breakdown"),
    t("columns.status"),
    t("columns.reference"),
    t("columns.actions"),
  ];

  const handleExport = () => {
    if (!data?.items.length) return;
    exportToExcel(
      `danh_sach_thanh_toan_trang_${data.page}`,
      columns.slice(0, 7),
      data.items.map((item) => [
        item.createdAt,
        item.payerName ?? item.userId,
        item.loanId ?? "",
        t(`type.${item.type}`),
        item.amount ?? "",
        item.status,
        item.externalReference ?? "",
      ]),
    );
  };

  const summaryCards = [
    {
      key: "completedAmount",
      label: t("kpis.completedAmount"),
      value: formatMoney(data?.summary.completedAmount),
      icon: Wallet,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
    },
    {
      key: "completedCount",
      label: t("kpis.completedCount"),
      value: data ? String(data.summary.completedCount) : "—",
      icon: CircleCheck,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
    },
    {
      key: "total",
      label: t("kpis.total"),
      value: data ? String(data.total) : "—",
      icon: Banknote,
      cardClass: "border-l-4 border-l-primary bg-primary/5",
      iconClass: "text-primary",
      iconBgClass: "rounded-[var(--radius-sm)] bg-primary/10 p-2",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
      >
        {summaryCards.map(({ key, label, value, icon: Icon, cardClass, iconClass, iconBgClass }) => (
          <SummaryCard className={cardClass} key={key} label={label}>
            <div className="flex items-center justify-between">
              <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                {loading ? "—" : value}
              </strong>
              <div className={iconBgClass}>
                <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
              </div>
            </div>
          </SummaryCard>
        ))}
      </section>

      <FilterCard>
        <div className="flex items-center gap-2">
          <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="whitespace-nowrap text-sm text-muted-foreground">Từ ngày</span>
          <AdminDatePicker
            aria-label="Payments từ ngày"
            className="h-9 w-[135px] text-xs"
            value={fromDate}
            maxDate={toDate || undefined}
            onChange={(value) => updateQuery({ fromDate: value, page: "1" })}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-sm text-muted-foreground">Đến ngày</span>
          <AdminDatePicker
            aria-label="Payments đến ngày"
            className="h-9 w-[135px] text-xs"
            value={toDate}
            minDate={fromDate || undefined}
            onChange={(value) => updateQuery({ toDate: value, page: "1" })}
          />
        </div>
        <FilterSearch
          label={t("filters.search")}
          onChange={(value) => {
            updateQuery({search:value,page:"1"});
          }}
          placeholder={t("filters.search")}
          value={search}
        />
        <div className="min-w-[180px] grow shrink-0 sm:grow-0">
          <Select
            onValueChange={(value) => {
              updateQuery({status:value === "__all__" ? "" : value,page:"1"});
            }}
            value={status || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.status")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allStatuses")}</SelectItem>
              {["PENDING", "PROCESSING", "COMPLETED", "FAILED", "REVERSED"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`status.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-[180px] grow shrink-0 sm:grow-0">
          <Select
            onValueChange={(value) => {
              updateQuery({type:value === "__all__" ? "" : value,page:"1"});
            }}
            value={type || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.type")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allTypes")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allTypes")}</SelectItem>
              {["REPAYMENT", "INVESTMENT_FUNDING", "INVESTOR_RETURN", "PENALTY", "SETTLEMENT"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`type.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {(Boolean(search) || Boolean(status) || Boolean(type) || Boolean(fromDate) || Boolean(toDate)) && (
          <Button
            size="sm"
            variant="outline"
            className="h-9 px-3 text-xs"
            onClick={() => router.replace("/payments")}
          >
            Đặt lại
          </Button>
        )}
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !data?.items.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("title")}
          sampleRow={["2026-08-23T09:30:00Z", "Nguyễn Văn A", "LN-2026-0001", "REPAYMENT", 2500000, "COMPLETED", "VNP-123456"]}
          templateFilename="mau_import_thanh_toan"
          templateHeaders={columns.slice(0, 7)}
          templateSheet="Thanh toán"
        />
      </FilterCard>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton rows={8} />
        ) : error ? (
          <ErrorState message={error} onAction={() => void load()} />
        ) : !data?.items.length ? (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState message={t("empty")} />
            </div>
          </Card>
        ) : (
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
            <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/70 backdrop-blur-sm">
                  <tr>
                    <th className="w-12 whitespace-nowrap px-4 py-3 text-center text-sm font-semibold text-muted-foreground">STT</th>
                    {columns.map((column) => (
                      <th className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground" key={column}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.items.map((item, index) => (
                    <tr className="group transition-colors duration-150 hover:bg-primary-soft/25" key={item.id}>
                      <td className="px-4 py-3 text-center font-mono text-xs font-medium text-muted-foreground">
                        {(data.page - 1) * (data.limit ?? PAGE_SIZE) + index + 1}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <UserIdentifier
                          id={item.userId}
                          name={item.payerName}
                          email={item.payerEmail}
                          href={`/borrowers/${encodeURIComponent(item.userId)}`}
                          kind="borrower"
                        />
                      </td>
                      <td className="min-w-[160px] px-4 py-3">
                        <LoanIdentifier
                          loanId={item.loanId}
                          status={item.loanStatus}
                          href={item.loanId ? `/loans/${encodeURIComponent(item.loanId)}` : undefined}
                        />
                        {item.installmentNumber ? <p className="mt-1 text-[10px] text-muted-foreground font-medium">Kỳ trả nợ {item.installmentNumber}</p> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium">{t(`type.${item.type}`)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-foreground">{formatMoney(item.amount)}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {item.principalAmount !== null || item.interestAmount !== null ? (
                          <>
                            <p>{t("breakdown.principal")}: {formatMoney(item.principalAmount)}</p>
                            <p>{t("breakdown.interest")}: {formatMoney(item.interestAmount)}</p>
                            {item.chargeBreakdown ? <>
                              {item.chargeBreakdown.overduePrincipalInterest != null && item.chargeBreakdown.overduePrincipalInterest > 0 ? <p>{t("breakdown.overduePrincipalInterest")}: {formatMoney(item.chargeBreakdown.overduePrincipalInterest)}</p> : null}
                              {item.chargeBreakdown.lateInterestOnUnpaidInterest != null && item.chargeBreakdown.lateInterestOnUnpaidInterest > 0 ? <p>{t("breakdown.lateInterestOnUnpaidInterest")}: {formatMoney(item.chargeBreakdown.lateInterestOnUnpaidInterest)}</p> : null}
                              {item.chargeBreakdown.violationPenalty != null && item.chargeBreakdown.violationPenalty > 0 ? <p>{t("breakdown.violationPenalty")}: {formatMoney(item.chargeBreakdown.violationPenalty)}</p> : null}
                              {item.chargeBreakdown.unclassifiedOverdueCharges > 0 ? <p>{t("breakdown.penalty")}: {formatMoney(item.chargeBreakdown.unclassifiedOverdueCharges)}</p> : null}
                            </> : item.penaltyAmount ? <p>{t("breakdown.penalty")}: {formatMoney(item.penaltyAmount)}</p> : null}
                            {item.earlySettlementFee != null && item.earlySettlementFee > 0 ? <p>{t("breakdown.earlySettlementFee")}: {formatMoney(item.earlySettlementFee)}</p> : null}
                          </>
                        ) : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge className={cn(statusClass(item.status), "whitespace-nowrap px-2.5 py-0.5 text-xs")} variant="outline">
                          {t(`status.${item.status}`)}
                        </Badge>
                      </td>
                      <td className="max-w-32 truncate px-4 py-3 font-mono text-xs text-muted-foreground" title={item.externalReference ?? ""}>
                        {item.externalReference ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        {item.type === "INVESTOR_RETURN" && item.status !== "COMPLETED" ? (
                          <Button
                            className="h-8 gap-1 px-2.5 text-xs"
                            disabled={!hasPermission("INVESTOR_RETURN_RECONCILE") || Boolean(retryingPaymentId)}
                            onClick={() => requestInvestorAction(item.id, "retry")}
                            size="sm"
                            variant="outline"
                          >
                            <RefreshCw className={cn("h-3.5 w-3.5", Boolean(retryingPaymentId) && "animate-spin")} />
                            {t("retry")}
                          </Button>
                        ) : item.type === "REPAYMENT" && item.allocationStatus && item.allocationStatus !== "COMPLETED" ? (
                          <Button
                            className="h-8 gap-1 px-2.5 text-xs"
                            disabled={!hasPermission("INVESTOR_RETURN_RECONCILE") || Boolean(retryingPaymentId)}
                            onClick={() => requestInvestorAction(item.id, "reconcile")}
                            size="sm"
                            variant="outline"
                          >
                            <RefreshCw className={cn("h-3.5 w-3.5", Boolean(retryingPaymentId) && "animate-spin")} />
                            {t("reconcile")}
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                {tSection("pagination.summary", { page: data.page, totalPages: Math.max(1, data.totalPages), total: data.total })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={data.page <= 1}
                  onClick={() => setPage(Math.max(1, data.page - 1))}
                  size="sm"
                  variant="outline"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  {tSection("pagination.previous")}
                </Button>

                {getPaginationPages(data.page, Math.max(1, data.totalPages)).map((pageItem, idx) =>
                  typeof pageItem === "number" ? (
                    <Button
                      className={cn(
                        "h-8 min-w-8 px-2 text-xs font-medium",
                        pageItem === data.page
                          ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                          : "hover:bg-muted",
                      )}
                      key={pageItem}
                      onClick={() => setPage(pageItem)}
                      size="sm"
                      variant={pageItem === data.page ? "default" : "outline"}
                    >
                      {pageItem}
                    </Button>
                  ) : (
                    <span className="select-none px-1 text-xs text-muted-foreground" key={`ellipsis-${idx}`}>
                      ...
                    </span>
                  ),
                )}

                <Button
                  className="h-8 gap-1 px-2.5 text-xs font-medium"
                  disabled={data.page >= Math.max(1, data.totalPages)}
                  onClick={() => setPage(data.page + 1)}
                  size="sm"
                  variant="outline"
                >
                  {tSection("pagination.next")}
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      <Dialog
        open={Boolean(investorAction)}
        onOpenChange={(open) => {
          if (!open && !retryingPaymentId) {
            setInvestorAction(null);
            setActionReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogTitle>
            {investorAction?.action === "retry" ? t("confirmRetry") : t("confirmReconcile")}
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("actionDescription")}
          </DialogDescription>
          <div className="mt-4 space-y-2">
            <label className="text-sm font-medium" htmlFor="investor-allocation-reason">
              {t("actionReasonLabel")}
            </label>
            <Textarea
              id="investor-allocation-reason"
              value={actionReason}
              onChange={(event) => setActionReason(event.target.value)}
              placeholder={t("actionReasonPlaceholder")}
              minLength={5}
              maxLength={500}
              autoFocus
            />
            {actionReason.length > 0 && actionReason.trim().length < 5 ? (
              <p className="text-xs text-destructive">{t("actionReasonMinLength")}</p>
            ) : null}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">{t("cancel")}</Button></DialogClose>
            <Button
              disabled={Boolean(retryingPaymentId) || actionReason.trim().length < 5}
              onClick={() => void runInvestorAction()}
            >
              {retryingPaymentId ? t("processing") : investorAction?.action === "retry" ? t("retry") : t("reconcile")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
