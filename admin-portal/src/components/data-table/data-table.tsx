"use client";

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingState } from "@/components/feedback/loading-state";
import { cn } from "@/lib/utils";

export interface DataTableProps<TData, TValue> {
  actions?: ReactNode;
  bulkActions?: ReactNode;
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  dateFilter?: ReactNode;
  error?: string;
  filterClassName?: string;
  loading?: boolean;
  searchClassName?: string;
  searchPlaceholder?: string;
  statusFilter?: ReactNode;
  tableClassName?: string;
  toolbarClassName?: string;
  pageSize?: number;
}

export function DataTable<TData, TValue>({
  actions,
  bulkActions,
  columns,
  data,
  dateFilter,
  error,
  filterClassName,
  loading,
  searchClassName,
  searchPlaceholder,
  statusFilter,
  tableClassName,
  toolbarClassName,
  pageSize = 10,
}: DataTableProps<TData, TValue>) {
  const tCommon = useTranslations("common");
  const tTable = useTranslations("table");
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({});
  const visibleColumns = useMemo(() => columns, [columns]);

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    columns: visibleColumns,
    data,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    initialState: {
      pagination: {
        pageSize,
      },
    },
    onColumnVisibilityChange: setColumnVisibility,
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    state: {
      columnVisibility,
      globalFilter,
      sorting,
    },
  });

  if (loading) {
    return <LoadingState label={tTable("loading")} />;
  }

  if (error) {
    return <ErrorState message={error} title={tTable("unableToLoad")} />;
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className={cn("flex flex-col gap-3 md:flex-row md:items-center", toolbarClassName)}>
        <Input
          className={cn("md:max-w-xs", searchClassName)}
          onChange={(event) => setGlobalFilter(event.target.value)}
          placeholder={searchPlaceholder ?? tCommon("header.searchPlaceholder")}
          value={globalFilter}
        />
        <div className={cn("flex flex-1 flex-wrap gap-2", filterClassName)}>
          {statusFilter}
          {dateFilter}
        </div>
        <div className="flex flex-wrap gap-2">
          <details className="relative">
            <summary className="inline-flex h-9 cursor-pointer items-center rounded-[var(--radius-md)] border border-border bg-card px-3 text-xs font-semibold transition-colors hover:border-primary/35 hover:bg-primary-soft/45">
              {tCommon("actions.columns")}
            </summary>
            <div className="absolute right-0 z-20 mt-2 min-w-44 rounded-[var(--radius-md)] border border-border bg-popover p-2 shadow-[var(--shadow-sm)]">
              {table.getAllLeafColumns().map((column) => (
                <label
                  className="flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm hover:bg-primary-soft/45"
                  key={column.id}
                >
                  <input
                    checked={column.getIsVisible()}
                    className="h-4 w-4 accent-primary"
                    disabled={!column.getCanHide()}
                    onChange={column.getToggleVisibilityHandler()}
                    type="checkbox"
                  />
                  {column.id}
                </label>
              ))}
            </div>
          </details>
          {bulkActions}
          {actions}
        </div>
      </div>
      <div className="min-h-[23rem] overflow-x-auto rounded-[var(--radius-lg)] border border-border bg-card shadow-[var(--shadow-xs)] scrollbar-thin">
        <table className={cn("w-full min-w-[720px] border-collapse text-sm", tableClassName)}>
          <thead className="bg-primary-soft/45">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th
                    className="h-11 px-3 text-left text-[13px] font-semibold uppercase tracking-wide text-muted-foreground"
                    key={header.id}
                  >
                    {header.isPlaceholder ? null : (
                      <button
                        className="inline-flex items-center gap-1"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ChevronsUpDown className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <tr className="border-t border-border-subtle transition-colors hover:bg-primary-soft/25" key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td className="h-12 px-3 align-middle" key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length}>
                  <EmptyState
                    message={tTable("emptyMessage")}
                    title={tTable("emptyTitle")}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {tTable("page", {
            page: table.getState().pagination.pageIndex + 1,
            total: table.getPageCount() || 1,
          })}
        </p>
        <div className="flex gap-2">
          <Button
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
            size="sm"
            variant="outline"
          >
            <ChevronLeft className="h-4 w-4" />
            {tCommon("actions.previous")}
          </Button>
          <Button
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
            size="sm"
            variant="outline"
          >
            {tCommon("actions.next")}
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
