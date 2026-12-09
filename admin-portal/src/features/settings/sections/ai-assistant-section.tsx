"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { parseExcelFile } from "@/lib/export-excel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import {
  InputGroupSuffix,
  SettingsField,
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import {
  exportAiAssistantKeys,
  getSettingsSection,
  saveSettingsSection,
  testAiAssistantKey,
  type AiAssistantApiKeyItem,
  type AiAssistantKeyRuntimeStatus,
  type AiAssistantSettingsValue,
} from "../services/settings-api";

const KEYS_PER_PAGE = 5;

const GEMINI_MODELS = [
  { value: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Tiết kiệm nhất - Khuyên dùng)" },
  { value: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Thông minh nhất)" },
  { value: "gemini-flash-lite-latest", label: "Gemini Flash-Lite Latest (Tự cập nhật)" },
] as const;

interface DraftApiKeyItem extends AiAssistantApiKeyItem {
  /** Only populated in browser state for newly added keys before saving. */
  pendingApiKey?: string;
}

interface DraftAiAssistantSettings {
  enabled: boolean;
  model: string;
  timeoutMs: number;
  envFallbackConfigured: boolean;
  apiKeys: DraftApiKeyItem[];
}

function maskKeyPreview(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 10) return "****";
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

function getNextDefaultKeyLabel(apiKeys: Array<{ label: string }>): string {
  let maxNumber = apiKeys.length;
  for (const item of apiKeys) {
    const match = /^Key Gemini\s+(\d+)$/i.exec(item.label.trim());
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isInteger(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  return `Key Gemini ${maxNumber + 1}`;
}

function createDraftKeyId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `key-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toDraftState(loaded: AiAssistantSettingsValue): DraftAiAssistantSettings {
  const isKnownModel = GEMINI_MODELS.some((item) => item.value === loaded.model);
  return {
    enabled: Boolean(loaded.enabled),
    model: isKnownModel ? loaded.model : "gemini-3.5-flash-lite",
    timeoutMs: Number(loaded.timeoutMs) || 12000,
    envFallbackConfigured: Boolean(loaded.envFallbackConfigured),
    apiKeys: Array.isArray(loaded.apiKeys)
      ? loaded.apiKeys.map((item) => ({ ...item }))
      : [],
  };
}

function serializeComparable(state: DraftAiAssistantSettings | null): string {
  if (!state) return "";
  return JSON.stringify({
    enabled: state.enabled,
    model: state.model,
    timeoutMs: state.timeoutMs,
    apiKeys: state.apiKeys.map((item) => ({
      id: item.id,
      label: item.label.trim(),
      maskedKey: item.maskedKey,
      enabled: item.enabled,
      hasPending: Boolean(item.pendingApiKey),
    })),
  });
}

function getRuntimeStatusBadge(
  status: AiAssistantKeyRuntimeStatus,
  enabled: boolean,
  isUnsaved: boolean,
) {
  if (isUnsaved) {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
      >
        Chưa lưu
      </Badge>
    );
  }
  if (!enabled) {
    return (
      <Badge variant="secondary" className="text-[11px]">
        Đang tắt
      </Badge>
    );
  }
  switch (status) {
    case "OK":
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
        >
          Hoạt động tốt
        </Badge>
      );
    case "QUOTA_EXCEEDED":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Hết quota (tạm nghỉ)
        </Badge>
      );
    case "INVALID":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[11px] text-destructive"
        >
          Key không hợp lệ
        </Badge>
      );
    case "TIMEOUT":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Quá thời gian
        </Badge>
      );
    case "ERROR":
      return (
        <Badge
          variant="outline"
          className="border-destructive/35 bg-destructive/10 text-[11px] text-destructive"
        >
          Lỗi kết nối
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[11px]">
          Sẵn sàng
        </Badge>
      );
  }
}

export function AiAssistantSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<DraftAiAssistantSettings | null>(null);
  const [saved, setSaved] = useState<DraftAiAssistantSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState<string | null>(null);
  const [newApiKey, setNewApiKey] = useState("");
  const [showNewKey, setShowNewKey] = useState(false);
  const [testingTarget, setTestingTarget] = useState<string | null>(null);
  const [newKeyError, setNewKeyError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const totalKeys = value?.apiKeys.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalKeys / KEYS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * KEYS_PER_PAGE;
  const pagedKeys = useMemo(
    () => (value ? value.apiKeys.slice(startIndex, startIndex + KEYS_PER_PAGE) : []),
    [value, startIndex],
  );

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const defaultNextLabel = useMemo(
    () => getNextDefaultKeyLabel(value?.apiKeys ?? []),
    [value?.apiKeys],
  );

  const isDirty = useMemo(
    () =>
      value !== null &&
      saved !== null &&
      serializeComparable(value) !== serializeComparable(saved),
    [value, saved],
  );

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, "ai-assistant")
      .then((response) => {
        if (cancelled) return;
        const loaded = toDraftState(
          response.value as unknown as AiAssistantSettingsValue,
        );
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) {
          setError(caught.message || t("aiAssistant.loadError"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const timeoutError = useMemo(() => {
    if (!value) return null;
    if (
      !Number.isInteger(value.timeoutMs) ||
      value.timeoutMs < 2000 ||
      value.timeoutMs > 60000
    ) {
      return "Thời gian chờ phải là số nguyên từ 2.000 đến 60.000 ms.";
    }
    return null;
  }, [value]);

  const totalTodayUsage = useMemo(() => {
    if (!value) return { requests: 0, tokens: 0 };
    return value.apiKeys.reduce(
      (acc, item) => ({
        requests: acc.requests + (item.todayRequests ?? 0),
        tokens: acc.tokens + (item.todayTokens ?? 0),
      }),
      { requests: 0, tokens: 0 },
    );
  }, [value]);

  const activeKeyCount = useMemo(() => {
    if (!value) return 0;
    return value.apiKeys.filter((item) => item.enabled).length;
  }, [value]);

  const handleAddKey = () => {
    const trimmedKey = newApiKey.trim();
    if (!trimmedKey) {
      setNewKeyError("Vui lòng dán Google Gemini API key.");
      return;
    }
    if (trimmedKey.length < 10 || /\s/.test(trimmedKey)) {
      setNewKeyError("API key phải dài tối thiểu 10 ký tự và không chứa khoảng trắng.");
      return;
    }
    if (value && value.apiKeys.length >= 20) {
      setNewKeyError("Chỉ hỗ trợ tối đa 20 API key trong danh sách dự phòng.");
      return;
    }

    setValue((current) => {
      if (!current) return current;
      const fallbackLabel = getNextDefaultKeyLabel(current.apiKeys);
      const label = (newLabel ?? fallbackLabel).trim() || fallbackLabel;
      return {
        ...current,
        apiKeys: [
          ...current.apiKeys,
          {
            id: createDraftKeyId(),
            label,
            maskedKey: maskKeyPreview(trimmedKey),
            enabled: true,
            createdAt: new Date().toISOString(),
            runtimeStatus: "IDLE",
            lastError: null,
            lastUsedAt: null,
            cooldownUntil: null,
            todayRequests: 0,
            todayTokens: 0,
            totalRequests: 0,
            totalTokens: 0,
            pendingApiKey: trimmedKey,
          },
        ],
      };
    });

    setPage(Math.ceil(((value?.apiKeys.length ?? 0) + 1) / KEYS_PER_PAGE));
    setNewLabel(null);
    setNewApiKey("");
    setShowNewKey(false);
    setNewKeyError(null);
    setError(null);
  };

  const handleTestNewKey = async () => {
    if (!accessToken || !value) return;
    const trimmedKey = newApiKey.trim();
    if (!trimmedKey || trimmedKey.length < 10 || /\s/.test(trimmedKey)) {
      setNewKeyError("Vui lòng nhập API key hợp lệ trước khi kiểm tra.");
      return;
    }
    setNewKeyError(null);
    setTestingTarget("__new__");
    try {
      const result = await testAiAssistantKey(accessToken, {
        apiKey: trimmedKey,
        model: value.model,
        timeoutMs: Math.min(value.timeoutMs, 15000),
      });
      if (result.ok) {
        appToast.success({ title: result.message });
      } else {
        appToast.error({ title: result.message });
      }
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể kiểm tra API key.",
      });
    } finally {
      setTestingTarget(null);
    }
  };

  const handleTestSavedOrDraftKey = async (item: DraftApiKeyItem) => {
    if (!accessToken || !value) return;
    setTestingTarget(item.id);
    try {
      const result = await testAiAssistantKey(accessToken, {
        keyId: item.pendingApiKey ? undefined : item.id,
        apiKey: item.pendingApiKey,
        model: value.model,
        timeoutMs: Math.min(value.timeoutMs, 15000),
      });
      if (result.ok) {
        appToast.success({ title: `${item.label}: ${result.message}` });
      } else {
        appToast.error({ title: `${item.label}: ${result.message}` });
      }
      setValue((current) => {
        if (!current) return current;
        const addedTokens = result.ok ? (result.usage?.totalTokens ?? 0) : 0;
        return {
          ...current,
          apiKeys: current.apiKeys.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  runtimeStatus: result.status,
                  lastError: result.ok ? null : result.message,
                  lastUsedAt: new Date().toISOString(),
                  todayRequests: result.ok
                    ? (entry.todayRequests ?? 0) + 1
                    : entry.todayRequests,
                  todayTokens: result.ok
                    ? (entry.todayTokens ?? 0) + addedTokens
                    : entry.todayTokens,
                  totalRequests: result.ok
                    ? (entry.totalRequests ?? 0) + 1
                    : entry.totalRequests,
                  totalTokens: result.ok
                    ? (entry.totalTokens ?? 0) + addedTokens
                    : entry.totalTokens,
                }
              : entry,
          ),
        };
      });
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể kiểm tra API key.",
      });
    } finally {
      setTestingTarget(null);
    }
  };

  const moveKey = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (!value || targetIndex < 0 || targetIndex >= value.apiKeys.length) {
      return;
    }
    setValue((current) => {
      if (!current) return current;
      const nextTarget = index + direction;
      if (nextTarget < 0 || nextTarget >= current.apiKeys.length) {
        return current;
      }
      const nextKeys = [...current.apiKeys];
      const [moved] = nextKeys.splice(index, 1);
      nextKeys.splice(nextTarget, 0, moved);
      return { ...current, apiKeys: nextKeys };
    });
    const targetPage = Math.floor(targetIndex / KEYS_PER_PAGE) + 1;
    if (targetPage !== safePage) {
      setPage(targetPage);
    }
  };

  const removeKey = (id: string) => {
    setValue((current) =>
      current
        ? {
            ...current,
            apiKeys: current.apiKeys.filter((item) => item.id !== id),
          }
        : current,
    );
  };

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current || timeoutError) {
      return;
    }
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(accessToken, "ai-assistant", {
        enabled: value.enabled,
        model: value.model,
        timeoutMs: value.timeoutMs,
        apiKeys: value.apiKeys.map((item) => ({
          id: item.id,
          label: item.label.trim() || "Gemini Key",
          enabled: item.enabled,
          ...(item.pendingApiKey ? { apiKey: item.pendingApiKey } : {}),
        })),
      });
      const updated = toDraftState(
        response.value as unknown as AiAssistantSettingsValue,
      );
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("aiAssistant.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("aiAssistant.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const handleExportExcel = async () => {
    if (!accessToken || !value || value.apiKeys.length === 0 || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const hasSavedKeys = value.apiKeys.some((item) => !item.pendingApiKey);
      const exported = hasSavedKeys
        ? await exportAiAssistantKeys(accessToken)
        : { keys: [] };
      const plainById = new Map(
        exported.keys.map((item) => [item.id, item.apiKey]),
      );

      const rows = value.apiKeys
        .map((item, index) => {
          const fullKey = item.pendingApiKey ?? plainById.get(item.id) ?? "";
          if (!fullKey) return null;
          return [
            index + 1,
            item.label,
            fullKey,
            item.enabled ? "Đang bật" : "Đang tắt",
          ];
        })
        .filter((row): row is [number, string, string, string] => row !== null);

      if (rows.length === 0) {
        appToast.error({ title: "Không có API key hợp lệ để xuất Excel." });
        return;
      }

      const headers = ["STT", "Tên key", "API Key", "Trạng thái"];
      const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      sheet["!cols"] = [
        { wch: 6 },
        { wch: 24 },
        { wch: 58 },
        { wch: 14 },
      ];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, sheet, "Gemini API Keys");
      const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      XLSX.writeFile(workbook, `pera-gemini-api-keys-${dateStamp}.xlsx`);

      appToast.success({
        title: `Đã xuất ${rows.length} API key ra file Excel.`,
        description: "Hãy bảo mật file này cẩn thận.",
      });
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể xuất file Excel.",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportExcel = async (file: File) => {
    if (!value) return;
    try {
      const parsed = await parseExcelFile(file);
      if (parsed.length === 0) {
        appToast.error({ title: "File Excel trống." });
        return;
      }

      const firstRowCells = (parsed[0] ?? []).map((cell) =>
        String(cell ?? "").trim().toLowerCase(),
      );
      const hasHeader = firstRowCells.some((cell) =>
        ["api key", "apikey", "key", "tên key", "label"].includes(cell),
      );

      const keyColIndex = hasHeader
        ? firstRowCells.findIndex((cell) =>
            ["api key", "apikey", "key"].includes(cell),
          )
        : firstRowCells.length >= 3
          ? 2
          : firstRowCells.length === 2
            ? 1
            : 0;
      const labelColIndex = hasHeader
        ? firstRowCells.findIndex((cell) =>
            ["tên key", "ten key", "label", "name", "tên"].includes(cell),
          )
        : firstRowCells.length >= 3
          ? 1
          : firstRowCells.length === 2
            ? 0
            : -1;
      const statusColIndex = hasHeader
        ? firstRowCells.findIndex((cell) =>
            ["trạng thái", "trang thai", "enabled", "status"].includes(cell),
          )
        : firstRowCells.length >= 4
          ? 3
          : -1;

      if (keyColIndex < 0) {
        appToast.error({
          title: 'Không tìm thấy cột "API Key" trong file Excel.',
        });
        return;
      }

      const bodyRows = hasHeader ? parsed.slice(1) : parsed;
      const existingPending = new Set(
        value.apiKeys
          .map((item) => item.pendingApiKey?.trim())
          .filter((item): item is string => Boolean(item)),
      );

      let addedCount = 0;
      let skippedCount = 0;
      const nextEntries: DraftApiKeyItem[] = [...value.apiKeys];

      for (const row of bodyRows) {
        const rawKey = String(row[keyColIndex] ?? "").trim();
        if (
          !rawKey ||
          rawKey.length < 10 ||
          /\s/.test(rawKey) ||
          rawKey.includes("...") ||
          existingPending.has(rawKey)
        ) {
          skippedCount += 1;
          continue;
        }
        if (nextEntries.length >= 20) {
          skippedCount += 1;
          continue;
        }

        const rawLabel =
          labelColIndex >= 0 ? String(row[labelColIndex] ?? "").trim() : "";
        const label = rawLabel || getNextDefaultKeyLabel(nextEntries);
        const rawStatus =
          statusColIndex >= 0
            ? String(row[statusColIndex] ?? "").trim().toLowerCase()
            : "";
        const enabled = !["tắt", "đang tắt", "off", "false", "0", "disabled"].includes(
          rawStatus,
        );

        existingPending.add(rawKey);
        nextEntries.push({
          id: createDraftKeyId(),
          label,
          maskedKey: maskKeyPreview(rawKey),
          enabled,
          createdAt: new Date().toISOString(),
          runtimeStatus: "IDLE",
          lastError: null,
          lastUsedAt: null,
          cooldownUntil: null,
          todayRequests: 0,
          todayTokens: 0,
          totalRequests: 0,
          totalTokens: 0,
          pendingApiKey: rawKey,
        });
        addedCount += 1;
      }

      if (addedCount === 0) {
        appToast.info({
          title: "Không nhập thêm được API key hợp lệ nào từ file Excel.",
        });
        return;
      }

      setValue((current) =>
        current ? { ...current, apiKeys: nextEntries } : current,
      );
      appToast.success({
        title: `Đã nhập ${addedCount} API key từ file Excel.${skippedCount > 0 ? ` (bỏ qua ${skippedCount} dòng)` : ""}`,
        description: "Hãy bấm Lưu thay đổi để lưu danh sách xuống hệ thống.",
      });
    } catch {
      appToast.error({ title: "Không thể đọc file Excel. Vui lòng kiểm tra định dạng .xlsx/.csv." });
    }
  };

  if (!value) {
    if (error) {
      return (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("aiAssistant.title")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    return <SettingsLoadingSkeleton rows={4} />;
  }

  return (
    <div className="space-y-4">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("aiAssistant.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("aiAssistant.title")}
        description="Cấu hình mô hình và tự động viết khuyến nghị thẩm định tiếng Việt từ kết quả chấm điểm AI."
        contentClassName="pt-4 pb-4"
        badge={
          <Badge
            variant="outline"
            className={
              value.enabled && (activeKeyCount > 0 || value.envFallbackConfigured)
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "text-muted-foreground"
            }
          >
            {!value.enabled
              ? "Đang tắt"
              : activeKeyCount > 0
                ? `${activeKeyCount} key đang bật`
                : value.envFallbackConfigured
                  ? "Dùng key .env"
                  : "Chưa có API key"}
          </Badge>
        }
        actions={
          <label
            htmlFor="gemini-ai-enabled"
            className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground"
          >
            <span>{value.enabled ? "Đang bật" : "Đang tắt"}</span>
            <Switch
              id="gemini-ai-enabled"
              aria-label="Bật tạo khuyến nghị bằng Gemini AI"
              checked={value.enabled}
              disabled={isSaving}
              onCheckedChange={(checked) =>
                setValue((current) =>
                  current ? { ...current, enabled: checked } : current,
                )
              }
            />
          </label>
        }
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <SettingsField htmlFor="gemini-model-select" label="Mô hình Gemini">
            <Select
              value={value.model}
              disabled={isSaving}
              onValueChange={(nextModel) =>
                setValue((current) =>
                  current ? { ...current, model: nextModel } : current,
                )
              }
            >
              <SelectTrigger id="gemini-model-select" className="w-full">
                <SelectValue placeholder="Chọn model Gemini" />
              </SelectTrigger>
              <SelectContent>
                {GEMINI_MODELS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsField>

          <SettingsField
            htmlFor="gemini-timeout-ms"
            label="Thời gian chờ mỗi key"
            error={timeoutError}
          >
            <InputGroupSuffix suffix="ms" invalid={Boolean(timeoutError)}>
              <Input
                id="gemini-timeout-ms"
                type="number"
                min={2000}
                max={60000}
                step={1000}
                className="text-right tabular-nums"
                disabled={isSaving}
                value={value.timeoutMs}
                onChange={(event) => {
                  setValue((current) =>
                    current
                      ? { ...current, timeoutMs: Number(event.target.value) }
                      : current,
                  );
                  setError(null);
                }}
              />
            </InputGroupSuffix>
          </SettingsField>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Danh sách Google Gemini API Key"
        description="Ưu tiên gọi từ #1 trở xuống; tự động chuyển key khi hết quota (429), sai key hoặc timeout."
        badge={
          totalTodayUsage.requests > 0 ? (
            <Badge variant="outline" className="text-[11px] font-normal tabular-nums">
              Hôm nay: {totalTodayUsage.requests.toLocaleString("vi-VN")} lượt ·{" "}
              {totalTodayUsage.tokens.toLocaleString("vi-VN")} token
            </Badge>
          ) : undefined
        }
        contentClassName="pt-4 pb-4"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleImportExcel(file);
                }
                event.target.value = "";
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Nhập Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving || isExporting || value.apiKeys.length === 0}
              onClick={() => void handleExportExcel()}
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Xuất Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Làm mới
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
            <div className="grid gap-2 sm:grid-cols-[170px_minmax(0,1fr)_auto_auto] sm:items-center">
              <Input
                aria-label="Tên gợi nhớ API key"
                placeholder={defaultNextLabel}
                value={newLabel ?? defaultNextLabel}
                disabled={isSaving}
                className="h-9"
                onChange={(event) => setNewLabel(event.target.value)}
              />
              <div className="relative flex items-center">
                <Input
                  aria-label="Giá trị Google Gemini API key"
                  type={showNewKey ? "text" : "password"}
                  placeholder="Dán Gemini API Key (AIza... hoặc AQ....)"
                  value={newApiKey}
                  disabled={isSaving}
                  className="h-9 pr-9 font-mono text-xs"
                  onChange={(event) => {
                    setNewApiKey(event.target.value);
                    setNewKeyError(null);
                  }}
                />
                <button
                  type="button"
                  aria-label={showNewKey ? "Ẩn API key" : "Hiện API key"}
                  onClick={() => setShowNewKey((prev) => !prev)}
                  className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                >
                  {showNewKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9"
                disabled={isSaving || testingTarget !== null || !newApiKey.trim()}
                onClick={() => void handleTestNewKey()}
              >
                {testingTarget === "__new__" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FlaskConical className="h-3.5 w-3.5" />
                )}
                Kiểm tra
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9"
                disabled={isSaving || !newApiKey.trim()}
                onClick={handleAddKey}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm key
              </Button>
            </div>

            {newKeyError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {newKeyError}
              </p>
            ) : null}
          </div>

          {value.apiKeys.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center">
              <KeyRound className="mx-auto mb-1.5 h-5 w-5 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                Chưa có API Key nào — dán key ở trên rồi bấm Thêm key & Lưu thay đổi.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border bg-card">
              {pagedKeys.map((item, localIndex) => {
                const index = startIndex + localIndex;
                const isUnsaved = Boolean(item.pendingApiKey);
                const isTesting = testingTarget === item.id;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                          #{index + 1}
                        </span>
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.label}
                        </span>
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                          {item.maskedKey}
                        </code>
                        {getRuntimeStatusBadge(
                          item.runtimeStatus,
                          item.enabled,
                          isUnsaved,
                        )}
                        {(item.totalRequests ?? 0) > 0 ? (
                          <span
                            className="text-xs text-muted-foreground tabular-nums"
                            title={`Tích lũy: ${(item.totalRequests ?? 0).toLocaleString("vi-VN")} lượt · ${(item.totalTokens ?? 0).toLocaleString("vi-VN")} token`}
                          >
                            {(item.todayRequests ?? 0).toLocaleString("vi-VN")} lượt ·{" "}
                            {(item.todayTokens ?? 0).toLocaleString("vi-VN")} token hôm nay
                          </span>
                        ) : null}
                      </div>

                      {item.lastError ? (
                        <p className="truncate text-xs text-destructive" title={item.lastError}>
                          {item.lastError}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label="Tăng mức ưu tiên"
                        disabled={isSaving || index === 0}
                        onClick={() => moveKey(index, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        aria-label="Giảm mức ưu tiên"
                        disabled={isSaving || index === value.apiKeys.length - 1}
                        onClick={() => moveKey(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        disabled={isSaving || testingTarget !== null}
                        onClick={() => void handleTestSavedOrDraftKey(item)}
                      >
                        {isTesting ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <FlaskConical className="h-3 w-3" />
                        )}
                        Kiểm tra
                      </Button>

                      <Switch
                        aria-label={`Bật/tắt ${item.label}`}
                        checked={item.enabled}
                        disabled={isSaving}
                        onCheckedChange={(checked) =>
                          setValue((current) =>
                            current
                              ? {
                                  ...current,
                                  apiKeys: current.apiKeys.map((entry) =>
                                    entry.id === item.id
                                      ? { ...entry, enabled: checked }
                                      : entry,
                                  ),
                                }
                              : current,
                          )
                        }
                      />

                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Xóa ${item.label}`}
                        disabled={isSaving}
                        onClick={() => removeKey(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalKeys > KEYS_PER_PAGE ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-xs text-muted-foreground tabular-nums">
                Hiển thị {startIndex + 1}–{Math.min(startIndex + pagedKeys.length, totalKeys)} / {totalKeys} key
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={safePage <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Trước
                </Button>
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNumber) => (
                  <Button
                    key={pageNumber}
                    type="button"
                    size="sm"
                    variant={pageNumber === safePage ? "default" : "outline"}
                    className="h-7 min-w-7 px-2 text-xs tabular-nums"
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber}
                  </Button>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  Sau
                </Button>
              </div>
            </div>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Key được mã hóa AES-256-GCM khi lưu; key lỗi tạm nghỉ 60s (429) hoặc 10 phút (key sai) để tự chuyển sang key kế tiếp.
            {value.envFallbackConfigured
              ? " Máy chủ hiện có sẵn GEMINI_API_KEY trong backend/.env làm dự phòng cuối."
              : ""}
          </p>
        </div>
      </SettingsSection>

      {isDirty ? (
        <SettingsSaveBar
          onSave={() => void save()}
          onDiscard={() => {
            setValue(saved);
            setNewLabel(null);
            setError(null);
            setNewKeyError(null);
          }}
          isSaving={isSaving}
          disabled={Boolean(timeoutError)}
          validationMessage={timeoutError}
        />
      ) : null}
    </div>
  );
}
