"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { sha256Hex } from "@/lib/sha256";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSection } from "../../components/settings-primitives";
import {
  createAiCredential,
  deleteAiCredential,
  deleteProviderCredentials,
  exportAiCredentials,
  reorderAiCredentials,
  testInlineAiCredential,
  testSavedAiCredential,
  updateAiCredential,
  type AiCredentialItem,
  type AiCredentialRuntimeStatus,
  type AiProviderItem,
} from "../../services/ai-config-api";

const KEYS_PER_PAGE = 5;

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({
  status,
  enabled,
}: {
  status: AiCredentialRuntimeStatus;
  enabled: boolean;
}) {
  if (!enabled) {
    return (
      <Badge variant="secondary" className="text-[10.5px]">
        Đang tắt
      </Badge>
    );
  }
  switch (status) {
    case "OK":
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/35 bg-emerald-500/10 text-[10.5px] text-emerald-700 dark:text-emerald-300"
        >
          Hoạt động tốt
        </Badge>
      );
    case "QUOTA_EXCEEDED":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[10.5px] text-amber-700 dark:text-amber-300"
        >
          Cooldown 429
        </Badge>
      );
    case "INVALID":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[10.5px] text-destructive"
        >
          Key / Token lỗi
        </Badge>
      );
    case "TIMEOUT":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[10.5px] text-amber-700 dark:text-amber-300"
        >
          Timeout
        </Badge>
      );
    case "ERROR":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[10.5px] text-destructive"
        >
          Lỗi kết nối
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10.5px]">
          Sẵn sàng
        </Badge>
      );
  }
}

