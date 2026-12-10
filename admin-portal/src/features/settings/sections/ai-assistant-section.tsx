"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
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
  X,
} from "lucide-react";
import { parseExcelFile } from "@/lib/export-excel";
import { sha256Hex } from "@/lib/sha256";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
  GEMINI_MODELS,
  exportAiAssistantKeys,
  formatGeminiModelName,
  getSettingsSection,
  saveSettingsSection,
  testAiAssistantKey,
  type AiAssistantApiKeyItem,
  type AiAssistantKeyRuntimeStatus,
  type AiAssistantSettingsValue,
  type AiUsageSummary,
  type TestAiAssistantKeyResponse,
} from "../services/settings-api";

const KEYS_PER_PAGE = 5;
const TEST_ALL_CONCURRENCY = 3;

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
  usageSummary?: AiUsageSummary;
}

interface TestAllSummary {
  total: number;
  tested: number;
  ok: number;
  quota: number;
  invalid: number;
  error: number;
  canceled: boolean;
}

function getSafeTestTimeoutMs(timeoutMs: number): number {
  return Math.min(15000, Math.max(2000, Number.isInteger(timeoutMs) ? timeoutMs : 10000));
}

function applyTestResultToKeys(
  apiKeys: DraftApiKeyItem[],
  keyId: string,
  result: Pick<TestAiAssistantKeyResponse, "ok" | "status" | "message" | "usage">,
): DraftApiKeyItem[] {
  const addedTokens = result.ok ? (result.usage?.totalTokens ?? 0) : 0;
  const nowIso = new Date().toISOString();
  return apiKeys.map((entry) =>
    entry.id === keyId
      ? {
          ...entry,
          runtimeStatus: result.status,
          lastError: result.ok ? null : result.message,
          lastUsedAt: nowIso,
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
  );
}

function applyTestResultToUsageSummary(
  summary: AiUsageSummary | undefined,
  modelId: string,
  result: Pick<TestAiAssistantKeyResponse, "ok" | "usage">,
): AiUsageSummary | undefined {
  if (!summary || !result.ok) {
    return summary;
  }
  const promptTokens = result.usage?.promptTokens ?? 0;
  const candidatesTokens = result.usage?.candidatesTokens ?? 0;
  const totalTokens = result.usage?.totalTokens ?? promptTokens + candidatesTokens;
  const nowIso = new Date().toISOString();

  const existingIdx = summary.modelStats.findIndex((item) => item.model === modelId);
  const nextModels = [...summary.modelStats];
  if (existingIdx >= 0) {
    const prev = nextModels[existingIdx];
    nextModels[existingIdx] = {
      ...prev,
      todayRequests: prev.todayRequests + 1,
      todayPromptTokens: prev.todayPromptTokens + promptTokens,
      todayCandidatesTokens: prev.todayCandidatesTokens + candidatesTokens,
      todayTokens: prev.todayTokens + totalTokens,
      totalRequests: prev.totalRequests + 1,
      totalPromptTokens: prev.totalPromptTokens + promptTokens,
      totalCandidatesTokens: prev.totalCandidatesTokens + candidatesTokens,
      totalTokens: prev.totalTokens + totalTokens,
      lastUsedAt: nowIso,
    };
  } else {
    nextModels.push({
      model: modelId,
      todayRequests: 1,
      todayPromptTokens: promptTokens,
      todayCandidatesTokens: candidatesTokens,
      todayTokens: totalTokens,
      totalRequests: 1,
      totalPromptTokens: promptTokens,
      totalCandidatesTokens: candidatesTokens,
      totalTokens,
      lastUsedAt: nowIso,
    });
  }
  nextModels.sort((a, b) => b.totalTokens - a.totalTokens || b.totalRequests - a.totalRequests);

  return {
    ...summary,
    todayRequests: summary.todayRequests + 1,
    todayPromptTokens: summary.todayPromptTokens + promptTokens,
    todayCandidatesTokens: summary.todayCandidatesTokens + candidatesTokens,
    todayTokens: summary.todayTokens + totalTokens,
    totalRequests: summary.totalRequests + 1,
    totalPromptTokens: summary.totalPromptTokens + promptTokens,
    totalCandidatesTokens: summary.totalCandidatesTokens + candidatesTokens,
    totalTokens: summary.totalTokens + totalTokens,
    lastUsedAt: nowIso,
    modelStats: nextModels,
  };
}

function getItemFingerprint(item: DraftApiKeyItem): string | null {
  const pending = item.pendingApiKey?.trim();
  if (pending) {
    return sha256Hex(pending);
  }
  return item.keyFingerprint?.trim() || null;
}

function findDuplicateKey(
  apiKeys: DraftApiKeyItem[],
  rawKey: string,
): { index: number; item: DraftApiKeyItem } | null {
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  const targetFingerprint = sha256Hex(trimmed);
  for (let i = 0; i < apiKeys.length; i += 1) {
    const entry = apiKeys[i];
    if (
      entry.pendingApiKey?.trim() === trimmed ||
      getItemFingerprint(entry) === targetFingerprint
    ) {
      return { index: i, item: entry };
    }
  }
  return null;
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
    usageSummary: loaded.usageSummary,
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

function getRuntimeHealthBadge(
  status: AiAssistantKeyRuntimeStatus,
  showIdleReady: boolean,
) {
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
      return showIdleReady ? (
        <Badge variant="outline" className="text-[11px]">
          Sẵn sàng
        </Badge>
      ) : null;
  }
}

function renderKeyStatusBadges(
  status: AiAssistantKeyRuntimeStatus,
  enabled: boolean,
  isUnsaved: boolean,
) {
  const healthBadge = getRuntimeHealthBadge(status, !isUnsaved && enabled);
  return (
    <>
      {isUnsaved ? (
        <Badge
          variant="outline"
          className="border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300"
        >
          Chưa lưu
        </Badge>
      ) : null}
      {!enabled ? (
        <Badge variant="secondary" className="text-[11px]">
          Đang tắt
        </Badge>
      ) : null}
      {healthBadge}
    </>
  );
}

export function AiAssistantSection({
  onDirtyChange,
  onOpenUsageDashboard,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onOpenUsageDashboard?: () => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const mountedRef = useRef(true);
  const cancelTestAllRef = useRef(false);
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
  const [isTestingNewKey, setIsTestingNewKey] = useState(false);
  const [testingKeyIds, setTestingKeyIds] = useState<string[]>([]);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [testAllProgress, setTestAllProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const [testAllSummary, setTestAllSummary] = useState<TestAllSummary | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [newKeyError, setNewKeyError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelTestAllRef.current = true;
    };
  }, []);

  const totalKeys = value?.apiKeys.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalKeys / KEYS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * KEYS_PER_PAGE;
  const pagedKeys = useMemo(
    () => (value ? value.apiKeys.slice(startIndex, startIndex + KEYS_PER_PAGE) : []),
    [value, startIndex],
  );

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

  const duplicateNewKey = useMemo(
    () => (value ? findDuplicateKey(value.apiKeys, newApiKey) : null),
    [value, newApiKey],
  );
  const newKeyDuplicateMessage = duplicateNewKey
    ? `API key này bị trùng với #${duplicateNewKey.index + 1} (${duplicateNewKey.item.label}). Không thể thêm key trùng.`
    : null;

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
    const duplicate = value ? findDuplicateKey(value.apiKeys, trimmedKey) : null;
    if (duplicate) {
      const message = `API key này bị trùng với #${duplicate.index + 1} (${duplicate.item.label}). Không thể thêm key trùng.`;
      setNewKeyError(message);
      appToast.warning({
        title: "API key bị trùng lặp",
        description: message,
      });
      return;
    }

    const fingerprint = sha256Hex(trimmedKey);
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
            keyFingerprint: fingerprint,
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
    setIsTestingNewKey(true);
    try {
      const result = await testAiAssistantKey(accessToken, {
        apiKey: trimmedKey,
        model: value.model,
        timeoutMs: getSafeTestTimeoutMs(value.timeoutMs),
      });
      if (result.ok) {
        if (mountedRef.current) {
          setValue((current) =>
            current
              ? {
                  ...current,
                  usageSummary: applyTestResultToUsageSummary(
                    current.usageSummary,
                    result.model || current.model,
                    result,
                  ),
                }
              : current,
          );
        }
        appToast.success({ title: result.message });
      } else {
        appToast.error({ title: result.message });
      }
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể kiểm tra API key.",
      });
    } finally {
      if (mountedRef.current) {
        setIsTestingNewKey(false);
      }
    }
  };

  const runKeyCheck = async (
    item: DraftApiKeyItem,
    model: string,
    timeoutMs: number,
  ): Promise<Pick<TestAiAssistantKeyResponse, "ok" | "status" | "message">> => {
    if (!accessToken) {
      return {
        ok: false,
        status: "ERROR",
        message: "Phiên đăng nhập không hợp lệ.",
      };
    }

    if (mountedRef.current) {
      setTestingKeyIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    }

    try {
      const result = await testAiAssistantKey(accessToken, {
        keyId: item.pendingApiKey ? undefined : item.id,
        apiKey: item.pendingApiKey,
        model,
        timeoutMs: getSafeTestTimeoutMs(timeoutMs),
      });
      if (mountedRef.current) {
        setValue((current) =>
          current
            ? {
                ...current,
                apiKeys: applyTestResultToKeys(current.apiKeys, item.id, result),
                usageSummary: applyTestResultToUsageSummary(
                  current.usageSummary,
                  result.model || model,
                  result,
                ),
              }
            : current,
        );
      }
      return result;
    } catch (caught) {
      const message = (caught as ApiError).message || "Không thể kiểm tra API key.";
      const fallbackResult: Pick<TestAiAssistantKeyResponse, "ok" | "status" | "message"> = {
        ok: false,
        status: "ERROR",
        message,
      };
      if (mountedRef.current) {
        setValue((current) =>
          current
            ? {
                ...current,
                apiKeys: applyTestResultToKeys(current.apiKeys, item.id, fallbackResult),
              }
            : current,
        );
      }
      return fallbackResult;
    } finally {
      if (mountedRef.current) {
        setTestingKeyIds((prev) => prev.filter((id) => id !== item.id));
      }
    }
  };

  const handleTestSavedOrDraftKey = async (item: DraftApiKeyItem) => {
    if (!accessToken || !value) return;
    const outcome = await runKeyCheck(item, value.model, value.timeoutMs);
    if (outcome.ok) {
      appToast.success({ title: `${item.label}: ${outcome.message}` });
    } else {
      appToast.error({ title: `${item.label}: ${outcome.message}` });
    }
  };

  const handleTestAllKeys = async () => {
    if (!accessToken || !value) return;
    if (isTestingAll) {
      cancelTestAllRef.current = true;
      return;
    }
    if (value.apiKeys.length === 0) return;

    const targets = [...value.apiKeys];
    const model = value.model;
    const timeoutMs = value.timeoutMs;

    cancelTestAllRef.current = false;
    setIsTestingAll(true);
    setTestAllSummary(null);
    setTestAllProgress({ completed: 0, total: targets.length });

    let nextIndex = 0;
    let completed = 0;
    let ok = 0;
    let quota = 0;
    let invalid = 0;
    let errorCount = 0;

    const worker = async () => {
      while (true) {
        if (cancelTestAllRef.current || !mountedRef.current) {
          break;
        }
        const currentIdx = nextIndex;
        nextIndex += 1;
        if (currentIdx >= targets.length) {
          break;
        }

        const item = targets[currentIdx];
        const outcome = await runKeyCheck(item, model, timeoutMs);
        if (outcome.ok) {
          ok += 1;
        } else if (outcome.status === "QUOTA_EXCEEDED") {
          quota += 1;
        } else if (outcome.status === "INVALID") {
          invalid += 1;
        } else {
          errorCount += 1;
        }

        completed += 1;
        if (mountedRef.current) {
          setTestAllProgress({ completed, total: targets.length });
        }
      }
    };

    const workerCount = Math.min(TEST_ALL_CONCURRENCY, targets.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (!mountedRef.current) return;

    const canceled = cancelTestAllRef.current;
    const summary: TestAllSummary = {
      total: targets.length,
      tested: completed,
      ok,
      quota,
      invalid,
      error: errorCount,
      canceled,
    };
    setIsTestingAll(false);
    setTestAllProgress(null);
    setTestAllSummary(summary);

    const details = [
      ok > 0 ? `${ok} hoạt động tốt` : null,
      invalid > 0 ? `${invalid} không hợp lệ` : null,
      quota > 0 ? `${quota} hết quota` : null,
      errorCount > 0 ? `${errorCount} lỗi/timeout` : null,
    ].filter((part): part is string => Boolean(part));

    if (canceled) {
      appToast.info({
        title: `Đã dừng kiểm tra (${completed}/${targets.length} key).`,
        description: details.join(" · ") || undefined,
      });
      return;
    }

    if (ok === targets.length) {
      appToast.success({
        title: `Tất cả ${ok}/${targets.length} API key hoạt động tốt.`,
      });
      return;
    }

    if (ok > 0) {
      appToast.warning({
        title: `Đã kiểm tra ${completed} API key.`,
        description: details.join(" · "),
      });
    } else {
      appToast.error({
        title: `Không có API key nào hoạt động (${completed} key đã kiểm tra).`,
        description: details.join(" · "),
      });
    }
  };

  const handleConfirmClearAllKeys = () => {
    if (!value || isTestingAll || isSaving) {
      setConfirmClearOpen(false);
      return;
    }
    const removedCount = value.apiKeys.length;
    const hasSavedKeys = (saved?.apiKeys.length ?? 0) > 0;
    setValue((current) => (current ? { ...current, apiKeys: [] } : current));
    setNewLabel(null);
    setNewKeyError(null);
    setTestAllSummary(null);
    setPage(1);
    setConfirmClearOpen(false);
    appToast.success({
      title: `Đã xóa toàn bộ ${removedCount} API key khỏi danh sách.`,
      description: hasSavedKeys
        ? "Hãy bấm Lưu thay đổi ở cuối trang để cập nhật xuống hệ thống."
        : undefined,
    });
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
      const existingFingerprints = new Set(
        value.apiKeys
          .map((item) => getItemFingerprint(item))
          .filter((fp): fp is string => Boolean(fp)),
      );

      let addedCount = 0;
      let duplicateCount = 0;
      let invalidCount = 0;
      let limitSkippedCount = 0;
      const nextEntries: DraftApiKeyItem[] = [...value.apiKeys];

      for (const row of bodyRows) {
        const rawKey = String(row[keyColIndex] ?? "").trim();
        if (
          !rawKey ||
          rawKey.length < 10 ||
          /\s/.test(rawKey) ||
          rawKey.includes("...")
        ) {
          invalidCount += 1;
          continue;
        }
        const fingerprint = sha256Hex(rawKey);
        if (existingFingerprints.has(fingerprint)) {
          duplicateCount += 1;
          continue;
        }
        if (nextEntries.length >= 20) {
          limitSkippedCount += 1;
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

        existingFingerprints.add(fingerprint);
        nextEntries.push({
          id: createDraftKeyId(),
          label,
          maskedKey: maskKeyPreview(rawKey),
          keyFingerprint: fingerprint,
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

      const skippedReasons = [
        duplicateCount > 0 ? `${duplicateCount} key trùng lặp` : null,
        invalidCount > 0 ? `${invalidCount} dòng không hợp lệ / key bị che` : null,
        limitSkippedCount > 0 ? `${limitSkippedCount} key vượt giới hạn 20 key` : null,
      ].filter((part): part is string => Boolean(part));

      if (addedCount === 0) {
        if (duplicateCount > 0 && invalidCount === 0 && limitSkippedCount === 0) {
          appToast.warning({
            title: `Không thêm được key nào: toàn bộ ${duplicateCount} API key trong file Excel đều bị trùng.`,
          });
        } else {
          appToast.warning({
            title: "Không nhập thêm được API key hợp lệ nào từ file Excel.",
            description: skippedReasons.join(" · ") || undefined,
          });
        }
        return;
      }

      setValue((current) =>
        current ? { ...current, apiKeys: nextEntries } : current,
      );
      setTestAllSummary(null);
      appToast.success({
        title: `Đã nhập ${addedCount} API key từ file Excel.`,
        description:
          skippedReasons.length > 0
            ? `Đã bỏ qua ${skippedReasons.join(" · ")}. Hãy bấm Lưu thay đổi để lưu xuống hệ thống.`
            : "Hãy bấm Lưu thay đổi để lưu danh sách xuống hệ thống.",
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

        {value.usageSummary ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/25 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <BarChart3 className="h-3.5 w-3.5 text-primary" />
                Tổng đã dùng:{" "}
                {value.usageSummary.totalTokens.toLocaleString("vi-VN")} token (
                {value.usageSummary.totalRequests.toLocaleString("vi-VN")} lượt)
              </span>
              <span className="text-muted-foreground">
                Hôm nay:{" "}
                {value.usageSummary.todayTokens.toLocaleString("vi-VN")} token
              </span>
              {value.usageSummary.modelStats.slice(0, 3).map((item) => (
                <Badge
                  key={item.model}
                  variant="outline"
                  className="text-[11px] font-normal tabular-nums"
                >
                  {formatGeminiModelName(item.model)}:{" "}
                  {item.totalTokens.toLocaleString("vi-VN")} token
                </Badge>
              ))}
            </div>
            {onOpenUsageDashboard ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={onOpenUsageDashboard}
              >
                Dashboard Token AI
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        ) : null}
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
              disabled={
                isSaving ||
                isTestingNewKey ||
                (testingKeyIds.length > 0 && !isTestingAll) ||
                value.apiKeys.length === 0
              }
              onClick={() => void handleTestAllKeys()}
            >
              {isTestingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              {isTestingAll && testAllProgress
                ? `Đang kiểm tra (${testAllProgress.completed}/${testAllProgress.total}) · Dừng`
                : "Kiểm tra tất cả"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving || isTestingAll}
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" />
              Nhập Excel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                isSaving || isExporting || isTestingAll || value.apiKeys.length === 0
              }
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
              className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={
                isSaving ||
                isTestingAll ||
                testingKeyIds.length > 0 ||
                value.apiKeys.length === 0
              }
              onClick={() => setConfirmClearOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa tất cả
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving || isTestingAll}
              onClick={() => {
                setTestAllSummary(null);
                setLoadAttempt((attempt) => attempt + 1);
              }}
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
                disabled={
                  isSaving ||
                  isTestingNewKey ||
                  isTestingAll ||
                  testingKeyIds.length > 0 ||
                  !newApiKey.trim()
                }
                onClick={() => void handleTestNewKey()}
              >
                {isTestingNewKey ? (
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
                disabled={isSaving || !newApiKey.trim() || Boolean(duplicateNewKey)}
                onClick={handleAddKey}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm key
              </Button>
            </div>

            {newKeyError || newKeyDuplicateMessage ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {newKeyError ?? newKeyDuplicateMessage}
              </p>
            ) : null}
          </div>

          {testAllProgress || testAllSummary ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              {testAllProgress ? (
                <div className="flex items-center gap-2 text-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  <span className="font-medium tabular-nums">
                    Đang kiểm tra hàng loạt: {testAllProgress.completed}/{testAllProgress.total} key...
                  </span>
                </div>
              ) : testAllSummary ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span className="font-medium text-foreground">
                      {testAllSummary.canceled
                        ? `Đã dừng kiểm tra (${testAllSummary.tested}/${testAllSummary.total} key):`
                        : `Kết quả kiểm tra ${testAllSummary.tested} key:`}
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-300">
                      {testAllSummary.ok} hoạt động tốt
                    </span>
                    {testAllSummary.invalid > 0 ? (
                      <span className="text-destructive">
                        {testAllSummary.invalid} không hợp lệ
                      </span>
                    ) : null}
                    {testAllSummary.quota > 0 ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        {testAllSummary.quota} hết quota
                      </span>
                    ) : null}
                    {testAllSummary.error > 0 ? (
                      <span className="text-destructive">
                        {testAllSummary.error} lỗi / timeout
                      </span>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                    aria-label="Đóng tóm tắt kiểm tra"
                    onClick={() => setTestAllSummary(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}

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
                const isTesting = testingKeyIds.includes(item.id);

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
                        {renderKeyStatusBadges(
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
                        disabled={isSaving || isTestingAll || index === 0}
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
                        disabled={
                          isSaving || isTestingAll || index === value.apiKeys.length - 1
                        }
                        onClick={() => moveKey(index, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        disabled={isSaving || isTestingNewKey || isTestingAll || isTesting}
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
                        disabled={isSaving || isTestingAll}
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
                        disabled={isSaving || isTestingAll}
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
                  onClick={() => setPage(Math.max(1, safePage - 1))}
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
                  onClick={() => setPage(Math.min(totalPages, safePage + 1))}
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
            setTestAllSummary(null);
          }}
          isSaving={isSaving}
          disabled={Boolean(timeoutError) || isTestingAll}
          validationMessage={timeoutError}
        />
      ) : null}

      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" />
              Xóa tất cả {value.apiKeys.length} API Key?
            </DialogTitle>
            <DialogDescription>
              Thao tác này sẽ xóa toàn bộ {value.apiKeys.length} Google Gemini API key khỏi danh sách hiện tại.
              {(saved?.apiKeys.length ?? 0) > 0
                ? ' Hãy bấm "Lưu thay đổi" ở cuối trang để cập nhật lên máy chủ (hoặc "Hủy bỏ" để khôi phục).'
                : ""}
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
              onClick={handleConfirmClearAllKeys}
            >
              Xóa tất cả
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
