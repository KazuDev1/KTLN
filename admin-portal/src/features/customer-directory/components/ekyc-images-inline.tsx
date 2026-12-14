"use client";

import { useEffect, useState } from "react";
import { CreditCard, User } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";
import type { EkycDetail } from "../types";

function EkycImagePlaceholder({
  kind,
  message,
}: {
  kind: "front" | "back" | "face";
  message: string;
}) {
  return (
    <div
      role="img"
      aria-label={message}
      className="flex h-36 items-center justify-center overflow-hidden rounded border border-dashed border-border bg-gradient-to-br from-primary/[0.035] via-background to-primary/[0.07]"
    >
      {kind === "face" ? (
        <div className="relative flex h-32 w-28 flex-col items-center justify-center rounded-xl border border-primary/15 bg-background/85 shadow-sm">
          <span className="absolute left-2 top-2 h-3 w-3 rounded-tl border-l-2 border-t-2 border-primary/35" />
          <span className="absolute right-2 top-2 h-3 w-3 rounded-tr border-r-2 border-t-2 border-primary/35" />
          <span className="absolute bottom-2 left-2 h-3 w-3 rounded-bl border-b-2 border-l-2 border-primary/35" />
          <span className="absolute bottom-2 right-2 h-3 w-3 rounded-br border-b-2 border-r-2 border-primary/35" />
          <User className="h-14 w-14 text-primary/45" strokeWidth={1.35} />
          <span className="mt-1 h-1 w-12 rounded-full bg-primary/15" />
        </div>
      ) : (
        <div className="h-28 w-48 rounded-lg border border-primary/15 bg-background/85 p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="h-1.5 w-10 rounded-full bg-primary/20" />
            <CreditCard className="h-4 w-4 text-primary/40" strokeWidth={1.5} />
          </div>
          {kind === "front" ? (
            <div className="mt-2.5 flex gap-2">
              <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded bg-primary/10">
                <User className="h-6 w-6 text-primary/40" strokeWidth={1.5} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
                <span className="h-1 w-14 rounded-full bg-foreground/10" />
                <span className="h-1 w-10 rounded-full bg-foreground/10" />
                <span className="h-1 w-12 rounded-full bg-foreground/10" />
              </div>
            </div>
          ) : (
            <>
              <div className="mt-2.5 flex h-4 items-center justify-center gap-[2px] rounded-sm bg-muted/70 px-1">
                {Array.from({ length: 18 }, (_, index) => (
                  <span
                    className={`h-2 w-[2px] rounded-sm ${index % 4 === 0 ? "bg-primary/40" : "bg-foreground/20"}`}
                    key={index}
                  />
                ))}
              </div>
              <div className="mt-2 flex gap-1">
                <span className="h-1 w-5 rounded-full bg-foreground/10" />
                <span className="h-1 w-8 rounded-full bg-foreground/10" />
                <span className="h-1 w-6 rounded-full bg-foreground/10" />
                <span className="h-1 w-4 rounded-full bg-foreground/10" />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CompactEmpty({ message }: { message: string }) {
  return (
    <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
      {message}
    </p>
  );
}

export function EkycImagesInline({ ekyc }: { ekyc: EkycDetail | null }) {
  const { accessToken, hasPermission } = useAuth();
  const canReveal = hasPermission("USER_READ") && hasPermission("EKYC_CITIZEN_ID_READ");
  const [fetchedImages, setFetchedImages] = useState<Array<{ side: string; url: string }> | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    void Promise.resolve().then(() => {
      if (!isMounted) return;
      setFetchedImages(null);
      setHasError(false);
      setIsLoading(Boolean(ekyc?.id && accessToken));
    });
    if (!ekyc?.id || !accessToken || !canReveal) {
      return () => { isMounted = false; };
    }

    void apiRequest<{ images?: Array<{ side: string; url: string }> }>(
      `/api/v1/admin/ekyc/reviews/${encodeURIComponent(ekyc.id)}`,
      { accessToken },
    )
      .then((response) => {
        if (isMounted) setFetchedImages(response?.images ?? []);
      })
      .catch(() => {
        if (isMounted) setHasError(true);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => { isMounted = false; };
  }, [accessToken, canReveal, ekyc?.id]);

  if (!canReveal) return null;

  const images = [...(ekyc?.images ?? []), ...(fetchedImages ?? [])];
  const getUrl = (sides: string[], directUrl?: string | null) => {
    if (directUrl) return directUrl;
    return images.find((image) => sides.includes(image.side?.toUpperCase() ?? ""))?.url ?? null;
  };
  const slots = [
    { key: "front", label: "Mặt trước", url: getUrl(["FRONT", "FRONT_ID", "IDCARD_FRONT"], ekyc?.frontCardUrl) },
    { key: "back", label: "Mặt sau", url: getUrl(["BACK", "BACK_ID", "IDCARD_BACK"], ekyc?.backCardUrl) },
    { key: "selfie", label: "Khuôn mặt", url: getUrl(["SELFIE", "FACE", "PORTRAIT", "LIVENESS"], ekyc?.selfieUrl) },
  ] as const;

  if (!ekyc) {
    return (
      <section className="space-y-3 border-t border-border pt-4">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">Hình ảnh xác thực (eKYC)</h3>
        </div>
        <CompactEmpty message="Chưa có hồ sơ eKYC để tải ảnh." />
      </section>
    );
  }

  return (
    <section className="space-y-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">Hình ảnh xác thực (eKYC)</h3>
        </div>
        {isLoading ? <span className="text-xs text-muted-foreground">Đang tải ảnh…</span> : null}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        {slots.map((slot) => (
          <div className="min-w-0 rounded-md border border-border bg-muted/10 p-3" key={slot.key}>
            <p className="mb-2 text-sm font-medium text-muted-foreground">{slot.label}</p>
            {slot.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={slot.url} alt={slot.label} className="h-36 w-full rounded border border-border bg-background object-contain" />
            ) : (
              <EkycImagePlaceholder
                kind={slot.key === "selfie" ? "face" : slot.key}
                message={isLoading ? `Đang tải ảnh ${slot.label}.` : hasError ? `Không tải được ảnh ${slot.label}.` : `Chưa có ảnh eKYC cho mục ${slot.label}.`}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
