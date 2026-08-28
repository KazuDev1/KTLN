"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/features/auth/auth-context";
import { getMinioBuckets } from "../services/storage-api";
import type { MinioStorageBucket, MinioStorageObject } from "../types";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

function formatDateTime(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

function fileName(key: string) {
  const parts = key.split("/");
  return parts[parts.length - 1] || key;
}

function ObjectTile({ object }: { object: MinioStorageObject }) {
  return (
    <a
      className="group overflow-hidden rounded-lg border border-border-subtle bg-card transition hover:border-primary"
      href={object.viewUrl ?? "#"}
      rel="noreferrer"
      target="_blank"
    >
      {object.isImage && object.viewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={fileName(object.key)}
          className="h-36 w-full object-cover"
          loading="lazy"
          src={object.viewUrl}
        />
      ) : (
        <div className="flex h-36 w-full items-center justify-center bg-muted/40 text-muted-foreground">
          <FolderOpen className="h-8 w-8" />
        </div>
      )}
      <div className="space-y-1 p-2">
        <p className="truncate text-xs font-medium" title={object.key}>
          {fileName(object.key)}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {formatBytes(object.sizeBytes)} · {formatDateTime(object.lastModified)}
        </p>
      </div>
    </a>
  );
}

function BucketSection({ bucket, t }: { bucket: MinioStorageBucket; t: ReturnType<typeof useTranslations> }) {
  const images = bucket.objects.filter((object) => object.isImage);
  const others = bucket.objects.filter((object) => !object.isImage);

  return (
    <Card>
      <CardContent className="pt-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{bucket.name}</h2>
          <Badge variant="outline">{t("objectCount", { count: bucket.objectCount })}</Badge>
          <Badge variant="outline">
            {t("totalSize")}: {formatBytes(bucket.totalSizeBytes)}
          </Badge>
          <span className="ml-auto text-xs text-muted-foreground">
            {formatDateTime(bucket.creationDate)}
          </span>
        </div>

        {bucket.objects.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="space-y-4">
            {images.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("images")}
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                  {images.map((object) => (
                    <ObjectTile key={object.key} object={object} />
                  ))}
                </div>
              </section>
            ) : null}
            {others.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("otherFiles")}
                </h3>
                <ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
                  {others.map((object) => (
                    <li className="flex items-center gap-3 px-3 py-2 text-sm" key={object.key}>
                      <span className="min-w-0 flex-1 truncate" title={object.key}>
                        {object.key}
                      </span>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatBytes(object.sizeBytes)}
                      </span>
                      {object.viewUrl ? (
                        <a
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          href={object.viewUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {t("openFile")}
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MinioStoragePage() {
  const t = useTranslations("storage");
  const { accessToken } = useAuth();
  const [buckets, setBuckets] = useState<MinioStorageBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setBuckets(await getMinioBuckets(accessToken));
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : typeof caught === "object" && caught !== null && "message" in caught && typeof caught.message === "string"
            ? caught.message
            : t("loadError");
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <PageContainer>
      <PageHeader
        actions={
          <Button className="h-10 rounded-[12px] px-4" disabled={loading} onClick={() => void load()} size="sm" variant="outline">
            <RefreshCw className={`h-[22px] w-[22px] ${loading ? "animate-spin" : ""}`} />
            {t("refresh")}
          </Button>
        }
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />

      {loading ? (
        <Card><CardContent className="space-y-3 pt-4"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></CardContent></Card>
      ) : error ? (
        <ErrorState message={error} onAction={() => void load()} />
      ) : buckets.length === 0 ? (
        <EmptyState message={t("empty")} title={t("title")} />
      ) : (
        <div className="space-y-4">
          {buckets.map((bucket) => (
            <BucketSection bucket={bucket} key={bucket.name} t={t} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
