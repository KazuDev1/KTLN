"use client";
/* eslint-disable @next/next/no-img-element -- Images use authorized, short-lived URLs. */
import { formatDate } from "@/lib/business-format";
import { displayError } from "@/lib/display-error";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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
import { apiRequest, type ApiError } from "@/services/api-client";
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
  version: number;
};

function statusLabel(status: string, t: ReturnType<typeof useTranslations>) {
  const key = status === "APPROVED" ? "approved" : status === "REJECTED" ? "rejected" : status === "UNDER_REVIEW" ? "manualReview" : "pending";
  return t(`status.${key}`);
}

const PAGE_SIZE = 10;

function CitizenIdCell({ id, maskedCitizenId, expanded }: Pick<Review, "id" | "maskedCitizenId"> & { expanded: boolean }) {
  const { accessToken } = useAuth();
  const [result, setResult] = useState<{ citizenId?: string; error?: string }>();

  useEffect(() => {
    if (!accessToken || !maskedCitizenId || !expanded) return;
    let active = true;
    void apiRequest<{ citizenId: string }>(
        `/api/v1/admin/ekyc/reviews/${encodeURIComponent(id)}/citizen-id`,
        { accessToken, method: "POST" },
      )
      .then((value) => { if (active) setResult(value); })
      .catch((error: ApiError) => {
        if (!active) return;
        const endpointMissing = error.status === 404 && error.message?.includes("Cannot POST");
        setResult({
          error: endpointMissing
            ? "Backend chưa nạp API đọc số CCCD."
            : error.message ? displayError(error.message) : "Không tải được số CCCD.",
        });
      });
    return () => { active = false; };
  }, [accessToken, expanded, id, maskedCitizenId]);

  return (
    <td className="px-4 py-3">
      <span className="font-mono text-xs">{(expanded ? result?.citizenId : undefined) ?? maskedCitizenId ?? "—"}</span>
      {expanded && result?.error ? <p className="text-xs text-destructive">{result.error}</p> : null}
    </td>
  );
}

type ReviewDetail = Pick<Review, "status" | "reviewerId"> & {
  version: number;
  images: { side: string; url: string }[];
  rejectionReason: string | null;
  updateRequestReason: string | null;
};

const imageLabels: Record<string, string> = { FRONT: "Mặt trước", BACK: "Mặt sau", SELFIE: "Khuôn mặt" };
const claimable = (status: string) => ["SUBMITTED", "PENDING", "MANUAL_REVIEW"].includes(status);

