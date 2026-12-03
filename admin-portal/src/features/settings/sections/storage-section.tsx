"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Files,
  FolderArchive,
  HardDrive,
  RefreshCw,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-context";
import { getMinioBuckets } from "@/features/storage/services/storage-api";
import type { MinioStorageBucket } from "@/features/storage/types";
import { displayError } from "@/lib/display-error";
import { semanticBadgeClass } from "@/lib/status-badge";
import {
  PolicyNotice,
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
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

export function StorageSection() {
  const { accessToken } = useAuth();
  const [buckets, setBuckets] = useState<MinioStorageBucket[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const checkConnection = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getMinioBuckets(accessToken);
      setBuckets(data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? displayError(caught.message)
          : "Không thể kết nối tới dịch vụ lưu trữ MinIO.",
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void checkConnection();
  }, [checkConnection]);

  const summary = useMemo(() => {
    if (!buckets) return { bucketCount: 0, objectCount: 0, totalBytes: 0 };
    let objectCount = 0;
    let totalBytes = 0;
    for (const bucket of buckets) {
      objectCount += bucket.objectCount ?? bucket.objects.length;
      totalBytes +=
        bucket.totalSizeBytes ??
        bucket.objects.reduce((sum, item) => sum + (item.sizeBytes ?? 0), 0);
    }
    return {
      bucketCount: buckets.length,
      objectCount,
      totalBytes,
    };
  }, [buckets]);

  if (loading && !buckets) {
    return (
      <div className="max-w-4xl">
        <SettingsLoadingSkeleton rows={3} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Kiểm tra kết nối lưu trữ thất bại</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title="Lưu trữ & Kho tệp MinIO"
        description="Giám sát trạng thái kết nối dịch vụ lưu trữ tệp định danh, hợp đồng PDF và tài liệu nghiệp vụ."
        badge={
          <Badge
            variant="outline"
            className={semanticBadgeClass(error ? "FAILED" : "ACTIVE")}
          >
            {error ? (
              "Mất kết nối"
            ) : (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" />
                Đã kết nối
              </span>
            )}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void checkConnection()}
            >
              <RefreshCw
                className={
                  loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"
                }
              />
              Kiểm tra kết nối
            </Button>
            <Button asChild size="sm">
              <Link href="/storage">
                Mở kho lưu trữ MinIO
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <HardDrive className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Tổng Bucket
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {buckets ? summary.bucketCount : "—"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Files className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Tổng tệp lưu trữ
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {buckets ? summary.objectCount : "—"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <FolderArchive className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Dung lượng sử dụng
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {buckets ? formatBytes(summary.totalBytes) : "—"}
                </p>
              </div>
            </div>
          </div>

          {buckets && buckets.length > 0 ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead>Bucket</TableHead>
                    <TableHead className="text-right">Số tệp</TableHead>
                    <TableHead className="text-right">Dung lượng</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {buckets.map((bucket) => {
                    const count = bucket.objectCount ?? bucket.objects.length;
                    const size =
                      bucket.totalSizeBytes ??
                      bucket.objects.reduce(
                        (sum, item) => sum + (item.sizeBytes ?? 0),
                        0,
                      );
                    return (
                      <TableRow key={bucket.name}>
                        <TableCell className="font-mono text-xs font-medium text-foreground">
                          {bucket.name}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {count}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {formatBytes(size)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : null}

          <PolicyNotice variant="default" title="Bảo mật thông tin kết nối">
            Thông tin Access Key, Secret Key và endpoint nội bộ của MinIO được
            quản lý tại biến môi trường máy chủ và không hiển thị trên giao diện
            quản trị.
          </PolicyNotice>
        </div>
      </SettingsSection>
    </div>
  );
}
