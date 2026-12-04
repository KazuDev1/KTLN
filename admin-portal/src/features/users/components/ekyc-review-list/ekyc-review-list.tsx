"use client";
/* eslint-disable @next/next/no-img-element -- Images use authorized, short-lived URLs. */
import { formatDate } from "@/lib/business-format";
import { displayError } from "@/lib/display-error";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, ZoomIn } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { semanticBadgeClass } from "@/lib/status-badge";

type Review = {
  id: string;
  fullName: string | null;
  maskedCitizenId: string | null;
  status: string;
  submittedAt: string | null;
  reviewerId: string | null;
  version: number;
};

function statusLabel(status: string) {
  if (status === "APPROVED") return "Đã xác thực";
  if (status === "REJECTED") return "Từ chối";
  if (status === "SUBMITTED") return "Đã gửi";
  return "Chưa xác thực";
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
    <TableCell>
      <span className="font-mono text-xs tabular-nums">{(expanded ? result?.citizenId : undefined) ?? maskedCitizenId ?? "—"}</span>
      {expanded && result?.error ? <p className="mt-0.5 text-xs text-destructive">{result.error}</p> : null}
    </TableCell>
  );
}

type ReviewDetail = Pick<Review, "status" | "reviewerId"> & {
  version: number;
  images: { side: string; url: string }[];
  rejectionReason: string | null;
  updateRequestReason: string | null;
};

