"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw, Search } from "lucide-react";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingState } from "@/components/feedback/loading-state";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";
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

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <Card className="shrink-0 border shadow-2xs">
        <CardContent className="p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9 h-9 text-sm"
                placeholder={t("columns.applicantName")}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            
            <div className="w-[180px] shrink-0"><Select value={statusFilter} onValueChange={(val) => { setStatusFilter(val); setPage(1); }}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder={t("columns.verificationStatus")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("columns.verificationStatus")}</SelectItem>
                  <SelectItem value="PENDING">PENDING</SelectItem>
                  <SelectItem value="UNDER_REVIEW">UNDER_REVIEW</SelectItem>
                  <SelectItem value="APPROVED">APPROVED</SelectItem>
                  <SelectItem value="REJECTED">REJECTED</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => { setSearch(""); setStatusFilter("all"); setPage(1); }}
                className="h-9 text-sm"
              >
                {t("actions.refresh") ? "Đặt lại" : "Reset"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => void load()}
                className="h-9 text-sm gap-1.5"
              >
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                {t("actions.refresh")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      
      {loading ? (
        <LoadingState />
      ) : filteredRows.length === 0 ? (
        <Card className="min-h-[23rem] p-5">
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
                      {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}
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
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={p === page ? "default" : "outline"}
                  onClick={() => setPage(p)}
                  className={cn(
                    "h-8 min-w-8 px-2 text-xs font-medium",
                    p === page ? "bg-primary text-primary-foreground font-semibold" : "hover:bg-muted"
                  )}
                >
                  {p}
                </Button>
              ))}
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