export function AiCredentialsTab({
  accessToken,
  providers,
  credentials,
  selectedProviderFilter,
  onChangeProviderFilter,
  onReload,
}: {
  accessToken: string;
  providers: AiProviderItem[];
  credentials: AiCredentialItem[];
  selectedProviderFilter: string;
  onChangeProviderFilter: (id: string) => void;
  onReload: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const providerMap = useMemo(
    () => new Map(providers.map((p) => [p.id, p])),
    [providers],
  );

  const defaultAddProviderId =
    selectedProviderFilter !== "ALL"
      ? selectedProviderFilter
      : providers[0]?.id ?? "";

  const [addProviderId, setAddProviderId] = useState(defaultAddProviderId);
  const effectiveAddProviderId = providerMap.has(addProviderId)
    ? addProviderId
    : defaultAddProviderId;
  const activeAddProvider = providerMap.get(effectiveAddProviderId);

  const [newLabel, setNewLabel] = useState("");
  const [newSecret, setNewSecret] = useState("");
  const [newAccountId, setNewAccountId] = useState("");
  const [showNewSecret, setShowNewSecret] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isTestingNew, setIsTestingNew] = useState(false);
  const [inlineMsg, setInlineMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [testingIds, setTestingIds] = useState<string[]>([]);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [testAllProgress, setTestAllProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [page, setPage] = useState(1);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<{
    id: string;
    providerId: string;
    label: string;
    accountId: string;
    secret: string;
    priority: number;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const filteredCredentials = useMemo(() => {
    if (selectedProviderFilter === "ALL") return credentials;
    return credentials.filter((c) => c.providerId === selectedProviderFilter);
  }, [credentials, selectedProviderFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredCredentials.length / KEYS_PER_PAGE),
  );
  const safePage = Math.min(page, totalPages);
  const pagedCredentials = useMemo(() => {
    const start = (safePage - 1) * KEYS_PER_PAGE;
    return filteredCredentials.slice(start, start + KEYS_PER_PAGE);
  }, [filteredCredentials, safePage]);

  const defaultLabelPlaceholder = useMemo(() => {
    if (!activeAddProvider) return "Key #1";
    const count = credentials.filter(
      (c) => c.providerId === activeAddProvider.id,
    ).length;
    return activeAddProvider.adapterType === "cloudflare"
      ? `Cloudflare Token ${count + 1}`
      : `${activeAddProvider.name} Key ${count + 1}`;
  }, [activeAddProvider, credentials]);

  const handleTestNew = async () => {
    if (!activeAddProvider || isTestingNew) return;
    setIsTestingNew(true);
    setInlineMsg(null);
    try {
      const res = await testInlineAiCredential(accessToken, {
        providerId: activeAddProvider.id,
        secret: newSecret.trim() || undefined,
        accountId: newAccountId.trim() || undefined,
      });
      setInlineMsg({ ok: res.ok, text: res.message });
      if (res.ok) appToast.success({ title: res.message });
      else appToast.error({ title: res.message });
    } catch (caught) {
      const text = (caught as ApiError).message || "Kiểm tra kết nối thất bại.";
      setInlineMsg({ ok: false, text });
      appToast.error({ title: text });
    } finally {
      setIsTestingNew(false);
    }
  };

  const handleAdd = async () => {
    if (!activeAddProvider || isAdding) return;
    if (activeAddProvider.authType !== "none" && !newSecret.trim()) {
      appToast.error({ title: "Vui lòng nhập API Key / Token." });
      return;
    }
    if (activeAddProvider.adapterType === "cloudflare" && !newAccountId.trim() && !activeAddProvider.providerConfig?.accountId) {
      appToast.error({ title: "Cloudflare Workers AI bắt buộc phải có Account ID." });
      return;
    }

    if (newSecret.trim()) {
      const fp = await sha256Hex(newSecret.trim());
      const effectiveAccount =
        newAccountId.trim() || activeAddProvider.providerConfig?.accountId || null;
      const dup = credentials.find(
        (c) =>
          c.providerId === activeAddProvider.id &&
          c.secretFingerprint === fp &&
          (c.accountId ?? null) === effectiveAccount,
      );
      if (dup) {
        appToast.error({
          title: `Giá trị key/token trùng với "${dup.label}" đã tồn tại.`,
        });
        return;
      }
    }

    setIsAdding(true);
    try {
      await createAiCredential(accessToken, {
        providerId: activeAddProvider.id,
        label: newLabel.trim() || defaultLabelPlaceholder,
        secret: newSecret.trim(),
        ...(newAccountId.trim() ? { accountId: newAccountId.trim() } : {}),
        enabled: true,
      });
      setNewLabel("");
      setNewSecret("");
      setInlineMsg(null);
      appToast.success({ title: "Đã thêm và mã hóa Credential mới." });
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể thêm Credential.",
      });
    } finally {
      setIsAdding(false);
    }
  };

  const handleTestOne = async (cred: AiCredentialItem) => {
    setTestingIds((prev) => [...prev, cred.id]);
    try {
      const res = await testSavedAiCredential(accessToken, cred.id);
      if (res.ok) appToast.success({ title: `${cred.label}: ${res.message}` });
      else appToast.error({ title: `${cred.label}: ${res.message}` });
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể test Credential.",
      });
    } finally {
      setTestingIds((prev) => prev.filter((id) => id !== cred.id));
    }
  };

  const handleTestAll = async () => {
    if (filteredCredentials.length === 0 || isTestingAll) return;
    setIsTestingAll(true);
    const total = filteredCredentials.length;
    setTestAllProgress({ done: 0, total });
    let cursor = 0;
    let done = 0;
    let okCount = 0;

    const worker = async () => {
      while (cursor < filteredCredentials.length) {
        const item = filteredCredentials[cursor++];
        setTestingIds((prev) => [...prev, item.id]);
        try {
          const res = await testSavedAiCredential(accessToken, item.id);
          if (res.ok) okCount += 1;
        } catch {
          // Recorded server-side
        } finally {
          done += 1;
          setTestAllProgress({ done, total });
          setTestingIds((prev) => prev.filter((id) => id !== item.id));
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(3, total) }, () => worker()),
    );
    setIsTestingAll(false);
    setTestAllProgress(null);
    appToast.info({
      title: `Kiểm tra hoàn tất: ${okCount}/${total} credential hoạt động tốt.`,
    });
    await onReload();
  };

  const handleMove = async (cred: AiCredentialItem, direction: -1 | 1) => {
    const sameProvider = credentials
      .filter((c) => c.providerId === cred.providerId)
      .sort((a, b) => a.priority - b.priority);
    const idx = sameProvider.findIndex((c) => c.id === cred.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sameProvider.length) return;
    const reordered = [...sameProvider];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    try {
      await reorderAiCredentials(
        accessToken,
        cred.providerId,
        reordered.map((c) => c.id),
      );
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể đổi thứ tự ưu tiên.",
      });
    }
  };

  const handleExportExcel = async () => {
    try {
      const exported = await exportAiCredentials(accessToken);
      const XLSX = await import("xlsx");
      const rows = exported.keys.map((k) => ({
        ProviderCode: k.providerCode,
        ProviderName: k.providerName,
        Priority: k.priority,
        Label: k.label,
        AccountId: k.accountId || "",
        ApiKey: k.apiKey,
        Enabled: k.enabled ? "TRUE" : "FALSE",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "AI_Credentials");
      XLSX.writeFile(
        wb,
        `pera-ai-credentials-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      appToast.success({ title: `Đã xuất ${rows.length} credential ra Excel.` });
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể xuất file Excel.",
      });
    }
  };

  const handleImportExcel = async (file: File) => {
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      let imported = 0;
      let skipped = 0;

      for (const row of rows) {
        const providerCode = String(
          row.ProviderCode ?? row.providerCode ?? activeAddProvider?.code ?? "gemini",
        )
          .trim()
          .toLowerCase();
        const provider =
          providers.find((p) => p.code === providerCode || p.id === providerCode) ??
          activeAddProvider;
        const secret = String(row.ApiKey ?? row.apiKey ?? row.Token ?? "").trim();
        const label = String(row.Label ?? row.label ?? "").trim();
        const accountId = String(row.AccountId ?? row.accountId ?? "").trim();
        if (!provider || !secret) {
          skipped += 1;
          continue;
        }
        try {
          await createAiCredential(accessToken, {
            providerId: provider.id,
            label: label || undefined,
            secret,
            accountId: accountId || undefined,
            enabled: String(row.Enabled ?? "TRUE").toUpperCase() !== "FALSE",
          });
          imported += 1;
        } catch {
          skipped += 1;
        }
      }

      appToast.success({
        title: `Nhập hoàn tất: thêm ${imported} credential (bỏ qua ${skipped} trùng/lỗi).`,
      });
      await onReload();
    } catch {
      appToast.error({ title: "Không đọc được file Excel." });
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateAiCredential(accessToken, editingItem.id, {
        label: editingItem.label,
        accountId: editingItem.accountId || null,
        priority: Number(editingItem.priority) || 1,
        ...(editingItem.secret.trim()
          ? { secret: editingItem.secret.trim() }
          : {}),
      });
      appToast.success({ title: "Đã cập nhật Credential." });
      setEditingItem(null);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể cập nhật Credential.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmClearProvider = async () => {
    if (selectedProviderFilter === "ALL") return;
    try {
      await deleteProviderCredentials(accessToken, selectedProviderFilter);
      appToast.success({ title: "Đã xóa toàn bộ Credential của provider đã chọn." });
      setConfirmClearOpen(false);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể xóa danh sách Credential.",
      });
    }
  };

  const clearTargetProvider =
    selectedProviderFilter !== "ALL"
      ? providerMap.get(selectedProviderFilter)
      : undefined;

  return (
    <div className="space-y-4">
      <SettingsSection
        title="Quản lý API Keys & Credentials"
        description="Hỗ trợ nhiều key/token cho mỗi nhà cung cấp, mã hóa AES-256-GCM khi lưu và chỉ hiển thị giá trị đã che."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportExcel(f);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Nhập Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={credentials.length === 0}
              onClick={() => void handleExportExcel()}
            >
              <Download className="h-3.5 w-3.5" />
              Xuất Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={filteredCredentials.length === 0 || isTestingAll}
              onClick={() => void handleTestAll()}
            >
              {isTestingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              {testAllProgress
                ? `Đang test ${testAllProgress.done}/${testAllProgress.total}`
                : "Kiểm tra tất cả"}
            </Button>
            {clearTargetProvider && filteredCredentials.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmClearOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa tất cả
              </Button>
            ) : null}
          </div>
        }
        contentClassName="pt-4 pb-4 space-y-4"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={selectedProviderFilter === "ALL" ? "default" : "outline"}
            className="h-7 px-2.5 text-xs"
            onClick={() => {
              onChangeProviderFilter("ALL");
              setPage(1);
            }}
          >
            Tất cả ({credentials.length})
          </Button>
          {providers.map((p) => {
            const count = credentials.filter((c) => c.providerId === p.id).length;
            return (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={selectedProviderFilter === p.id ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  onChangeProviderFilter(p.id);
                  setAddProviderId(p.id);
                  setPage(1);
                }}
              >
                {p.name} ({count})
              </Button>
            );
          })}
        </div>

        {/* Dynamic Add Credential Form */}
        <div className="@container/ai space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
          <div className="grid gap-2.5 @md/ai:grid-cols-2 @3xl/ai:grid-cols-12">
            <div className="space-y-1 @3xl/ai:col-span-3">
              <label className="block text-xs">Nhà cung cấp AI</label>
              <Select
                value={effectiveAddProviderId}
                onValueChange={(val) => {
                  setAddProviderId(val);
                  setInlineMsg(null);
                }}
              >
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1 @3xl/ai:col-span-3">
              <label className="block text-xs">Tên Credential</label>
              <Input
                className="h-9 bg-background"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={defaultLabelPlaceholder}
              />
            </div>

            {activeAddProvider?.adapterType === "cloudflare" ? (
              <div className="space-y-1 @3xl/ai:col-span-3">
                <label className="block text-xs">Cloudflare Account ID</label>
                <Input
                  className="h-9 bg-background font-mono text-xs"
                  value={newAccountId}
                  onChange={(e) => setNewAccountId(e.target.value)}
                  placeholder={
                    activeAddProvider.providerConfig?.accountId ||
                    "Nhập Account ID..."
                  }
                />
              </div>
            ) : null}

            <div
              className={`space-y-1 ${
                activeAddProvider?.adapterType === "cloudflare"
                  ? "@3xl/ai:col-span-3"
                  : "@md/ai:col-span-2 @3xl/ai:col-span-6"
              }`}
            >
              <label className="block text-xs">
                {activeAddProvider?.adapterType === "cloudflare"
                  ? "Cloudflare API Token"
                  : activeAddProvider?.authType === "none"
                    ? "Auth (Không yêu cầu secret)"
                    : "API Key / Secret"}
              </label>
              <div className="relative flex items-center">
                <Input
                  type={showNewSecret ? "text" : "password"}
                  autoComplete="off"
                  disabled={activeAddProvider?.authType === "none"}
                  className="h-9 bg-background pr-9 font-mono text-xs"
                  value={newSecret}
                  onChange={(e) => {
                    setNewSecret(e.target.value);
                    setInlineMsg(null);
                  }}
                  placeholder={
                    activeAddProvider?.authType === "none"
                      ? "Endpoint không cần Auth"
                      : "Dán API Key / Bearer Token..."
                  }
                />
                {activeAddProvider?.authType !== "none" ? (
                  <button
                    type="button"
                    aria-label="Hiện/ẩn key"
                    onClick={() => setShowNewSecret((v) => !v)}
                    className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                  >
                    {showNewSecret ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {activeAddProvider?.adapterType === "cloudflare" ? (
            <p className="text-[11px] text-muted-foreground">
              Endpoint tự động:{" "}
              <code className="font-mono">
                https://api.cloudflare.com/client/v4/accounts/
                {newAccountId.trim() ||
                  activeAddProvider.providerConfig?.accountId ||
                  "{account_id}"}
                /ai/v1/chat/completions
              </code>{" "}
              · Lưu ý: Nhiều token cùng Account ID dùng chung hạn mức tài khoản Cloudflare.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              {inlineMsg ? (
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    inlineMsg.ok
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-destructive"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {inlineMsg.text}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isTestingNew || isAdding}
                onClick={() => void handleTestNew()}
              >
                {isTestingNew ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FlaskConical className="h-3.5 w-3.5" />
                )}
                Kiểm tra
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isAdding}
                onClick={() => void handleAdd()}
              >
                {isAdding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Thêm Credential
              </Button>
            </div>
          </div>
        </div>

        {/* Credentials List */}
        {pagedCredentials.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
            <KeyRound className="mx-auto mb-2 h-5 w-5 text-muted-foreground/70" />
            <p className="text-xs text-muted-foreground">
              Chưa có Credential nào cho bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border bg-card">
            {pagedCredentials.map((cred) => {
              const prov = providerMap.get(cred.providerId);
              const isTesting = testingIds.includes(cred.id);
              return (
                <div
                  key={cred.id}
                  className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                        #{cred.priority}
                      </span>
                      <Badge variant="outline" className="text-[10.5px]">
                        {prov?.name ?? cred.providerId}
                      </Badge>
                      <span className="truncate text-sm font-medium text-foreground">
                        {cred.label}
                      </span>
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                        {cred.maskedSecret}
                      </code>
                      {cred.accountId ? (
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          Acc: {cred.accountId.slice(0, 6)}...{cred.accountId.slice(-4)}
                        </Badge>
                      ) : null}
                      <StatusBadge status={cred.runtimeStatus} enabled={cred.enabled} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        Calls: {cred.requestCount} (OK {cred.successCount} · Lỗi {cred.failedCount})
                      </span>
                      <span>Tokens: {cred.totalTokens.toLocaleString("vi-VN")}</span>
                      <span>Gần nhất: {formatDateTime(cred.lastUsedAt)}</span>
                      {cred.cooldownUntil ? (
                        <span className="text-amber-700 dark:text-amber-300">
                          Cooldown đến {formatDateTime(cred.cooldownUntil)}
                        </span>
                      ) : null}
                    </div>

                    {cred.lastError ? (
                      <p className="truncate text-xs text-destructive" title={cred.lastError}>
                        {cred.lastError}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label="Tăng ưu tiên"
                      onClick={() => void handleMove(cred, -1)}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label="Giảm ưu tiên"
                      onClick={() => void handleMove(cred, 1)}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-xs"
                      disabled={isTesting}
                      onClick={() => void handleTestOne(cred)}
                    >
                      {isTesting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <FlaskConical className="h-3 w-3" />
                      )}
                      Test
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      aria-label={`Sửa ${cred.label}`}
                      onClick={() =>
                        setEditingItem({
                          id: cred.id,
                          providerId: cred.providerId,
                          label: cred.label,
                          accountId: cred.accountId ?? "",
                          secret: "",
                          priority: cred.priority,
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Switch
                      aria-label={`Bật/tắt ${cred.label}`}
                      checked={cred.enabled}
                      onCheckedChange={async (checked) => {
                        await updateAiCredential(accessToken, cred.id, {
                          enabled: checked,
                        });
                        await onReload();
                      }}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Xóa ${cred.label}`}
                      onClick={async () => {
                        await deleteAiCredential(accessToken, cred.id);
                        appToast.success({ title: `Đã xóa ${cred.label}.` });
                        await onReload();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredCredentials.length > KEYS_PER_PAGE ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Trang {safePage} / {totalPages} ({filteredCredentials.length} credentials)
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Sau
              </Button>
            </div>
          </div>
        ) : null}
      </SettingsSection>

      {/* Edit Credential Modal */}
      <Dialog
        open={Boolean(editingItem)}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Chỉnh sửa Credential</DialogTitle>
            <DialogDescription>
              Để trống ô Key/Token mới nếu chỉ muốn đổi tên, Account ID hoặc thứ tự ưu tiên.
            </DialogDescription>
          </DialogHeader>
          {editingItem ? (
            <div className="space-y-3 py-1">
              <div className="space-y-1">
                <label className="block text-xs">Tên hiển thị</label>
                <Input
                  value={editingItem.label}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, label: e.target.value })
                  }
                />
              </div>
              {providerMap.get(editingItem.providerId)?.adapterType === "cloudflare" ? (
                <div className="space-y-1">
                  <label className="block text-xs">Cloudflare Account ID</label>
                  <Input
                    className="font-mono text-xs"
                    value={editingItem.accountId}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, accountId: e.target.value })
                    }
                  />
                </div>
              ) : null}
              <div className="space-y-1">
                <label className="block text-xs">API Key / Token mới (tùy chọn)</label>
                <Input
                  type="password"
                  autoComplete="off"
                  placeholder="Để trống để giữ key đã mã hóa hiện tại"
                  value={editingItem.secret}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, secret: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs">Thứ tự ưu tiên (Priority)</label>
                <Input
                  type="number"
                  min={1}
                  value={editingItem.priority}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      priority: Number(e.target.value) || 1,
                    })
                  }
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={savingEdit}
              onClick={() => void handleSaveEdit()}
            >
              {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm clear provider credentials */}
      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive">
              Xóa toàn bộ Credential của {clearTargetProvider?.name}?
            </DialogTitle>
            <DialogDescription>
              Thao tác này sẽ xóa ngay toàn bộ {filteredCredentials.length} API Key / Token đang lưu cho nhà cung cấp này.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmClearOpen(false)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmClearProvider()}
            >
              Xóa tất cả
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
