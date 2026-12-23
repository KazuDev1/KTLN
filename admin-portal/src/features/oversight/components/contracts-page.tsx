"use client";

import { registerChatFilters } from "@/features/ai-chat/ai-chat-context";
import { formatDate } from "@/lib/business-format";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, FileCheck2, FileSignature, FileText } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { semanticBadgeClass } from "@/lib/status-badge";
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
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import { createLatestRequest } from "@/lib/latest-request";
import { cn } from "@/lib/utils";
import { getStaffContractPdf, getStaffContracts, getStaffSigning } from "../services/oversight-api";
import { appToast } from "@/lib/toast";
import type { ContractListResponse, ContractSigning, SigningStatus } from "../types";
import { ContractSigningPanel } from "./contract-signing-panel";
import { UserIdentifier, LoanIdentifier, TransactionIdentifier } from "@/components/ui/business-id";

const PAGE_SIZE = 20;

function statusClass(status: string) {
  return semanticBadgeClass(status);
}

export function ContractsPage({ loanId, initialSearch = "" }: { loanId?: string; initialSearch?: string }) {
  const t = useTranslations("oversight.contracts");
  const tSection = useTranslations("oversight");
  const { accessToken } = useAuth();
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState("");
  const [signingStatus, setSigningStatus] = useState<SigningStatus | "">("");
  const [signing, setSigning] = useState<ContractSigning | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const signingRequests = useRef(createLatestRequest());
  const [scope, setScope] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ContractListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const requests = useRef(createLatestRequest());
  useEffect(() => registerChatFilters("/contracts", { scope, status, signingStatus }), [scope, status, signingStatus]);

  const load = useCallback(async () => {
    if (!accessToken) return;
    const isCurrent = requests.current.begin("contracts");
    setLoading(true);
    setError("");
    try {
      const result = await getStaffContracts(accessToken, {
        page,
        limit: PAGE_SIZE,
        search: search || undefined,
        status: status || undefined,
        signingStatus: signingStatus || undefined,
        scope: scope || undefined,
        loanId,
      });
      if (isCurrent()) setData(result);
    } catch {
      if (isCurrent()) setError(t("error"));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [accessToken, loanId, page, search, status, scope, signingStatus, t]);

  async function refreshSigning(item: ContractSigning) {
    if (!accessToken) return;
    const current = signingRequests.current.begin(item.contractId);
    setRefreshing(true);
    try {
      const latest = await getStaffSigning(accessToken, item.loanId);
      if (!current()) return;
      if (!latest || latest.contractId !== item.contractId || latest.version !== item.version) {
        setSigning(null);
        appToast.error({ title: t("signing.refreshError") });
        await load();
        return;
      }
      setSigning(latest);
    } catch {
      if (current()) appToast.error({ title: t("signing.refreshError") });
    } finally {
      if (current()) setRefreshing(false);
    }
  }

  async function openPdf(id: string) {
    if (!accessToken || openingId) return;
    const tab = window.open("", "_blank");
    if (!tab) {
      appToast.error({ title: t("pdfPopupBlocked") });
      return;
    }
    tab.opener = null;
    tab.document.title = t("pdfLoading");
    tab.document.body.textContent = t("pdfLoading");
    setOpeningId(id);
    try {
      const pdf = await getStaffContractPdf(accessToken, id);
      if (tab.closed) return;
      const url = URL.createObjectURL(pdf);
      tab.location.replace(url);
      const release = window.setInterval(() => {
        if (!tab.closed) return;
        window.clearInterval(release);
        URL.revokeObjectURL(url);
      }, 1000);
    } catch {
      tab.close();
      appToast.error({ title: t("pdfError") });
    } finally {
      setOpeningId(null);
    }
  }

  useEffect(() => {
    const gate = requests.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => gate.invalidate();
  }, [load]);

  const columns = [
    t("columns.createdAt"),
    t("columns.borrower"),
    t("columns.loan"),
    t("columns.scope"),
    t("columns.version"),
    t("columns.status"),
    t("columns.signature"),
    t("columns.smartCa"),
    t("columns.document"),
  ];

  const handleExport = () => {
    if (!data?.items.length) return;
    exportToExcel(
      `danh_sach_hop_dong_trang_${data.page}`,
      columns.slice(0, 7),
      data.items.map((item) => [
        item.createdAt,
        item.borrowerName ?? item.userId,
        item.loanId ?? "",
        t(`scope.${item.scope}`),
        `v${item.version}`,
        item.status,
        item.signing
          ? t("signing.progress", { signed: item.signing.signedCount, total: item.signing.totalCount })
          : item.signatureMethod ?? "",
      ]),
    );
  };

  const summaryCards = [
    {
      key: "total",
      label: t("kpis.total"),
      value: data ? String(data.total) : "—",
      icon: FileText,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "signed",
      label: t("kpis.signed"),
      value: data ? String(data.summary.signedCount) : "—",
      icon: FileCheck2,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
    },
    {
      key: "pending",
      label: t("kpis.pending"),
      value: data ? String(data.summary.statusBreakdown.PENDING ?? 0) : "—",
      icon: FileSignature,
      cardClass: "",
      iconClass: "text-warning",
      iconBgClass: "rounded-lg border border-border/60 bg-amber-500/10 p-2",
    },
  ];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader title={t("title")} />

      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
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

      {loanId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-4 py-2 text-sm">
          <span>{t("loanFilter", { loanId })}</span>
          <Button asChild size="sm" variant="outline"><Link href="/contracts">{t("clearLoanFilter")}</Link></Button>
        </div>
      )}
      <FilterCard>
        <FilterSearch
          label={t("filters.search")}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder={t("filters.search")}
          value={search}
        />
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:grow-0">
          <Select
            onValueChange={(value) => {
              setStatus(value === "__all__" ? "" : value);
              setPage(1);
            }}
            value={status || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.status")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allStatuses")}</SelectItem>
              {["PENDING", "ACTIVE", "COMPLETED", "CANCELLED"].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`status.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:grow-0">
          <Select
            onValueChange={(value) => {
              setScope(value === "__all__" ? "" : value);
              setPage(1);
            }}
            value={scope || "__all__"}
          >
            <SelectTrigger aria-label={t("filters.scope")} className="h-9 w-full">
              <SelectValue placeholder={t("filters.allScopes")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("filters.allScopes")}</SelectItem>
              <SelectItem value="APPLICATION">{t("scope.APPLICATION")}</SelectItem>
              <SelectItem value="FUNDED">{t("scope.FUNDED")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[160px]">
          <Select
            value={signingStatus || "__all__"}
            onValueChange={(value) => {
              setSigningStatus(value === "__all__" ? "" : value as SigningStatus);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label={t("signing.title")} className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t("signing.all")}</SelectItem>
              {["PENDING", "SIGNED", "EXPIRED", "DECLINED"].map((value) => (
                <SelectItem key={value} value={value}>{t(`signing.state.${value}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !data?.items.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("title")}
          sampleRow={["2026-08-23T09:30:00Z", "Nguyễn Văn A", "LN-2026-0001", "FUNDED", "v1", "ACTIVE", "SMART_CA"]}
          templateFilename="mau_import_hop_dong"
          templateHeaders={columns.slice(0, 7)}
          templateSheet="Hợp đồng"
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
          <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
            <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
              <Table className="min-w-[1150px]">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-12 text-center">STT</TableHead>
                    {columns.map((column) => (
                      <TableHead key={column}>{column}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((item, index) => (
                    <TableRow className="group" key={item.id}>
                      <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                        {(data.page - 1) * (data.limit ?? PAGE_SIZE) + index + 1}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </TableCell>
                      <TableCell className="min-w-[160px]">
                        <UserIdentifier
                          id={item.userId}
                          name={item.borrowerName}
                          email={item.borrowerEmail}
                          href={`/borrowers/${encodeURIComponent(item.userId)}`}
                          kind="borrower"
                        />
                      </TableCell>
                      <TableCell className="min-w-[160px]">
                        <LoanIdentifier
                          loanId={item.loanId}
                          status={item.loanStatus}
                          href={item.loanId ? `/loans/${encodeURIComponent(item.loanId)}` : undefined}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{t(`scope.${item.scope}`)}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs">v{item.version}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge className={cn(statusClass(item.status), "whitespace-nowrap")} variant="outline">
                          {t(`status.${item.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {item.signing ? (
                          <div className="space-y-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-auto p-0 text-xs text-primary hover:underline"
                              aria-label={`${t("signing.detail")} · ${item.signing.referenceCode || item.id}`}
                              onClick={() => {
                                if (!item.signing) return;
                                setSigning(item.signing);
                                void refreshSigning(item.signing);
                              }}
                            >
                              <FileSignature className="size-3.5" />
                              {t("signing.progress", { signed: item.signing.signedCount, total: item.signing.totalCount })}
                            </Button>
                            {item.signing.signingStatus === "PENDING" ? (
                              <div className="text-muted-foreground">{t("signing.deadline")} · {formatDate(item.signing.deadlineAt)}</div>
                            ) : item.signing.signingStatus !== "SIGNED" ? (
                              <div className="text-destructive">{t(`signing.state.${item.signing.signingStatus}`)}</div>
                            ) : null}
                          </div>
                        ) : item.signatureMethod ? t(`signature.${item.signatureMethod}`) : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <TransactionIdentifier
                          hash={item.smartCaTransactionId}
                          label={t("columns.smartCa")}
                          prefixLength={8}
                          suffixLength={5}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {item.canViewSignedPdf ? (
                          <Button type="button" size="sm" variant="outline" className="h-8 text-xs" disabled={Boolean(openingId)} onClick={() => void openPdf(item.id)}>
                            {openingId === item.id ? t("pdfLoading") : t("viewPdf")}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">{t("pdfUnavailable")}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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

                <PaginationPageButtons page={data.page} totalPages={Math.max(1, data.totalPages)} onPageChange={setPage} />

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
      <Dialog open={Boolean(signing)} onOpenChange={(open) => {
        if (open) return;
        signingRequests.current.invalidate();
        setSigning(null);
        setRefreshing(false);
        void load();
      }}>
        {signing && (
          <DialogContent className="max-w-4xl space-y-5">
            <DialogHeader>
              <DialogTitle>{t("signing.title")}</DialogTitle>
              <DialogDescription>{t("signing.subtitle")}</DialogDescription>
            </DialogHeader>
            <ContractSigningPanel
              signing={signing}
              refresh={() => refreshSigning(signing)}
              refreshing={refreshing}
            />
          </DialogContent>
        )}
      </Dialog>
    </PageContainer>
  );
}
