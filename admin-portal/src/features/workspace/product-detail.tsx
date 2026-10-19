"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createLatestRequest } from "@/lib/latest-request";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { Button } from "@/components/ui/button";
import { displayCell, fieldLabel } from "@/lib/display-labels";
import { useAuth } from "@/features/auth/auth-context";
import { workspaceRequest, type Row } from "./workspace-api";

export function ProductDetail({
  kind,
}: {
  kind: "loan-products" | "savings-products";
}) {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations("workspace");
  const { hasPermission } = useAuth();
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const latest = useRef(createLatestRequest());
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const isCurrent = latest.current.begin(`${kind}/${id}`);
      setLoading(true);
      setError(false);
      try {
        const result = await workspaceRequest<Row>(
          `products/${kind}/${encodeURIComponent(id)}`,
        );
        if (!signal?.aborted && isCurrent()) setData(result);
      } catch {
        if (!signal?.aborted && isCurrent()) setError(true);
      } finally {
        if (!signal?.aborted && isCurrent()) setLoading(false);
      }
    },
    [id, kind],
  );
  useEffect(() => {
    if (!hasPermission("FINANCIAL_DATA_READ")) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, hasPermission]);
  if (!hasPermission("FINANCIAL_DATA_READ"))
    return (
      <PageContainer>
        <p>{t("forbidden")}</p>
      </PageContainer>
    );
  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">{t("productReadOnly")}</h1>
      <Button variant="outline" onClick={() => void load()}>
        {t("refresh")}
      </Button>
      {loading ? (
        <TableSkeleton rows={6} />
      ) : error || !data ? (
        <ErrorState message={t("unavailable")} onAction={() => void load()} />
      ) : (
        <dl className="grid gap-4 rounded border bg-card p-5 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(data).map(([key, value]) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">
                {t.has(`fields.${key}`) ? t(`fields.${key}`) : fieldLabel(key)}
              </dt>
              <dd className="break-words font-medium">{displayCell(key, value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </PageContainer>
  );
}
