"use client";
import { displayError } from "@/lib/display-error";
import { displayText, statusLabel } from "@/lib/display-labels";
import Link from 'next/link';

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CopyableId } from "@/components/ui/copyable-id";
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
import { getFineractResource } from "../services/fineract-api";
import type {
  FinancialResource,
  FinancialResourceItem,
  LoanProduct,
} from "../types";

const money = new Intl.NumberFormat("vi-VN");

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "number" ? money.format(value) : String(value);
}

const TRANSLATABLE_STATUSES: Record<string, string> = {
  "loanproduct.active": "active",
  "loanproduct.inactive": "inactive",
};

function displayCell(t: ReturnType<typeof useTranslations>, value: unknown) {
  if (typeof value === "boolean") {
    return value ? t("statuses.yes") : t("statuses.no");
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    const mappedStatus = TRANSLATABLE_STATUSES[normalized];
    if (mappedStatus) {
      return t(`statuses.${mappedStatus}`);
    }
    // Prettify raw Fineract enum labels such as "someEnum.value".
    if (value.includes(".")) {
      const tail = value.split(".").pop() ?? value;
      return statusLabel(tail.toUpperCase());
    }
  }
  return typeof value === "string" ? displayText(value) : formatValue(value);
}

export function FineractResourcePage({ resource }: { resource: FinancialResource }) {
  const t = useTranslations("fineract");
  const { accessToken } = useAuth();
  const [items, setItems] = useState<FinancialResourceItem[]>([]);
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
      const response = await getFineractResource(accessToken, resource, page);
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
  }, [accessToken, page, resource, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const columns = useMemo(
    () =>
      resource === "users"
        ? ["id", "accountNo", "externalId", "phoneNumber", "officeId", "status"]
        : resource === "loan-products"
          ? ["id", "name", "shortName", "currency", "minPrincipal", "maxPrincipal", "status"]
          : resource === "savings-products"
            ? ["id", "name", "shortName", "currencyCode", "active"]
            : resource === "savings-accounts"
              ? ["id", "accountNo", "clientId", "productId", "currencyCode", "availableBalance", "status"]
              : ["id", "name", "amount", "currencyCode", "chargeTimeType", "chargeCalculationType", "active"],
    [resource],
  );

  function cell(item: FinancialResourceItem, column: string) {
    if (column === "accountNo") {
      const raw = (item as unknown as Record<string, unknown>)[column];
      if (raw === null || raw === undefined || raw === "") return "—";
      const str = String(raw);
      return /^[*\u2022•]+\d+$/.test(str) ? str.replace(/^[*\u2022•]+/, (chars) => "0".repeat(chars.length)) : str;
    }
    if (resource === "loan-products" && column === "currency") {
      return formatValue((item as LoanProduct).currencyCode);
    }
    return displayCell(t, (item as unknown as Record<string, unknown>)[column]);
  }

  // The Fineract proxy has no search endpoint, so filtering runs client-side on the loaded page.
  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter((item) =>
      columns.some((column) =>
        String((item as unknown as Record<string, unknown>)[column === "currency" ? "currencyCode" : column] ?? "")
          .toLowerCase()
          .includes(keyword),
      ),
    );
  }, [columns, items, search]);

  const headerLabels = useMemo(() => columns.map((column) => t(`columns.${column}`)), [columns, t]);

  const handleExport = () =>
    exportToExcel(
      `fineract_${resource}`,
      headerLabels,
      filteredItems.map((item) =>
        columns.map((column) => cell(item, column)),
      ),
    );

  const totalPages = Math.max(1, pagination.totalPages);

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <PageHeader
        description={t(`resources.${resource}.description`)}
        eyebrow={t("eyebrow")}
        title={t(`resources.${resource}.title`)}
      />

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
          sampleRow={columns.map((column) => cell({} as FinancialResourceItem, column))}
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
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/70 backdrop-blur-sm">
                <tr>
                  <th className="w-12 whitespace-nowrap px-4 py-3 text-center text-sm font-semibold text-muted-foreground">STT</th>
                  {headerLabels.map((label) => (
                    <th className="whitespace-nowrap px-4 py-3 text-sm font-semibold text-muted-foreground" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredItems.map((item, index) => (
                  <tr className="transition-colors duration-150 hover:bg-primary-soft/25" key={`${String((item as { id?: unknown }).id)}-${index}`}>
                    <td className="px-4 py-3 text-center font-mono text-xs font-medium text-muted-foreground">
                      {(page - 1) * pagination.size + index + 1}
                    </td>
                    {columns.map((column) => {
                      const value = cell(item, column);
                      if (column === 'id' && ['loan-products', 'savings-products'].includes(resource)) {
                        return (
                          <td className="whitespace-nowrap px-4 py-3" key={column}>
                            <Link className="text-primary underline" href={`/fineract/${resource}/${encodeURIComponent(String(item.id))}`}>{value}</Link>
                          </td>
                        );
                      }
                      if (column === "accountNo") {
                        return (
                          <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-foreground" key={column}>
                            {value}
                          </td>
                        );
                      }
                      if (column === "externalId" && typeof value === "string" && value.startsWith("usr_")) {
                        return (
                          <td className="whitespace-nowrap px-4 py-3" key={column}>
                            <CopyableId id={value} maxLength={14} />
                          </td>
                        );
                      }
                      if (column === "status" || column === "active") {
                        return (
                          <td className="whitespace-nowrap px-4 py-3" key={column}>
                            <Badge variant="outline">{value}</Badge>
                          </td>
                        );
                      }
                      return <td className="whitespace-nowrap px-4 py-3" key={column}>{value}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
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
                  <span className="select-none px-1 text-xs text-muted-foreground" key={`ellipsis-${idx}`}>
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
