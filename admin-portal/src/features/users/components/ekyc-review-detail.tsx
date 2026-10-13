"use client";

/* eslint-disable @next/next/no-img-element -- eKYC previews use short-lived, authorized storage URLs. */
import { displayError } from "@/lib/display-error";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/feedback/error-state";
import { DetailCardsSkeleton } from "@/components/feedback/skeleton-presets";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";

type Detail = {
  id: string;
  fullName: string | null;
  citizenId: string | null;
  status: string;
  version: number;
  images: { side: string; url: string }[];
  rejectionReason: string | null;
  updateRequestReason: string | null;
};

function statusLabel(status: string, t: ReturnType<typeof useTranslations>) {
  const key = status === "APPROVED" ? "approved" : status === "REJECTED" ? "rejected" : status === "UNDER_REVIEW" ? "manualReview" : "pending";
  return t(`status.${key}`);
}

function documentSideLabel(side: string | null | undefined) {
  if (!side) return "—";
  const normalized = side.toUpperCase().trim();
  if (normalized === "FRONT" || normalized === "FRONT_ID" || normalized === "IDCARD_FRONT") {
    return "Mặt trước";
  }
  if (normalized === "BACK" || normalized === "BACK_ID" || normalized === "IDCARD_BACK") {
    return "Mặt sau";
  }
  if (normalized === "SELFIE" || normalized === "FACE" || normalized === "PORTRAIT" || normalized === "LIVENESS") {
    return "Khuôn mặt";
  }
  return side;
}

export function EkycReviewDetail() {
  const { accessToken } = useAuth();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const t = useTranslations("users.ekyc");
  const mutationLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [item, setItem] = useState<Detail | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      setError(null);
      setItem(await apiRequest<Detail>(`/api/v1/admin/ekyc/reviews/${params.id}`, { accessToken }));
    } catch {
      setError(t("page.description"));
    }
  }, [accessToken, params.id, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const claim = async () => {
    if (!accessToken || mutationLock.current || item?.id !== params.id) return;
    mutationLock.current = true; setBusy(true); setError(null);
    try {
      await apiRequest(`/api/v1/admin/ekyc/reviews/${encodeURIComponent(params.id)}/claim`, { accessToken, method: "POST" });
      await load();
    } catch (caught) { setError(caught instanceof Error ? displayError(caught.message) : "Không thể nhận hồ sơ."); }
    finally { mutationLock.current = false; setBusy(false); }
  };

  const decide = async (action: "APPROVE" | "REJECT" | "REQUEST_UPDATE") => {
    if (!accessToken || !item || item.id !== params.id || mutationLock.current || (action !== "APPROVE" && reason.trim().length < 5)) return;
    mutationLock.current = true; setBusy(true); setError(null);
    try {
      await apiRequest(`/api/v1/admin/ekyc/reviews/${params.id}/decision`, {
        accessToken,
        body: JSON.stringify({
          action,
          expectedVersion: item.version,
          reason: action === "APPROVE" ? t("dialogs.approveComment") : reason,
        }),
        method: "POST",
      });
      router.push("/ekyc-reviews");
    } catch (caught) {
      setError(caught instanceof Error ? displayError(caught.message) : "Không thể xử lý hồ sơ.");
    } finally { mutationLock.current = false; setBusy(false); }
  };

  return (
    <PageContainer>
      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      {!item ? (
        <DetailCardsSkeleton />
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>{t("sidebar.userSummary")}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">{t("ocr.fullName")}</p><p className="mt-1 font-medium">{item.fullName ?? "—"}</p></div>
              <div><p className="text-xs text-muted-foreground">{t("ocr.citizenId")}</p><p className="mt-1 font-medium">{item.citizenId ?? "—"}</p></div>
              <div><p className="text-xs text-muted-foreground">{t("sidebar.verificationStatus")}</p><Badge className="mt-1 border-warning/30 bg-warning/10 text-warning" variant="outline">{statusLabel(item.status, t)}</Badge></div>
              <div><p className="text-xs text-muted-foreground">{t("dialogs.rejectReason")}</p><p className="mt-1 text-sm">{item.rejectionReason ?? item.updateRequestReason ?? "—"}</p></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{t("document.title")}</CardTitle></CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              {item.images.map((image) => (
                <figure className="rounded-[var(--radius-md)] border border-border bg-muted/20 p-3" key={image.side}>
                  <figcaption className="mb-2 text-sm font-semibold">{documentSideLabel(image.side)}</figcaption>
                  <img alt={`${t("document.title")} ${documentSideLabel(image.side)}`} className="max-h-80 w-full rounded-[var(--radius-sm)] object-contain" src={image.url} />
                </figure>
              ))}
            </CardContent>
          </Card>

          {item.status === "SUBMITTED" ? <Button disabled={busy} onClick={() => void claim()}>{t("actions.claim")}</Button> : null}
          {item.status === "UNDER_REVIEW" ? (
            <Card>
              <CardHeader><CardTitle>{t("notes.title")}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Textarea onChange={(event) => setReason(event.target.value)} placeholder={t("notes.placeholder")} value={reason} />
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => void decide("APPROVE")}>{t("actions.approve")}</Button>
                  <Button disabled={busy} onClick={() => void decide("REQUEST_UPDATE")} variant="outline">{t("actions.requestReupload")}</Button>
                  <Button disabled={busy} onClick={() => void decide("REJECT")} variant="destructive">{t("actions.reject")}</Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
