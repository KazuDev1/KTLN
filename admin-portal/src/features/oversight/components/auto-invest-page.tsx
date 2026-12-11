"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Coins,
  History,
  Repeat,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { SummaryCard } from "@/components/cards/summary-card";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import { LoanIdentifier, UserIdentifier } from "@/components/ui/business-id";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/business-format";
import { exportToExcel } from "@/lib/export-excel";
import { semanticBadgeClass } from "@/lib/status-badge";
import { cn } from "@/lib/utils";
import {
  getStaffAutoInvestConfigs,
  getStaffAutoInvestExecutions,
} from "../services/oversight-api";
import type {
  AutoInvestConfigItem,
  AutoInvestConfigListResponse,
  AutoInvestExecutionItem,
  AutoInvestExecutionListResponse,
} from "../types";

const PAGE_SIZE = 20;

const CONFIG_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  PAUSED: "Tạm dừng",
  CANCELLED: "Đã hủy",
};

const EXECUTION_STATUS_LABELS: Record<string, string> = {
  COMPLETED: "Đã khớp lệnh",
  RESERVED: "Đã giữ chỗ",
  PROCESSING: "Đang xử lý",
  FAILED: "Thất bại",
  RECONCILIATION_REQUIRED: "Cần đối soát",
};

const RISK_LABELS: Record<string, string> = {
  LOW: "Thấp",
  MEDIUM: "TB",
  HIGH: "Cao",
};

function formatTermRanges(ranges: Array<{ minMonths: number; maxMonths: number }>) {
  if (!ranges.length) return "—";
  return ranges
    .map((r) => (r.minMonths === r.maxMonths ? `${r.minMonths}T` : `${r.minMonths}–${r.maxMonths}T`))
    .join(", ");
}

