"use client";
import { displayError } from "@/lib/display-error";
import { displayText, statusLabel } from "@/lib/display-labels";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Landmark, Wallet } from "lucide-react";
import { SummaryCard } from "@/components/cards/summary-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  ImportExcelButton,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { semanticBadgeClass } from "@/lib/status-badge";
import { getSavingsAccounts } from "../services/fineract-api";
import type { SavingsAccount } from "../types";

const resource = "savings-accounts";
const columns = [
  "id",
  "accountNo",
  "clientId",
  "productId",
  "currencyCode",
  "availableBalance",
  "status",
];

const money = new Intl.NumberFormat("vi-VN");

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "number" ? money.format(value) : String(value);
}

function displayCell(t: ReturnType<typeof useTranslations>, value: unknown) {
  if (typeof value === "boolean") {
    return value ? t("statuses.yes") : t("statuses.no");
  }
  if (typeof value === "string") {
    // Prettify raw Fineract enum labels such as "someEnum.value".
    if (value.includes(".")) {
      const tail = value.split(".").pop() ?? value;
      return statusLabel(tail.toUpperCase());
    }
  }
  return typeof value === "string" ? displayText(value) : formatValue(value);
}

export function FineractSavingsAccountsPage() {
  const t = useTranslations("fineract");
  const { accessToken } = useAuth();
  const [items, setItems] = useState<SavingsAccount[]>([]);
  const [pagination, setPagination] = useState({ page: 1, size: 20, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const response = await getSavingsAccounts(accessToken, page);
      setItems(response.data);
      setPagination(response.pagination);
    } catch (caught) {
      const message =
        caught instanceof Error
          ? displayError(caught.message)
          : typeof caught === "object" && caught !== null && "message" in caught && typeof caught.message === "string"
            ? caught.message
            : t("loadError");
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function cell(item: SavingsAccount, column: string) {
    if (column === "accountNo") {
      const raw = (item as unknown as Record<string, unknown>)[column];
      if (raw === null || raw === undefined || raw === "") return "—";
      const str = String(raw);
      return /^[*\u2022•]+\d+$/.test(str) ? str.replace(/^[*\u2022•]+/, (chars) => "0".repeat(chars.length)) : str;
    }
    return displayCell(t, (item as unknown as Record<string, unknown>)[column]);
  }

  // The Fineract proxy has no search endpoint, so filtering runs client-side on the loaded page.
  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter((item) =>
      columns.some((column) =>
        String((item as unknown as Record<string, unknown>)[column] ?? "")
          .toLowerCase()
          .includes(keyword),
      ),
    );
  }, [items, search]);

  const headerLabels = useMemo(() => columns.map((column) => t(`columns.${column}`)), [t]);

  const handleExport = () =>
    exportToExcel(
      `fineract_${resource}`,
      headerLabels,
      filteredItems.map((item) =>
        columns.map((column) => cell(item, column)),
      ),
    );

  const totalPages = Math.max(1, pagination.totalPages);
  const activeCountOnPage = useMemo(
    () =>
      items.filter((item) =>
        String((item as { status?: unknown }).status ?? "")
          .toUpperCase()
          .includes("ACTIVE"),
      ).length,
    [items],
  );
  const pageBalanceTotal = useMemo(
    () =>
      items.reduce((sum, item) => {
        const balance = Number(
          (item as { availableBalance?: unknown }).availableBalance ?? 0,
        );
        return sum + (Number.isFinite(balance) ? balance : 0);
      }, 0),
    [items],
  );

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <PageHeader
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại Cài đặt
            </Link>
          </Button>
        }
        description={t(`resources.${resource}.description`)}
        eyebrow={t("eyebrow")}
        title={t(`resources.${resource}.title`)}
      />

      <section
        aria-label={t(`resources.${resource}.title`)}
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-3"
      >
        <SummaryCard label="Tổng tài khoản">
          <div className="flex items-center justify-between">
            <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : money.format(pagination.total)}
            </strong>
            <div className="rounded-lg border border-border/60 bg-primary/10 p-2">
              <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
          </div>
        </SummaryCard>
        <SummaryCard label="Hoạt động (trang hiện tại)">
          <div className="flex items-center justify-between">
            <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : `${activeCountOnPage}/${items.length}`}
            </strong>
            <div className="rounded-lg border border-border/60 bg-emerald-500/10 p-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>
          </div>
        </SummaryCard>
        <SummaryCard label="Tổng số dư trang hiện tại (VND)">
          <div className="flex items-center justify-between">
            <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : money.format(pageBalanceTotal)}
            </strong>
            <div className="rounded-lg border border-border/60 bg-sky-500/10 p-2">
              <Wallet className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            </div>
          </div>
        </SummaryCard>
      </section>

      <FilterCard>
        <FilterSearch
          label={t("search")}
          onChange={setSearch}
          placeholder={t("search")}
          value={search}
        />
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !filteredItems.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t(`resources.${resource}.title`)}
          sampleRow={columns.map((column) => cell({} as SavingsAccount, column))}
          templateFilename={`mau_import_${resource}`}
          templateHeaders={headerLabels}
          templateSheet={t(`resources.${resource}.title`)}
        />
      </FilterCard>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onAction={() => void load()} />
      ) : filteredItems.length === 0 ? (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState message={t("empty")} title={t(`resources.${resource}.title`)} />
          </div>
        </Card>
      ) : (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <Table className="min-w-[760px]">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 text-center">STT</TableHead>
                  {headerLabels.map((label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item, index) => (
                  <TableRow key={`${String((item as { id?: unknown }).id)}-${index}`}>
                    <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                      {(page - 1) * pagination.size + index + 1}
                    </TableCell>
                    {columns.map((column) => {
                      const value = cell(item, column);
                      if (column === "accountNo") {
                        return (
                          <TableCell className="whitespace-nowrap font-mono font-medium text-foreground" key={column}>
                            {value}
                          </TableCell>
                        );
                      }
                      if (column === "status") {
                        return (
                          <TableCell className="whitespace-nowrap" key={column}>
                            <Badge variant="outline" className={semanticBadgeClass(String((item as { status?: unknown }).status ?? ""))}>
                              {value}
                            </Badge>
                          </TableCell>
                        );
                      }
                      return (
                        <TableCell
                          className={cn(
                            "whitespace-nowrap",
                            column === "availableBalance" && "text-right font-medium tabular-nums",
                          )}
                          key={column}
                        >
                          {value}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>{t("total", { count: pagination.total })}</span>
            <div className="flex items-center gap-1.5">
              <Button
                className="h-8 gap-1 px-2.5 text-xs font-medium"
                disabled={page <= 1}
                onClick={() => setPage((current) => current - 1)}
                size="sm"
                variant="outline"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>

              {getPaginationPages(page, totalPages).map((pageItem, idx) =>
                typeof pageItem === "number" ? (
                  <Button
                    className={cn(
                      "h-8 min-w-8 px-2 text-xs font-medium",
                      pageItem !== page && "hidden sm:inline-flex",
                      pageItem === page
                        ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                        : "hover:bg-muted",
                    )}
                    key={pageItem}
                    onClick={() => setPage(pageItem)}
                    size="sm"
                    variant={pageItem === page ? "default" : "outline"}
                  >
                    {pageItem}
                  </Button>
                ) : (
                  <span className="hidden select-none px-1 text-xs text-muted-foreground sm:inline" key={`ellipsis-${idx}`}>
                    ...
                  </span>
                ),
              )}

              <Button
                className="h-8 gap-1 px-2.5 text-xs font-medium"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
                size="sm"
                variant="outline"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