const imageLabels: Record<string, string> = { FRONT: "Mặt trước", BACK: "Mặt sau", SELFIE: "Khuôn mặt" };
const claimable = (status: string) => status === "SUBMITTED";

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
    ? { version: claimedVersion, status: "SUBMITTED", reviewerId: user?.id }
    : latest;
  const canDecide = Boolean(user && (
    claimable(current.status) && (!current.reviewerId || current.reviewerId === user.id)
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
      <TableCell>
        {!expanded ? (
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={onExpand}>
            <Eye className="size-3.5" />
            Xem ảnh
          </Button>
        ) : detail ? (
          <div className="flex flex-wrap gap-2">
            {detail.images.length === 0 ? "—" : detail.images.map((image) => (
              <button
                type="button"
                key={image.side}
                onClick={() => setPreview(image)}
                className="group relative flex flex-col items-center gap-1 rounded-lg border border-border bg-muted/20 p-1.5 text-center text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent/50 hover:text-foreground"
              >
                <div className="relative overflow-hidden rounded bg-background">
                  <img src={image.url} alt={imageLabels[image.side] ?? image.side} className="h-14 w-20 object-contain" />
                  <span className="pointer-events-none absolute right-1 top-1 flex size-4 items-center justify-center rounded bg-background/80 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                    <ZoomIn className="size-2.5" />
                  </span>
                </div>
                <span>{imageLabels[image.side] ?? image.side}</span>
              </button>
            ))}
          </div>
        ) : error ? (
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Tải lại ảnh</Button>
        ) : <span className="text-xs text-muted-foreground">Đang tải ảnh…</span>}
      </TableCell>
      <TableCell className="text-right">
        {canDecide ? (
          <div className="flex justify-end gap-2">
            <Button size="sm" className="h-8 bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500" disabled={busy} onClick={() => void decide("APPROVE")}>{t("actions.approve")}</Button>
            <Button size="sm" className="h-8" variant="destructive" disabled={busy} onClick={() => { setReason(""); setError(""); setRejectOpen(true); }}>{t("actions.reject")}</Button>
          </div>
        ) : <span className="text-xs text-muted-foreground">{detail?.rejectionReason ?? detail?.updateRequestReason ?? "—"}</span>}
        {error && !rejectOpen ? <p role="alert" className="mt-2 text-xs text-destructive">{error}</p> : null}
        <Dialog open={rejectOpen} onOpenChange={(open) => { if (!open && !busy) setRejectOpen(false); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t("actions.reject")}</DialogTitle>
              <DialogDescription>
                Nhập lý do từ chối hồ sơ eKYC (tối thiểu 5 ký tự) để người dùng có thể cập nhật lại.
              </DialogDescription>
            </DialogHeader>
            <Textarea
              aria-label={t("dialogs.rejectReason")}
              placeholder={t("dialogs.rejectReason")}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              disabled={busy}
            />
            {error ? <p role="alert" className="text-xs font-medium text-destructive">{error}</p> : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline" disabled={busy}>Hủy</Button>
              </DialogClose>
              <Button disabled={busy || !canDecide || reason.trim().length < 5} variant="destructive" onClick={() => void decide("REJECT")}>
                {t("actions.reject")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eye className="size-4 text-primary" />
                {preview ? imageLabels[preview.side] ?? preview.side : t("document.title")}
              </DialogTitle>
              <DialogDescription>Ảnh định danh do khách hàng tải lên.</DialogDescription>
            </DialogHeader>
            {preview ? (
              <div className="flex max-h-[75vh] min-h-[280px] items-center justify-center overflow-hidden rounded-xl bg-slate-950/90 p-4">
                <img src={preview.url} alt={imageLabels[preview.side] ?? preview.side} className="max-h-[70vh] w-auto max-w-full rounded-md object-contain shadow-2xl" />
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      </TableCell>
    </>
  );
}

export function EkycReviewList({ initialStatus = "all", reviewId }: { initialStatus?: "all" | "SUBMITTED"; reviewId?: string }) {
  const { accessToken } = useAuth();
  const t = useTranslations("users.ekycList");
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [requestedPage, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | undefined>(reviewId);
  const queryStatus =
    !reviewId && statusFilter !== "all" ? statusFilter : null;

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
        const suffix = queryStatus ? `?status=${encodeURIComponent(queryStatus)}` : "";
        setRows(await apiRequest<Review[]>(`/api/v1/admin/ekyc/reviews${suffix}`, { accessToken }));
      }
    } catch {
      setError(t("page.description"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, queryStatus, reviewId, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const filteredRows = rows.filter((row) => {
    const matchesSearch = !search ||
      (row.fullName?.toLowerCase().includes(search.toLowerCase())) ||
      (row.maskedCitizenId?.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === "all" ||
      (statusFilter === "SUBMITTED" ? claimable(row.status) : row.status === statusFilter);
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
        statusLabel(row.status),
        row.submittedAt ?? "",
      ]),
    );

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader
        title={t("table.title")}
        description={t("table.description")}
      />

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
              <SelectItem value="all">Tất cả trạng thái</SelectItem>
              <SelectItem value="SUBMITTED">Chưa duyệt (Đã gửi)</SelectItem>
              <SelectItem value="APPROVED">Đã xác thực</SelectItem>
              <SelectItem value="REJECTED">Từ chối</SelectItem>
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
        <EmptyState message={t("table.description")} title={t("table.title")} />
      ) : (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <Table className="min-w-[760px]">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-12 text-center">STT</TableHead>
                  <TableHead>{t("columns.applicantName")}</TableHead>
                  <TableHead>{t("columns.citizenId")}</TableHead>
                  <TableHead>{t("columns.verificationStatus")}</TableHead>
                  <TableHead>{t("columns.submittedAt")}</TableHead>
                  <TableHead>Ảnh định danh</TableHead>
                  <TableHead className="text-right">{t("columns.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedRows.map((row, index) => (
                  <TableRow key={row.id}>
                    <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </TableCell>
                    <TableCell className="font-medium">{row.fullName ?? t("columns.applicantName")}</TableCell>
                    <CitizenIdCell id={row.id} maskedCitizenId={row.maskedCitizenId} expanded={expandedId === row.id} />
                    <TableCell>
                      <Badge
                        className={semanticBadgeClass(
                          row.status,
                          row.status === "APPROVED"
                            ? "success"
                            : row.status === "REJECTED"
                              ? "danger"
                              : "warning",
                        )}
                        variant="outline"
                      >
                        {statusLabel(row.status)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {row.submittedAt ? formatDate(row.submittedAt) : "—"}
                    </TableCell>
                    <ReviewCells row={row} expanded={expandedId === row.id} onExpand={() => setExpandedId(row.id)} onDecided={load} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-card px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>
              Trang {page}/{totalPages} · {filteredRows.length} hồ sơ eKYC
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="h-8 gap-1 px-2.5 text-xs font-medium"
              >
                <ChevronLeft className="size-3.5" />
                Trước
              </Button>
              <PaginationPageButtons
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                className="h-8 gap-1 px-2.5 text-xs font-medium"
              >
                Tiếp
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