export function AutoInvestPage() {
  const tSection = useTranslations("oversight");
  const { accessToken } = useAuth();

  const [activeTab, setActiveTab] = useState<"configs" | "executions">("configs");

  // Tab 1: Configs
  const [configSearch, setConfigSearch] = useState("");
  const [configStatus, setConfigStatus] = useState("");
  const [configPage, setConfigPage] = useState(1);
  const [configsData, setConfigsData] = useState<AutoInvestConfigListResponse | null>(null);
  const [configsLoading, setConfigsLoading] = useState(true);
  const [configsError, setConfigsError] = useState("");

  // Tab 2: Executions
  const [execSearch, setExecSearch] = useState("");
  const [execStatus, setExecStatus] = useState("");
  const [execInvestorFilter, setExecInvestorFilter] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [execPage, setExecPage] = useState(1);
  const [execsData, setExecsData] = useState<AutoInvestExecutionListResponse | null>(null);
  const [execsLoading, setExecsLoading] = useState(false);
  const [execsError, setExecsError] = useState("");

  const loadConfigs = useCallback(async () => {
    if (!accessToken) return;
    setConfigsLoading(true);
    setConfigsError("");
    try {
      setConfigsData(
        await getStaffAutoInvestConfigs(accessToken, {
          page: configPage,
          limit: PAGE_SIZE,
          search: configSearch || undefined,
          status: configStatus || undefined,
        }),
      );
    } catch {
      setConfigsError("Không thể tải danh sách cấu hình khớp lệnh tự động.");
    } finally {
      setConfigsLoading(false);
    }
  }, [accessToken, configPage, configSearch, configStatus]);

  const loadExecutions = useCallback(async () => {
    if (!accessToken) return;
    setExecsLoading(true);
    setExecsError("");
    try {
      setExecsData(
        await getStaffAutoInvestExecutions(accessToken, {
          page: execPage,
          limit: PAGE_SIZE,
          search: execSearch || undefined,
          status: execStatus || undefined,
          investorId: execInvestorFilter?.id || undefined,
        }),
      );
    } catch {
      setExecsError("Không thể tải lịch sử khớp lệnh tự động.");
    } finally {
      setExecsLoading(false);
    }
  }, [accessToken, execInvestorFilter?.id, execPage, execSearch, execStatus]);

  useEffect(() => {
    void loadConfigs();
  }, [loadConfigs]);

  useEffect(() => {
    if (activeTab === "executions") {
      void loadExecutions();
    }
  }, [activeTab, loadExecutions]);

  const summary = configsData?.summary;

  const summaryCards = [
    {
      key: "activeCount",
      label: "Đang bật Auto-Invest",
      value: summary ? String(summary.activeCount) : "—",
      sub: summary
        ? `${summary.totalConfigs} tổng · ${summary.pausedCount} tạm dừng`
        : undefined,
      icon: Users,
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
    },
    {
      key: "totalActiveBudget",
      label: "Tổng ngân sách tự động",
      value: summary ? formatMoney(summary.totalActiveBudget) : "—",
      icon: Wallet,
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "totalActivePrincipal",
      label: "Vốn đang đầu tư tự động",
      value: summary ? formatMoney(summary.totalActivePrincipal) : "—",
      icon: Coins,
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "totalMatchedExecutions",
      label: "Lượt khớp lệnh thành công",
      value: summary ? summary.totalMatchedExecutions.toLocaleString("vi-VN") : "—",
      icon: Activity,
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
    },
  ];

  const handleExportConfigs = () => {
    if (!configsData?.items.length) return;
    exportToExcel(
      `danh_sach_cau_hinh_auto_invest_trang_${configsData.page}`,
      [
        "Nhà đầu tư",
        "Email",
        "Mã ủy quyền",
        "Trạng thái",
        "Tổng ngân sách",
        "Khả dụng",
        "Đang dùng",
        "Mỗi khoản",
        "Lãi suất (%)",
        "Kỳ hạn",
        "Mức rủi ro",
        "Số lệnh đã khớp",
        "Tổng tiền đã khớp",
      ],
      configsData.items.map((item: AutoInvestConfigItem) => [
        item.investorName ?? item.investorId,
        item.investorEmail ?? "",
        item.mandateCode,
        CONFIG_STATUS_LABELS[item.status] ?? item.status,
        item.totalBudget,
        item.eligibleAmount,
        item.activePrincipal,
        item.perLoanAmount,
        `${item.minInterestRate}% - ${item.maxInterestRate}%`,
        formatTermRanges(item.termRanges),
        item.riskLevels.map((r) => RISK_LABELS[r] ?? r).join(", "),
        item.matchedCount,
        item.matchedTotalAmount,
      ]),
    );
  };

  const handleExportExecutions = () => {
    if (!execsData?.items.length) return;
    exportToExcel(
      `lich_su_khop_lenh_tu_dong_trang_${execsData.page}`,
      ["Thời gian", "Nhà đầu tư", "Mã khoản vay", "Số tiền khớp", "Trạng thái", "Mã lỗi"],
      execsData.items.map((item: AutoInvestExecutionItem) => [
        item.createdAt,
        item.investorName ?? item.investorId,
        item.loanReferenceCode ?? item.loanId,
        item.amount,
        EXECUTION_STATUS_LABELS[item.status] ?? item.status,
        item.failureCode ?? "",
      ]),
    );
  };

  const handleViewInvestorExecutions = (item: AutoInvestConfigItem) => {
    setExecInvestorFilter({
      id: item.investorId,
      label: item.investorName ?? item.investorEmail ?? item.investorId,
    });
    setExecPage(1);
    setActiveTab("executions");
  };

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader
        title="Khớp lệnh tự động"
        description="Theo dõi các nhà đầu tư đang bật Auto-Invest, hạn mức ngân sách, tiêu chí chọn khoản vay và lịch sử khớp lệnh tự động."
      />

      <section
        aria-label="Tổng quan khớp lệnh tự động"
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summaryCards.map(({ key, label, value, sub, icon: Icon, iconClass, iconBgClass }) => (
          <SummaryCard key={key} label={label}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <strong className="block truncate text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {configsLoading && !configsData ? "—" : value}
                </strong>
                {sub ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
                ) : null}
              </div>
              <div className={iconBgClass}>
                <Icon className={cn("h-5 w-5 shrink-0", iconClass)} aria-hidden="true" />
              </div>
            </div>
          </SummaryCard>
        ))}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1"
        >
          <button
            aria-selected={activeTab === "configs"}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-all",
              activeTab === "configs"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setActiveTab("configs")}
            role="tab"
            type="button"
          >
            <Repeat className="h-3.5 w-3.5" />
            <span>Danh sách nhà đầu tư</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-semibold">
              {configsData?.total ?? summary?.totalConfigs ?? 0}
            </Badge>
          </button>

          <button
            aria-selected={activeTab === "executions"}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-all",
              activeTab === "executions"
                ? "bg-background font-semibold text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => setActiveTab("executions")}
            role="tab"
            type="button"
          >
            <History className="h-3.5 w-3.5" />
            <span>Lịch sử khớp lệnh</span>
            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-semibold">
              {execsData?.total ?? summary?.totalMatchedExecutions ?? 0}
            </Badge>
          </button>
        </div>
      </div>

      {activeTab === "configs" ? (
        <>
          <FilterCard>
            <FilterSearch
              label="Tìm tên, email, SĐT, mã ủy quyền"
              onChange={(value) => {
                setConfigSearch(value);
                setConfigPage(1);
              }}
              placeholder="Tìm tên, email, SĐT, mã ủy quyền..."
              value={configSearch}
            />
            <div className="w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:grow-0">
              <Select
                onValueChange={(value) => {
                  setConfigStatus(value === "__all__" ? "" : value);
                  setConfigPage(1);
                }}
                value={configStatus || "__all__"}
              >
                <SelectTrigger aria-label="Trạng thái cấu hình" className="h-9 w-full">
                  <SelectValue placeholder="Tất cả trạng thái" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tất cả trạng thái</SelectItem>
                  {["ACTIVE", "PAUSED", "CANCELLED"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {CONFIG_STATUS_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <RefreshToolbarButton loading={configsLoading} onClick={() => void loadConfigs()} />
            <ExportExcelButton
              disabled={configsLoading || !configsData?.items.length}
              onClick={handleExportConfigs}
            />
          </FilterCard>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {configsLoading ? (
              <TableSkeleton rows={8} />
            ) : configsError ? (
              <ErrorState message={configsError} onAction={() => void loadConfigs()} />
            ) : !configsData?.items.length ? (
              <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
                <div className="flex flex-1 items-center justify-center p-8">
                  <EmptyState message="Không có nhà đầu tư nào phù hợp bộ lọc." />
                </div>
              </Card>
            ) : (
              <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
                <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
                  <Table className="min-w-[1120px]">
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-12 text-center">STT</TableHead>
                        <TableHead>Nhà đầu tư</TableHead>
                        <TableHead>Mã ủy quyền</TableHead>
                        <TableHead className="text-right">Ngân sách / Mỗi khoản</TableHead>
                        <TableHead className="text-right">Đang dùng / Khả dụng</TableHead>
                        <TableHead>Tiêu chí khớp lệnh</TableHead>
                        <TableHead className="text-right">Đã khớp</TableHead>
                        <TableHead>Trạng thái</TableHead>
                        <TableHead className="text-right">Thao tác</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {configsData.items.map((item, index) => (
                        <TableRow className="group" key={item.id}>
                          <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                            {(configsData.page - 1) * configsData.limit + index + 1}
                          </TableCell>
                          <TableCell className="min-w-[180px]">
                            <UserIdentifier
                              id={item.investorId}
                              name={item.investorName}
                              email={item.investorEmail ?? item.investorPhone}
                              href={`/investors/${encodeURIComponent(item.investorId)}`}
                              kind="investor"
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className="font-mono text-xs font-medium text-foreground">
                              {item.mandateCode}
                            </span>
                            {item.signedAt ? (
                              <span className="block text-[11px] text-muted-foreground">
                                Ký {formatDate(item.signedAt)}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">
                            <div className="font-semibold text-foreground">
                              {formatMoney(item.totalBudget)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Tối đa {formatMoney(item.perLoanAmount)}/khoản
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">
                            <div className="font-medium text-foreground">
                              {formatMoney(item.activePrincipal)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Khả dụng {formatMoney(item.eligibleAmount)}
                            </div>
                          </TableCell>
                          <TableCell className="min-w-[200px]">
                            <div className="text-xs font-medium text-foreground">
                              Lãi {item.minInterestRate}%–{item.maxInterestRate}% · {formatTermRanges(item.termRanges)}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {item.riskLevels.map((risk) => (
                                <Badge
                                  key={risk}
                                  className={cn(semanticBadgeClass(risk), "px-1.5 py-0 text-[10px]")}
                                  variant="outline"
                                >
                                  {RISK_LABELS[risk] ?? risk}
                                </Badge>
                              ))}
                              {item.autoReinvest ? (
                                <Badge
                                  className="border-primary/25 bg-primary/10 px-1.5 py-0 text-[10px] text-primary"
                                  variant="outline"
                                >
                                  Tái đầu tư
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">
                            <div className="font-semibold text-foreground">
                              {item.matchedCount.toLocaleString("vi-VN")} lượt
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatMoney(item.matchedTotalAmount)}
                            </div>
                            {item.lastMatchedAt ? (
                              <div className="text-[11px] text-muted-foreground">
                                Gần nhất {formatDate(item.lastMatchedAt)}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              className={cn(semanticBadgeClass(item.status), "whitespace-nowrap")}
                              variant="outline"
                            >
                              {CONFIG_STATUS_LABELS[item.status] ?? item.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Button
                              className="h-8 text-xs"
                              onClick={() => handleViewInvestorExecutions(item)}
                              size="sm"
                              variant="outline"
                            >
                              Xem lệnh khớp
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {tSection("pagination.summary", {
                      page: configsData.page,
                      totalPages: Math.max(1, configsData.totalPages),
                      total: configsData.total,
                    })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      className="h-8 gap-1 px-2.5 text-xs font-medium"
                      disabled={configsData.page <= 1}
                      onClick={() => setConfigPage(Math.max(1, configsData.page - 1))}
                      size="sm"
                      variant="outline"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      {tSection("pagination.previous")}
                    </Button>

                    <PaginationPageButtons
                      page={configsData.page}
                      totalPages={Math.max(1, configsData.totalPages)}
                      onPageChange={setConfigPage}
                    />

                    <Button
                      className="h-8 gap-1 px-2.5 text-xs font-medium"
                      disabled={configsData.page >= Math.max(1, configsData.totalPages)}
                      onClick={() => setConfigPage(configsData.page + 1)}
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
        </>
      ) : (
        <>
          <FilterCard
            secondary={
              execInvestorFilter ? (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Đang lọc theo nhà đầu tư:</span>
                  <Badge variant="outline" className="gap-1.5 bg-background pr-1 text-xs font-medium">
                    <span>{execInvestorFilter.label}</span>
                    <button
                      aria-label="Xóa bộ lọc nhà đầu tư"
                      className="rounded-sm p-0.5 hover:bg-muted"
                      onClick={() => {
                        setExecInvestorFilter(null);
                        setExecPage(1);
                      }}
                      type="button"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                </div>
              ) : undefined
            }
          >
            <FilterSearch
              label="Tìm mã khoản vay, tên hoặc email nhà đầu tư"
              onChange={(value) => {
                setExecSearch(value);
                setExecPage(1);
              }}
              placeholder="Tìm mã khoản vay, tên/email nhà đầu tư..."
              value={execSearch}
            />
            <div className="w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:grow-0">
              <Select
                onValueChange={(value) => {
                  setExecStatus(value === "__all__" ? "" : value);
                  setExecPage(1);
                }}
                value={execStatus || "__all__"}
              >
                <SelectTrigger aria-label="Trạng thái khớp lệnh" className="h-9 w-full">
                  <SelectValue placeholder="Tất cả trạng thái" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tất cả trạng thái</SelectItem>
                  {["COMPLETED", "RESERVED", "PROCESSING", "FAILED", "RECONCILIATION_REQUIRED"].map(
                    (value) => (
                      <SelectItem key={value} value={value}>
                        {EXECUTION_STATUS_LABELS[value]}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <RefreshToolbarButton loading={execsLoading} onClick={() => void loadExecutions()} />
            <ExportExcelButton
              disabled={execsLoading || !execsData?.items.length}
              onClick={handleExportExecutions}
            />
          </FilterCard>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {execsLoading ? (
              <TableSkeleton rows={8} />
            ) : execsError ? (
              <ErrorState message={execsError} onAction={() => void loadExecutions()} />
            ) : !execsData?.items.length ? (
              <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
                <div className="flex flex-1 items-center justify-center p-8">
                  <EmptyState message="Không có lịch sử khớp lệnh tự động nào phù hợp bộ lọc." />
                </div>
              </Card>
            ) : (
              <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
                <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
                  <Table className="min-w-[960px]">
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-12 text-center">STT</TableHead>
                        <TableHead>Thời gian</TableHead>
                        <TableHead>Nhà đầu tư</TableHead>
                        <TableHead>Khoản vay</TableHead>
                        <TableHead className="text-right">Số tiền khớp</TableHead>
                        <TableHead>Trạng thái</TableHead>
                        <TableHead>Mã lỗi / Ghi chú</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {execsData.items.map((item, index) => (
                        <TableRow className="group" key={item.id}>
                          <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                            {(execsData.page - 1) * execsData.limit + index + 1}
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                            {formatDate(item.createdAt)}
                          </TableCell>
                          <TableCell className="min-w-[180px]">
                            <UserIdentifier
                              id={item.investorId}
                              name={item.investorName}
                              email={item.investorEmail}
                              href={`/investors/${encodeURIComponent(item.investorId)}`}
                              kind="investor"
                            />
                          </TableCell>
                          <TableCell className="min-w-[180px]">
                            <LoanIdentifier
                              loanId={item.loanId}
                              referenceCode={item.loanReferenceCode}
                              status={item.loanStatus}
                              href={`/loans/${encodeURIComponent(item.loanId)}`}
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
                            {formatMoney(item.amount)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              className={cn(semanticBadgeClass(item.status), "whitespace-nowrap")}
                              variant="outline"
                            >
                              {EXECUTION_STATUS_LABELS[item.status] ?? item.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {item.failureCode ? (
                              <span className="font-mono text-destructive">{item.failureCode}</span>
                            ) : item.investmentId ? (
                              <span className="font-mono">{item.investmentId}</span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {tSection("pagination.summary", {
                      page: execsData.page,
                      totalPages: Math.max(1, execsData.totalPages),
                      total: execsData.total,
                    })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      className="h-8 gap-1 px-2.5 text-xs font-medium"
                      disabled={execsData.page <= 1}
                      onClick={() => setExecPage(Math.max(1, execsData.page - 1))}
                      size="sm"
                      variant="outline"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      {tSection("pagination.previous")}
                    </Button>

                    <PaginationPageButtons
                      page={execsData.page}
                      totalPages={Math.max(1, execsData.totalPages)}
                      onPageChange={setExecPage}
                    />

                    <Button
                      className="h-8 gap-1 px-2.5 text-xs font-medium"
                      disabled={execsData.page >= Math.max(1, execsData.totalPages)}
                      onClick={() => setExecPage(execsData.page + 1)}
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
        </>
      )}
    </PageContainer>
  );
}
