"use client";
import { formatDate } from "@/lib/business-format";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";

type Review = {
  id: string;
  fullName: string | null;
  maskedCitizenId: string | null;
  status: string;
  submittedAt: string | null;
  reviewerId: string | null;
};

function statusLabel(status: string, t: ReturnType<typeof useTranslations>) {
  const key = status === "APPROVED" ? "approved" : status === "REJECTED" ? "rejected" : status === "UNDER_REVIEW" ? "manualReview" : "pending";
  return t(`status.${key}`);
}

const PAGE_SIZE = 10;

export function EkycReviewList() {
  const { accessToken } = useAuth();
  const t = useTranslations("users.ekycList");
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await apiRequest<Review[]>("/api/v1/admin/ekyc/reviews", { accessToken }));
    } catch {
      setError(t("page.description"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const filteredRows = rows.filter((row) => {
    const matchesSearch = !search ||
      (row.fullName?.toLowerCase().includes(search.toLowerCase())) ||
      (row.maskedCitizenId?.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" || row.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const paginatedRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleExport = () =>
    exportToExcel(
      "danh_sach_ekyc",
      [
        t("columns.applicantName"),
        t("columns.citizenId"),
        t("columns.verificationStatus"),
        t("columns.submittedAt"),
      ],
      rows.map((row) => [
        row.fullName ?? "",
        row.maskedCitizenId ?? "",
        statusLabel(row.status, t),
        row.submittedAt ?? "",
      ]),
    );

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <FilterCard>
        <FilterSearch
          label={t("columns.applicantName")}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder={t("columns.applicantName")}
          value={search}
        />

        <div className="w-[180px] shrink-0"><Select value={statusFilter} onValueChange={(val) => { setStatusFilter(val); setPage(1); }}>
            <SelectTrigger className="h-9">
              <SelectValue placeholder={t("columns.verificationStatus")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("columns.verificationStatus")}</SelectItem>
              <SelectItem value="PENDING">Đang chờ xử lý</SelectItem>
              <SelectItem value="UNDER_REVIEW">Đang xem xét</SelectItem>
              <SelectItem value="APPROVED">Đã phê duyệt</SelectItem>
              <SelectItem value="REJECTED">Đã từ chối</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => { setSearch(""); setStatusFilter("all"); setPage(1); }}
        >
          Đặt lại
        </Button>
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton disabled={loading || !rows.length} onClick={handleExport} />
        <ImportExcelButton
          entityLabel={t("table.title")}
          sampleRow={["Nguyễn Văn A", "030***123", "PENDING", "2026-08-23T09:30:00Z"]}
          templateFilename="mau_import_ekyc"
          templateHeaders={[
            t("columns.applicantName"),
            t("columns.citizenId"),
            t("columns.verificationStatus"),
            t("columns.submittedAt"),
          ]}
          templateSheet="eKYC"
        />
      </FilterCard>

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      
      {loading ? (
        <TableSkeleton rows={6} />
      ) : filteredRows.length === 0 ? (
        <Card className="p-3">
          <EmptyState message={t("table.description")} title={t("table.title")} />
        </Card>
      ) : (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <table className="w-full min-w-[760px] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/45 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-center w-12">STT</th>
                  <th className="px-4 py-3">{t("columns.applicantName")}</th>
                  <th className="px-4 py-3">{t("columns.citizenId")}</th>
                  <th className="px-4 py-3">{t("columns.verificationStatus")}</th>
                  <th className="px-4 py-3">{t("columns.submittedAt")}</th>
                  <th className="px-4 py-3 text-right">{t("columns.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedRows.map((row, index) => (
                  <tr className="transition-colors hover:bg-primary-soft/25" key={row.id}>
                    <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground font-medium">
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </td>
                    <td className="px-4 py-3 font-medium">{row.fullName ?? t("columns.applicantName")}</td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs">{row.maskedCitizenId ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          row.status === "APPROVED"
                            ? "border-success/30 bg-success/10 text-success font-semibold"
                            : row.status === "REJECTED"
                              ? "border-destructive/30 bg-destructive/10 text-destructive font-semibold"
                              : "border-warning/30 bg-warning/10 text-warning font-semibold"
                        }
                        variant="outline"
                      >
                        {statusLabel(row.status, t)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {row.submittedAt ? formatDate(row.submittedAt) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/ekyc-reviews/${row.id}`}>{t("actions.review")}</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="shrink-0 border-t border-border px-4 py-2.5 text-sm text-muted-foreground bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <span>
              Trang {page}/{totalPages} · {filteredRows.length} hồ sơ eKYC
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="h-8 px-2.5 text-xs font-medium"
              >
                Trước
              </Button>
              {getPaginationPages(page, totalPages).map((pageItem, idx) =>
                typeof pageItem === "number" ? (
                  <Button
                    key={pageItem}
                    size="sm"
                    variant={pageItem === page ? "default" : "outline"}
                    onClick={() => setPage(pageItem)}
                    className={cn(
                      "h-8 min-w-8 px-2 text-xs font-medium",
                      pageItem === page ? "bg-primary text-primary-foreground font-semibold" : "hover:bg-muted"
                    )}
                  >
                    {pageItem}
                  </Button>
                ) : (
                  <span className="select-none px-1 text-xs text-muted-foreground" key={`ellipsis-${idx}`}>
                    ...
                  </span>
                )
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-2.5 text-xs font-medium"
              >
                Tiếp
              </Button>
            </div>
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
