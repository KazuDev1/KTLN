"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  Files,
  Folder,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PaginationPageButtons } from "@/components/ui/pagination-page-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyableId } from "@/components/ui/copyable-id";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate } from "@/lib/business-format";
import { displayError } from "@/lib/display-error";
import { cn } from "@/lib/utils";
import { getMinioBuckets } from "../services/storage-api";
import type { MinioStorageBucket, MinioStorageObject } from "../types";

type FileTypeCategory = "all" | "image" | "pdf" | "other";

const PAGE_SIZE = 24;

function formatBytes(bytes: number) {
  if (bytes == null || isNaN(bytes)) return "—";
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

function fileName(key: string) {
  const parts = key.split("/");
  return parts[parts.length - 1] || key;
}

function fileParentPath(key: string) {
  const parts = key.split("/");
  if (parts.length <= 1) return "";
  return parts.slice(0, -1).join("/") + "/";
}

function getFileType(object: MinioStorageObject): "image" | "pdf" | "other" {
  if (object.isImage || /\.(jpe?g|png|webp|gif|svg|avif)$/i.test(object.key)) {
    return "image";
  }
  if (/\.pdf$/i.test(object.key)) {
    return "pdf";
  }
  return "other";
}

function getFileExtensionLabel(key: string): string {
  const ext = key.split(".").pop()?.toUpperCase();
  if (!ext || ext === key.toUpperCase()) return "TỆP";
  return ext;
}

function toTimestamp(value: string | null): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function compareByLastModifiedDesc(
  a: MinioStorageObject,
  b: MinioStorageObject,
): number {
  const timeA = toTimestamp(a.lastModified);
  const timeB = toTimestamp(b.lastModified);
  if (timeA !== timeB) return timeB > timeA ? 1 : -1;
  return a.key.localeCompare(b.key);
}

interface StorageDisplayInfo {
  title: string;
  badgeText?: string;
  shortId: string;
  fullFileName: string;
  parentPath: string;
  shortPath: string;
}

function getStorageDisplayInfo(key: string): StorageDisplayInfo {
  const parts = key.split("/");
  const fullFileName = parts[parts.length - 1] || key;
  const parentParts = parts.slice(0, -1);
  const parentPath = parentParts.length > 0 ? parentParts.join("/") + "/" : "";

  const dotIdx = fullFileName.lastIndexOf(".");
  const baseName = dotIdx > 0 ? fullFileName.slice(0, dotIdx) : fullFileName;
  const ext = dotIdx > 0 ? fullFileName.slice(dotIdx).toLowerCase() : "";

  // UUID pattern (with hyphens) or pure hex hash (MD5, SHA1, SHA256 >= 12 hex chars)
  const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const hexHashRegex = /^[0-9a-f]{12,64}$/i;
  const uuidMatch = baseName.match(uuidRegex);
  const isHexHash = hexHashRegex.test(baseName);

  const lowerKey = key.toLowerCase();

  let title = "";
  let badgeText: string | undefined;
  let prefixTag = "";

  // Detect contract version if present, e.g. /v1/, /v2/
  const versionMatch = key.match(/\/v(\d+)(\/|$)/i);
  const versionNum = versionMatch ? versionMatch[1] : "";
  const versionLabel = versionNum ? ` (v${versionNum})` : "";
  const versionBadge = versionNum ? ` v${versionNum}` : "";

  // 1. Signature
  if (
    lowerKey.includes("/signatures/") ||
    lowerKey.includes("signature") ||
    lowerKey.includes("chu-ky")
  ) {
    title = `Chữ ký điện tử${versionLabel}`;
    badgeText = "Chữ ký";
    prefixTag = "sign";
  }
  // 2. Contract (PDF or in contracts path)
  else if (
    lowerKey.includes("/contracts/") ||
    lowerKey.includes("contract") ||
    lowerKey.includes("hop-dong") ||
    lowerKey.includes("/application/") ||
    lowerKey.includes("/disbursement/") ||
    (ext === ".pdf" && (lowerKey.includes("/loans/") || lowerKey.includes("loan")))
  ) {
    if (lowerKey.includes("disbursement") || lowerKey.includes("giai-ngan")) {
      title = `HĐ giải ngân${versionLabel}`;
      badgeText = `HĐGN${versionBadge}`;
    } else {
      title = `Hợp đồng vay vốn${versionLabel}`;
      badgeText = `Hợp đồng${versionBadge}`;
    }
    prefixTag = "contract";
  }
  // 3. eKYC documents
  else if (lowerKey.includes("front") || lowerKey.includes("mat-truoc")) {
    title = "Mặt trước CCCD";
    badgeText = "Mặt trước";
    prefixTag = "front";
  } else if (lowerKey.includes("back") || lowerKey.includes("mat-sau")) {
    title = "Mặt sau CCCD";
    badgeText = "Mặt sau";
    prefixTag = "back";
  } else if (lowerKey.includes("selfie") || lowerKey.includes("chan-dung")) {
    title = "Ảnh chân dung (Selfie)";
    badgeText = "Selfie";
    prefixTag = "selfie";
  }
  // 4. Supporting documents / attachments
  else if (
    lowerKey.includes("supporting") ||
    lowerKey.includes("tai-lieu") ||
    lowerKey.includes("/documents/")
  ) {
    title = "Tài liệu bổ sung";
    badgeText = "Tài liệu";
    prefixTag = "doc";
  }
  // 5. Avatars
  else if (lowerKey.includes("avatar")) {
    title = "Ảnh đại diện";
    badgeText = "Avatar";
    prefixTag = "avatar";
  }

  // 6. Generate a short, clean ID
  let shortId = "";
  if (uuidMatch) {
    const shortUuid = uuidMatch[0].slice(-6);
    shortId = prefixTag ? `${prefixTag}-…${shortUuid}${ext}` : `…${shortUuid}${ext}`;
  } else if (isHexHash) {
    const shortHex = baseName.slice(-6);
    shortId = prefixTag ? `${prefixTag}-…${shortHex}${ext}` : `…${shortHex}${ext}`;
  } else if (baseName.length > 18) {
    shortId = `${baseName.slice(0, 8)}…${baseName.slice(-4)}${ext}`;
  } else {
    shortId = fullFileName;
  }

  // 7. Fallback title for any unclassified file
  if (!title) {
    if (ext === ".pdf") {
      title = "Tài liệu hợp đồng PDF";
      badgeText = "PDF";
    } else if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") {
      title = "Hình ảnh đính kèm";
      badgeText = ext.replace(".", "").toUpperCase();
    } else if (isHexHash || uuidMatch) {
      title = `Tệp ${ext.replace(".", "").toUpperCase() || "dữ liệu"}`;
    } else {
      title = baseName.charAt(0).toUpperCase() + baseName.slice(1);
    }
  }

  // 8. Short path for table and copy
  let shortPath = key;
  if (parentParts.length > 0) {
    const folderName = parentParts[0];
    const lastFolder = parentParts[parentParts.length - 1];
    const lastFolderShort = lastFolder.length > 10 ? `…${lastFolder.slice(-6)}` : lastFolder;
    if (parentParts.length === 1) {
      shortPath = `${folderName}/${shortId}`;
    } else {
      shortPath = `${folderName}/…/${lastFolderShort}/${shortId}`;
    }
  }

  return {
    title,
    badgeText,
    shortId,
    fullFileName,
    parentPath,
    shortPath,
  };
}

function StorageLoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Skeleton className="h-18 w-full rounded-lg" />
        <Skeleton className="h-18 w-full rounded-lg" />
        <Skeleton className="h-18 w-full rounded-lg" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-9 w-36 rounded-lg" />
        <Skeleton className="h-9 w-44 rounded-lg" />
        <Skeleton className="h-9 w-40 rounded-lg" />
      </div>
      <Card className="border shadow-2xs">
        <CardContent className="space-y-4 p-4">
          <Skeleton className="h-9 w-full max-w-sm rounded-lg" />
          <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton className="h-44 w-full rounded-lg" key={i} />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ObjectGridTile({
  object,
  onPreview,
  hideLongIds = true,
  eager = false,
}: {
  object: MinioStorageObject;
  onPreview: () => void;
  hideLongIds?: boolean;
  eager?: boolean;
}) {
  const isImage = getFileType(object) === "image";
  const isPdf = getFileType(object) === "pdf";
  const name = fileName(object.key);
  const parent = fileParentPath(object.key);
  const displayInfo = getStorageDisplayInfo(object.key);
  const [imgError, setImgError] = useState(false);

  const handleClick = (e: React.MouseEvent) => {
    if (isImage && object.viewUrl && !imgError) {
      e.preventDefault();
      onPreview();
    } else if (object.viewUrl) {
      window.open(object.viewUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div
      className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xs transition-all duration-150 hover:border-primary/50 hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
      onClick={handleClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick(e as unknown as React.MouseEvent);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="relative flex h-32 w-full items-center justify-center overflow-hidden border-b border-border/50 bg-muted/20 p-2 sm:h-36">
        {isImage && object.viewUrl && !imgError ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={displayInfo.title}
              className="max-h-full max-w-full rounded object-contain transition-transform duration-200 group-hover:scale-105"
              decoding="async"
              loading={eager ? "eager" : "lazy"}
              onError={() => setImgError(true)}
              src={object.viewUrl}
            />
            <div className="absolute inset-0 flex items-center justify-center bg-background/50 opacity-0 transition-opacity group-hover:opacity-100">
              <div className="rounded-full bg-background/90 p-2 shadow-xs">
                <Eye className="h-4 w-4 text-primary" />
              </div>
            </div>
          </>
        ) : isPdf ? (
          <div className="flex flex-col items-center justify-center gap-1 text-muted-foreground transition-colors group-hover:text-rose-500">
            <FileText className="h-10 w-10 text-rose-500/80 transition-transform group-hover:scale-110" />
            <Badge className="border-rose-500/30 bg-rose-500/10 text-[10px] font-semibold text-rose-500" variant="outline">
              PDF
            </Badge>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 text-muted-foreground transition-colors group-hover:text-primary">
            <File className="h-10 w-10 text-muted-foreground/70 transition-transform group-hover:scale-110" />
            <Badge className="text-[10px] font-semibold" variant="outline">
              {getFileExtensionLabel(object.key)}
            </Badge>
          </div>
        )}

        <div className="absolute top-1.5 right-1.5">
          <Badge
            className="border-border bg-background/90 px-1.5 py-0 font-mono text-[9px] font-normal"
            variant="outline"
          >
            {formatBytes(object.sizeBytes)}
          </Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between space-y-1.5 p-2.5">
        <div className="space-y-0.5">
          {hideLongIds ? (
            <>
              <div className="flex items-center justify-between gap-1">
                <p
                  className="truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary"
                  title={object.key}
                >
                  {displayInfo.title}
                </p>
                {displayInfo.badgeText ? (
                  <Badge className="shrink-0 px-1 py-0 text-[9px] font-normal text-muted-foreground" variant="outline">
                    {displayInfo.badgeText}
                  </Badge>
                ) : null}
              </div>
              <p
                className="truncate font-mono text-[10px] text-muted-foreground/75"
                title={displayInfo.fullFileName}
              >
                {displayInfo.shortId}
              </p>
            </>
          ) : (
            <>
              <p
                className="truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary"
                title={object.key}
              >
                {name}
              </p>
              {parent ? (
                <p className="truncate font-mono text-[10px] text-muted-foreground/70" title={parent}>
                  {parent}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border/40 pt-1.5 text-[10px] text-muted-foreground">
          <span>{formatDate(object.lastModified)}</span>
          <span className="flex items-center gap-0.5 font-medium text-primary group-hover:underline">
            {isImage ? "Xem" : "Mở"}
            <ExternalLink className="h-2.5 w-2.5" />
          </span>
        </div>
      </div>
    </div>
  );
}

function ObjectTableList({
  objects,
  onPreview,
  hideLongIds = true,
  startIndex = 0,
}: {
  objects: MinioStorageObject[];
  onPreview: (obj: MinioStorageObject) => void;
  hideLongIds?: boolean;
  startIndex?: number;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <Table className="min-w-[760px]">
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-12 text-center">STT</TableHead>
            <TableHead>Tên tệp & Đường dẫn</TableHead>
            <TableHead>Loại</TableHead>
            <TableHead>Dung lượng</TableHead>
            <TableHead>Ngày lưu</TableHead>
            <TableHead className="min-w-[120px] text-right">Thao tác</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {objects.map((obj, index) => {
            const isImage = getFileType(obj) === "image";
            const isPdf = getFileType(obj) === "pdf";
            const name = fileName(obj.key);
            const displayInfo = getStorageDisplayInfo(obj.key);

            return (
              <TableRow key={obj.key}>
                <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                  {startIndex + index + 1}
                </TableCell>
                <TableCell className="max-w-[340px]">
                  <div className="flex items-center gap-2">
                    {isImage ? (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                        <ImageIcon className="h-3.5 w-3.5" />
                      </div>
                    ) : isPdf ? (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-rose-500/10 text-rose-500">
                        <FileText className="h-3.5 w-3.5" />
                      </div>
                    ) : (
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                        <File className="h-3.5 w-3.5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      {hideLongIds ? (
                        <>
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-foreground" title={obj.key}>
                              {displayInfo.title}
                            </p>
                            {displayInfo.badgeText ? (
                              <Badge className="px-1.5 py-0 text-[10px] font-normal" variant="outline">
                                {displayInfo.badgeText}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="mt-0.5">
                            <CopyableId
                              copyText={obj.key}
                              id={displayInfo.shortId}
                              label="đường dẫn tệp"
                              maxLength={24}
                              prefixLength={12}
                              suffixLength={8}
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="truncate text-xs font-semibold text-foreground" title={obj.key}>
                            {name}
                          </p>
                          <div className="mt-0.5">
                            <CopyableId
                              id={obj.key}
                              label="đường dẫn tệp"
                              maxLength={32}
                              prefixLength={14}
                              suffixLength={12}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {isImage ? (
                    <Badge className="border-primary/30 bg-primary/10 text-[11px] text-primary" variant="outline">
                      Ảnh ({getFileExtensionLabel(obj.key)})
                    </Badge>
                  ) : isPdf ? (
                    <Badge className="border-rose-500/30 bg-rose-500/10 text-[11px] text-rose-500" variant="outline">
                      PDF
                    </Badge>
                  ) : (
                    <Badge className="text-[11px]" variant="outline">
                      {getFileExtensionLabel(obj.key)}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs font-medium tabular-nums text-foreground">
                  {formatBytes(obj.sizeBytes)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                  {formatDate(obj.lastModified)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    {isImage && obj.viewUrl ? (
                      <Button
                        className="h-8 gap-1 px-2.5 text-xs font-medium"
                        onClick={() => onPreview(obj)}
                        size="sm"
                        variant="outline"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Xem trước
                      </Button>
                    ) : null}
                    {obj.viewUrl ? (
                      <Button
                        asChild
                        className="group/btn h-8 gap-1 px-2.5 text-xs font-medium"
                        size="sm"
                        variant="outline"
                      >
                        <a
                          className="inline-flex items-center gap-1"
                          href={obj.viewUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <span>Mở</span>
                          <ExternalLink className="h-3 w-3 text-muted-foreground group-hover/btn:text-primary" />
                        </a>
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground/60">—</span>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function ImagePreviewDialog({
  object,
  onClose,
}: {
  object: MinioStorageObject;
  onClose: () => void;
}) {
  const displayInfo = getStorageDisplayInfo(object.key);
  const [loadFailed, setLoadFailed] = useState(false);

  return (
    <Dialog onOpenChange={(open) => { if (!open) onClose(); }} open>
      <DialogContent className="max-h-[92vh] max-w-3xl space-y-4 overflow-y-auto p-5 scrollbar-thin">
        <div className="space-y-1 pr-6">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="truncate text-base font-semibold" title={object.key}>
              {displayInfo.title}
            </DialogTitle>
            {displayInfo.badgeText ? (
              <Badge className="border-primary/30 bg-primary/10 text-xs text-primary" variant="outline">
                {displayInfo.badgeText}
              </Badge>
            ) : null}
          </div>
          <DialogDescription className="flex items-center gap-2 pt-0.5 text-xs text-muted-foreground">
            <span>Đường dẫn tệp:</span>
            <CopyableId id={object.key} label="đường dẫn tệp" maxLength={38} prefixLength={16} suffixLength={12} />
          </DialogDescription>
        </div>

        <div className="relative flex min-h-[240px] max-h-[58vh] w-full items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/20 p-3">
          {object.viewUrl && !loadFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={displayInfo.title}
              className="max-h-[54vh] max-w-full rounded object-contain shadow-xs"
              onError={() => setLoadFailed(true)}
              src={object.viewUrl}
            />
          ) : (
            <div className="space-y-2 p-8 text-center text-muted-foreground">
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
              <p className="text-sm font-medium">Không thể hiển thị bản xem trước ảnh</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Đường dẫn xem trước có thể đã hết hạn hoặc định dạng ảnh không được trình duyệt hỗ trợ trực tiếp.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-card p-3 text-xs sm:grid-cols-4">
          <div>
            <span className="block text-[11px] text-muted-foreground">Định dạng</span>
            <Badge className="mt-0.5 border-primary/30 bg-primary/10 text-xs text-primary" variant="outline">
              Ảnh {getFileExtensionLabel(object.key)}
            </Badge>
          </div>
          <div>
            <span className="block text-[11px] text-muted-foreground">Dung lượng</span>
            <span className="mt-0.5 block font-mono text-xs font-medium text-foreground">
              {formatBytes(object.sizeBytes)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-muted-foreground">Ngày lưu</span>
            <span className="mt-0.5 block text-xs text-foreground">
              {formatDate(object.lastModified)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-muted-foreground">Tên tệp gốc</span>
            <div className="mt-0.5">
              <CopyableId
                id={displayInfo.fullFileName}
                label="tên tệp gốc"
                maxLength={18}
                prefixLength={8}
                suffixLength={6}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
          {object.viewUrl ? (
            <Button asChild className="h-9 gap-1.5 text-xs font-medium" size="sm" variant="outline">
              <a href={object.viewUrl} rel="noreferrer" target="_blank">
                Mở trong tab mới
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          ) : null}
          <Button className="h-9 px-4 text-xs font-medium" onClick={onClose} size="sm" variant="default">
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MinioStoragePage() {
  const t = useTranslations("storage");
  const { accessToken } = useAuth();
  const [buckets, setBuckets] = useState<MinioStorageBucket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBucketName, setSelectedBucketName] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [filterType, setFilterType] = useState<FileTypeCategory>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [hideLongIds, setHideLongIds] = useState(true);
  const [page, setPage] = useState(1);
  const [previewObject, setPreviewObject] = useState<MinioStorageObject | null>(null);
  const listCardRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getMinioBuckets(accessToken);
      setBuckets(data);
      setSelectedBucketName((prev) => {
        if (prev && data.some((b) => b.name === prev)) return prev;
        return data[0]?.name ?? "";
      });
    } catch (caught) {
      const message =
        caught instanceof Error
          ? displayError(caught.message)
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

  const selectedBucket = useMemo(() => {
    if (!buckets.length) return null;
    return buckets.find((b) => b.name === selectedBucketName) ?? buckets[0] ?? null;
  }, [buckets, selectedBucketName]);

  const { totalObjects, totalBytes } = useMemo(() => {
    let objects = 0;
    let bytes = 0;
    for (const b of buckets) {
      objects += b.objectCount ?? b.objects.length;
      bytes += b.totalSizeBytes ?? b.objects.reduce((s, o) => s + (o.sizeBytes ?? 0), 0);
    }
    return { totalObjects: objects, totalBytes: bytes };
  }, [buckets]);

  const typeCounts = useMemo(() => {
    if (!selectedBucket) return { all: 0, image: 0, pdf: 0, other: 0 };
    let image = 0;
    let pdf = 0;
    let other = 0;
    for (const obj of selectedBucket.objects) {
      const cat = getFileType(obj);
      if (cat === "image") image++;
      else if (cat === "pdf") pdf++;
      else other++;
    }
    return { all: selectedBucket.objects.length, image, pdf, other };
  }, [selectedBucket]);

  const sortedBucketObjects = useMemo(() => {
    if (!selectedBucket) return [];
    return [...selectedBucket.objects].sort(compareByLastModifiedDesc);
  }, [selectedBucket]);

  const filteredObjects = useMemo(() => {
    const query = deferredSearchTerm.trim().toLowerCase();
    return sortedBucketObjects.filter((obj) => {
      if (filterType !== "all" && getFileType(obj) !== filterType) return false;
      if (query) {
        const info = getStorageDisplayInfo(obj.key);
        return (
          obj.key.toLowerCase().includes(query) ||
          info.title.toLowerCase().includes(query) ||
          info.shortId.toLowerCase().includes(query) ||
          (info.badgeText && info.badgeText.toLowerCase().includes(query))
        );
      }
      return true;
    });
  }, [sortedBucketObjects, filterType, deferredSearchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredObjects.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startItem = filteredObjects.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(filteredObjects.length, safePage * PAGE_SIZE);

  const paginatedObjects = useMemo(
    () => filteredObjects.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredObjects, safePage],
  );

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage);
    listCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  return (
    <PageContainer className="space-y-4 pb-12">
      <PageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild className="h-9 gap-1.5 px-3 text-xs font-medium" size="sm" variant="outline">
              <Link href="/settings">
                <ArrowLeft className="h-3.5 w-3.5" />
                Quay lại Cài đặt
              </Link>
            </Button>
            <Button
              className="h-9 gap-1.5 px-3 text-xs font-medium"
              disabled={loading}
              onClick={() => void load()}
              size="sm"
              variant="outline"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              {t("refresh")}
            </Button>
          </div>
        }
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />

      {loading && buckets.length === 0 ? (
        <StorageLoadingSkeleton />
      ) : error && buckets.length === 0 ? (
        <ErrorState message={error} onAction={() => void load()} />
      ) : buckets.length === 0 ? (
        <EmptyState message={t("empty")} title={t("title")} />
      ) : (
        <>
          {/* B. Compact Storage Overview */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-2xs">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                <HardDrive className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t("totalBuckets")}
                </p>
                <p className="tabular-nums text-lg font-bold text-foreground">
                  {loading ? "—" : buckets.length}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-2xs">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-info/10 text-info">
                <Files className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t("totalObjects")}
                </p>
                <p className="tabular-nums text-lg font-bold text-foreground">
                  {loading ? "—" : totalObjects.toLocaleString("vi-VN")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-2xs">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-success/10 text-success">
                <Database className="h-4.5 w-4.5" />
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {t("usedCapacity")}
                </p>
                <p className="tabular-nums text-lg font-bold text-foreground">
                  {loading ? "—" : formatBytes(totalBytes)}
                </p>
              </div>
            </div>
          </div>

          {/* C. Bucket Navigation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("bucketList")} ({buckets.length})
              </p>
              {selectedBucket ? (
                <span className="text-[11px] text-muted-foreground">
                  {formatDate(selectedBucket.creationDate)} · Dung lượng: {formatBytes(selectedBucket.totalSizeBytes)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="tablist">
              {buckets.map((b) => {
                const isSelected = b.name === selectedBucketName;
                return (
                  <button
                    aria-selected={isSelected}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all duration-150",
                      isSelected
                        ? "border-primary bg-primary/10 font-semibold text-primary shadow-2xs ring-1 ring-primary/30"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                    )}
                    key={b.name}
                    onClick={() => {
                      setSelectedBucketName(b.name);
                      setPage(1);
                    }}
                    role="tab"
                    type="button"
                  >
                    <Folder className={cn("h-4 w-4", isSelected ? "fill-primary/20 text-primary" : "text-muted-foreground")} />
                    <span className="font-mono text-xs">{b.name}</span>
                    <Badge
                      className={cn(
                        "ml-1 px-1.5 py-0 text-[10px] font-semibold",
                        isSelected ? "border-primary/40 bg-primary/20 text-primary" : "border-border bg-muted/50 text-muted-foreground",
                      )}
                      variant="outline"
                    >
                      {b.objectCount ?? b.objects.length} tệp
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>

          {/* D. Main Content Area for Selected Bucket */}
          {selectedBucket ? (
            <Card className="border shadow-2xs">
              <CardHeader className="space-y-3 border-b border-border/80 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" ref={listCardRef}>
                  <div className="relative max-w-sm flex-1">
                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="h-9 pl-8 text-xs placeholder:text-muted-foreground"
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setPage(1);
                      }}
                      placeholder={t("searchPlaceholder")}
                      value={searchTerm}
                    />
                    {searchTerm ? (
                      <button
                        className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setSearchTerm("");
                          setPage(1);
                        }}
                        type="button"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center rounded-lg border border-border bg-muted/20 p-0.5">
                      {(["all", "image", "pdf", "other"] as const).map((cat) => (
                        <button
                          className={cn(
                            "rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-150 cursor-pointer",
                            filterType === cat
                              ? "bg-card font-semibold text-foreground shadow-2xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          key={cat}
                          onClick={() => {
                            setFilterType(cat);
                            setPage(1);
                          }}
                          type="button"
                        >
                          {cat === "all" ? t("all") : cat === "image" ? t("images") : cat === "pdf" ? t("pdf") : t("otherFiles")}
                          <span className="ml-1 text-[11px] opacity-70">
                            ({typeCounts[cat]})
                          </span>
                        </button>
                      ))}
                    </div>

                    <Button
                      aria-label={hideLongIds ? t("showFullIds") : t("hideLongIds")}
                      className={cn(
                        "h-7.5 gap-1.5 px-2.5 text-xs font-medium cursor-pointer transition-colors",
                        hideLongIds
                          ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                      onClick={() => setHideLongIds((prev) => !prev)}
                      size="sm"
                      title={hideLongIds ? t("showFullIds") : t("hideLongIds")}
                      variant="outline"
                    >
                      {hideLongIds ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{hideLongIds ? t("idShortened") : t("idFull")}</span>
                    </Button>

                    <div className="flex items-center rounded-lg border border-border bg-muted/20 p-0.5">
                      <button
                        aria-label="Xem dạng lưới"
                        className={cn(
                          "rounded-md p-1.5 text-xs transition-colors cursor-pointer",
                          viewMode === "grid" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setViewMode("grid")}
                        title="Xem dạng lưới"
                        type="button"
                      >
                        <LayoutGrid className="h-4 w-4" />
                      </button>
                      <button
                        aria-label="Xem dạng danh sách"
                        className={cn(
                          "rounded-md p-1.5 text-xs transition-colors cursor-pointer",
                          viewMode === "list" ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setViewMode("list")}
                        title="Xem dạng danh sách"
                        type="button"
                      >
                        <List className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                  <span>
                    {filteredObjects.length === 0 ? (
                      <>
                        Hiển thị <span className="font-semibold text-foreground">0</span> / {selectedBucket.objects.length} tệp
                      </>
                    ) : (
                      <>
                        Hiển thị <span className="font-semibold text-foreground">{startItem}–{endItem}</span> / {filteredObjects.length} tệp
                        {filteredObjects.length !== selectedBucket.objects.length ? (
                          <> (lọc từ {selectedBucket.objects.length} tệp)</>
                        ) : null}
                      </>
                    )}
                    {searchTerm ? <> khớp với &quot;<span className="font-medium text-foreground">{searchTerm}</span>&quot;</> : null}
                  </span>
                  {searchTerm || filterType !== "all" ? (
                    <button
                      className="cursor-pointer text-xs font-medium text-primary hover:underline"
                      onClick={() => {
                        setSearchTerm("");
                        setFilterType("all");
                        setPage(1);
                      }}
                      type="button"
                    >
                      {t("clearFilter")}
                    </button>
                  ) : null}
                </div>
              </CardHeader>

              <CardContent className="p-4">
                {selectedBucket.objects.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-10 text-center">
                    <FolderOpen className="mx-auto mb-2 h-10 w-10 text-muted-foreground/40" />
                    <p className="text-sm font-semibold text-foreground">{t("emptyBucket")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Bucket <code className="font-mono text-xs">{selectedBucket.name}</code> đang trống.
                    </p>
                  </div>
                ) : filteredObjects.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-10 text-center">
                    <Search className="mx-auto mb-2 h-10 w-10 text-muted-foreground/40" />
                    <p className="text-sm font-semibold text-foreground">{t("noMatch")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Thử thay đổi từ khóa tìm kiếm hoặc chọn loại tệp khác.
                    </p>
                    <Button
                      className="mt-3 text-xs"
                      onClick={() => {
                        setSearchTerm("");
                        setFilterType("all");
                        setPage(1);
                      }}
                      size="sm"
                      variant="outline"
                    >
                      {t("clearFilter")}
                    </Button>
                  </div>
                ) : (
                  <>
                    {viewMode === "grid" ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                        {paginatedObjects.map((obj, index) => (
                          <ObjectGridTile
                            eager={index < 12}
                            hideLongIds={hideLongIds}
                            key={obj.key}
                            object={obj}
                            onPreview={() => setPreviewObject(obj)}
                          />
                        ))}
                      </div>
                    ) : (
                      <ObjectTableList
                        hideLongIds={hideLongIds}
                        objects={paginatedObjects}
                        onPreview={(obj) => setPreviewObject(obj)}
                        startIndex={(safePage - 1) * PAGE_SIZE}
                      />
                    )}

                    {totalPages > 1 ? (
                      <div className="mt-4 flex flex-col gap-2.5 border-t border-border pt-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                        <span>
                          Trang <span className="font-semibold text-foreground">{safePage}</span> / {totalPages} · {startItem}–{endItem} / {filteredObjects.length} tệp
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            aria-label="Trang trước"
                            className="h-8 px-2.5 text-xs"
                            disabled={safePage <= 1}
                            onClick={() => handlePageChange(safePage - 1)}
                            size="sm"
                            variant="outline"
                          >
                            <ChevronLeft className="size-3.5" />
                          </Button>
                          <PaginationPageButtons
                            onPageChange={handlePageChange}
                            page={safePage}
                            totalPages={totalPages}
                          />
                          <Button
                            aria-label="Trang sau"
                            className="h-8 px-2.5 text-xs"
                            disabled={safePage >= totalPages}
                            onClick={() => handlePageChange(safePage + 1)}
                            size="sm"
                            variant="outline"
                          >
                            <ChevronRight className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </>
                )}
              </CardContent>
            </Card>
          ) : null}

          {previewObject ? (
            <ImagePreviewDialog
              object={previewObject}
              onClose={() => setPreviewObject(null)}
            />
          ) : null}
        </>
      )}
    </PageContainer>
  );
}