function ReviewCells({ row, expanded, onExpand, onDecided }: {
  row: Review;
  expanded: boolean;
  onExpand: () => void;
  onDecided: () => Promise<void>;
}) {
  const { accessToken, user } = useAuth();
  const t = useTranslations("users.ekyc");
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [claimedVersion, setClaimedVersion] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<ReviewDetail["images"][number] | null>(null);
  const lock = useRef(false);
  const path = `/api/v1/admin/ekyc/reviews/${encodeURIComponent(row.id)}`;

  useEffect(() => {
    if (!accessToken || !expanded) return;
    let active = true;
    void apiRequest<ReviewDetail>(path, { accessToken })
      .then((result) => { if (active) setDetail(result); })
      .catch(() => { if (active) setError("Không tải được ảnh hồ sơ."); });
    return () => { active = false; };
  }, [accessToken, expanded, path, attempt]);

  const latest = detail && detail.version >= row.version ? detail : row;
  const current = claimedVersion !== null && claimedVersion > latest.version
    ? { version: claimedVersion, status: "UNDER_REVIEW", reviewerId: user?.id }
    : latest;
  const canDecide = Boolean(user && (
    claimable(current.status) || (current.status === "UNDER_REVIEW" && current.reviewerId === user.id)
  ));

  async function decide(action: "APPROVE" | "REJECT") {
    if (!accessToken || !canDecide || lock.current) return;
    if (action === "REJECT" && reason.trim().length < 5) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      let version = current.version;
      if (claimable(current.status)) {
        const claim = await apiRequest<{ version: number }>(`${path}/claim`, { accessToken, method: "POST" });
        version = claim.version;
        setClaimedVersion(version);
      }
      await apiRequest(`${path}/decision`, {
        accessToken,
        method: "POST",
        body: JSON.stringify({ action, expectedVersion: version, reason: action === "APPROVE" ? t("dialogs.approveComment") : reason.trim() }),
      });
      setRejectOpen(false);
      setDetail(null);
      setClaimedVersion(null);
      await onDecided();
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không thể xử lý hồ sơ.");
      setAttempt((value) => value + 1);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <td className="px-4 py-3">
        {!expanded ? (
          <Button size="sm" variant="outline" onClick={onExpand}>Xem ảnh</Button>
        ) : detail ? (
          <div className="flex gap-2">
            {detail.images.length === 0 ? "—" : detail.images.map((image) => (
              <button type="button" key={image.side} onClick={() => setPreview(image)} className="rounded border p-1 text-center text-xs hover:bg-muted">
                <img src={image.url} alt={imageLabels[image.side] ?? image.side} className="h-16 w-20 object-contain" />
                <span>{imageLabels[image.side] ?? image.side}</span>
              </button>
            ))}
          </div>
        ) : error ? (
          <Button size="sm" variant="outline" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Tải lại ảnh</Button>
        ) : <span className="text-muted-foreground">Đang tải ảnh…</span>}
      </td>
      <td className="px-4 py-3 text-right">
        {canDecide ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" disabled={busy} onClick={() => void decide("APPROVE")}>{t("actions.approve")}</Button>
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => { setReason(""); setError(""); setRejectOpen(true); }}>{t("actions.reject")}</Button>
          </div>
        ) : <span className="text-muted-foreground">{detail?.rejectionReason ?? detail?.updateRequestReason ?? "—"}</span>}
        {error && !rejectOpen ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p> : null}
        <Dialog open={rejectOpen} onOpenChange={(open) => { if (!open && !busy) setRejectOpen(false); }}>
          <DialogContent>
            <DialogTitle>{t("actions.reject")}</DialogTitle>
            <Textarea aria-label={t("dialogs.rejectReason")} placeholder={t("dialogs.rejectReason")} value={reason} onChange={(event) => setReason(event.target.value)} disabled={busy} />
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <Button disabled={busy || !canDecide || reason.trim().length < 5} variant="destructive" onClick={() => void decide("REJECT")}>
              {t("actions.reject")}
            </Button>
          </DialogContent>
        </Dialog>
        <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
          <DialogContent className="sm:max-w-3xl">
            <DialogTitle>{preview ? imageLabels[preview.side] ?? preview.side : t("document.title")}</DialogTitle>
            {preview ? <img src={preview.url} alt={imageLabels[preview.side] ?? preview.side} className="max-h-[75vh] w-full object-contain" /> : null}
          </DialogContent>
        </Dialog>
      </td>
    </>
  );
}

export function EkycReviewList({ initialStatus = "all", reviewId }: { initialStatus?: "all" | "PENDING"; reviewId?: string }) {
  const { accessToken } = useAuth();
  const t = useTranslations("users.ekycList");
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [requestedPage, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | undefined>(reviewId);
  const historyStatus = !reviewId && ["APPROVED", "REJECTED"].includes(statusFilter) ? statusFilter : null;

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      if (reviewId) {
        const review = await apiRequest<Omit<Review, "maskedCitizenId"> & { citizenIdMasked?: string | null }>(
          `/api/v1/admin/ekyc/reviews/${encodeURIComponent(reviewId)}`,
          { accessToken },
        );
        setRows([{ ...review, maskedCitizenId: review.citizenIdMasked ?? null }]);
      } else {
        const suffix = historyStatus ? `?status=${historyStatus}` : "";
        setRows(await apiRequest<Review[]>(`/api/v1/admin/ekyc/reviews${suffix}`, { accessToken }));
      }
    } catch {
      setError(t("page.description"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, historyStatus, reviewId, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const filteredRows = rows.filter((row) => {
    const matchesSearch = !search ||
      (row.fullName?.toLowerCase().includes(search.toLowerCase())) ||
      (row.maskedCitizenId?.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" ||
      (statusFilter === "PENDING" ? claimable(row.status) : row.status === statusFilter);
    return (!reviewId || row.id === reviewId) && matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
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
        {reviewId && (
          <Button asChild size="sm" variant="outline">
            <Link href="/ekyc-reviews">Tất cả hồ sơ eKYC</Link>
          </Button>
        )}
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
                  <th className="px-4 py-3">Ảnh định danh</th>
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
                    <CitizenIdCell id={row.id} maskedCitizenId={row.maskedCitizenId} expanded={expandedId === row.id} />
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
                    <ReviewCells row={row} expanded={expandedId === row.id} onExpand={() => setExpandedId(row.id)} onDecided={load} />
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
                onClick={() => setPage(page - 1)}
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
                onClick={() => setPage(page + 1)}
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
