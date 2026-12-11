"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Server,
  Trash2,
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
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSection } from "../../components/settings-primitives";
import {
  createAiProvider,
  deleteAiProvider,
  testAiProviderConnection,
  testInlineAiCredential,
  updateAiProvider,
  type AiAdapterType,
  type AiAuthType,
  type AiBillingMode,
  type AiProviderItem,
  type AiProviderPresetItem,
} from "../../services/ai-config-api";

interface ProviderFormState {
  editingId: string | null;
  presetCode: string;
  code: string;
  name: string;
  adapterType: AiAdapterType;
  baseUrl: string;
  authType: AiAuthType;
  authHeaderName: string;
  authPrefix: string;
  customHeadersText: string;
  defaultModelId: string;
  priority: number;
  timeoutMs: number;
  maxRetries: number;
  cooldown429Sec: number;
  billingMode: AiBillingMode;
  allowPaidFallback: boolean;
  enabled: boolean;
  accountId: string;
  initialSecret: string;
}

function buildFormFromPreset(
  preset: AiProviderPresetItem,
): ProviderFormState {
  return {
    editingId: null,
    presetCode: preset.code,
    code: preset.code,
    name: preset.name,
    adapterType: preset.adapterType,
    baseUrl: preset.defaultBaseUrl,
    authType: preset.authType,
    authHeaderName: preset.code === "anthropic" ? "x-api-key" : "",
    authPrefix: "",
    customHeadersText: "",
    defaultModelId: preset.defaultModelId,
    priority: 5,
    timeoutMs: 12_000,
    maxRetries: 1,
    cooldown429Sec: 60,
    billingMode: preset.billingMode,
    allowPaidFallback: false,
    enabled: true,
    accountId: "",
    initialSecret: "",
  };
}

function buildFormFromProvider(p: AiProviderItem): ProviderFormState {
  const customHeadersText = Object.entries(p.customHeaders ?? {})
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return {
    editingId: p.id,
    presetCode: p.providerConfig?.presetCode || p.code,
    code: p.code,
    name: p.name,
    adapterType: p.adapterType,
    baseUrl: p.baseUrl,
    authType: p.authType,
    authHeaderName: p.providerConfig?.authHeaderName || "",
    authPrefix: p.providerConfig?.authPrefix || "",
    customHeadersText,
    defaultModelId: p.defaultModelId,
    priority: p.priority,
    timeoutMs: p.timeoutMs,
    maxRetries: p.maxRetries,
    cooldown429Sec: Math.round((p.rateLimitConfig?.cooldown429Ms ?? 60_000) / 1000),
    billingMode: p.billingMode,
    allowPaidFallback: p.allowPaidFallback,
    enabled: p.enabled,
    accountId: p.providerConfig?.accountId || "",
    initialSecret: "",
  };
}

function parseCustomHeaders(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k && v) result[k] = v;
  }
  return result;
}

export function AiProvidersTab({
  accessToken,
  providers,
  presets,
  onReload,
  onOpenCredentialsForProvider,
}: {
  accessToken: string;
  providers: AiProviderItem[];
  presets: AiProviderPresetItem[];
  onReload: () => Promise<void>;
  onOpenCredentialsForProvider: (providerId: string) => void;
}) {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingInline, setTestingInline] = useState(false);
  const [inlineResult, setInlineResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [form, setForm] = useState<ProviderFormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiProviderItem | null>(null);

  const cloudflareComputedUrl = useMemo(() => {
    if (!form || form.adapterType !== "cloudflare") return "";
    const acc = form.accountId.trim() || "{account_id}";
    return `https://api.cloudflare.com/client/v4/accounts/${acc}/ai/v1`;
  }, [form]);

  const openCreateModal = (presetCode = "cloudflare") => {
    const preset =
      presets.find((p) => p.code === presetCode) ??
      presets[presets.length - 1];
    if (!preset) return;
    setForm(buildFormFromPreset(preset));
    setInlineResult(null);
    setDialogOpen(true);
  };

  const openEditModal = (p: AiProviderItem) => {
    setForm(buildFormFromProvider(p));
    setInlineResult(null);
    setDialogOpen(true);
  };

  const handleToggleEnabled = async (provider: AiProviderItem, enabled: boolean) => {
    try {
      await updateAiProvider(accessToken, provider.id, { enabled });
      appToast.success({
        title: `${enabled ? "Đã bật" : "Đã tắt"} ${provider.name}.`,
      });
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể cập nhật trạng thái provider.",
      });
    }
  };

  const handleTestSavedProvider = async (provider: AiProviderItem) => {
    setTestingId(provider.id);
    try {
      const res = await testAiProviderConnection(accessToken, provider.id);
      if (res.ok) {
        appToast.success({ title: res.message });
      } else {
        appToast.error({ title: res.message });
      }
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Kiểm tra kết nối thất bại.",
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleInlineTest = async () => {
    if (!form || testingInline) return;
    setTestingInline(true);
    setInlineResult(null);
    try {
      const customHeaders = parseCustomHeaders(form.customHeadersText);
      const res = await testInlineAiCredential(accessToken, {
        ...(form.editingId ? { providerId: form.editingId } : {}),
        adapterType: form.adapterType,
        baseUrl:
          form.adapterType === "cloudflare"
            ? cloudflareComputedUrl
            : form.baseUrl.trim(),
        authType: form.authType,
        customHeaders,
        secret: form.initialSecret.trim() || undefined,
        accountId: form.accountId.trim() || undefined,
        modelId: form.defaultModelId.trim(),
        timeoutMs: form.timeoutMs,
      });
      setInlineResult({ ok: res.ok, message: res.message });
      if (res.ok) appToast.success({ title: res.message });
      else appToast.error({ title: res.message });
    } catch (caught) {
      const msg = (caught as ApiError).message || "Lỗi kiểm tra kết nối.";
      setInlineResult({ ok: false, message: msg });
      appToast.error({ title: msg });
    } finally {
      setTestingInline(false);
    }
  };

  const handleSave = async () => {
    if (!form || saving) return;
    setSaving(true);
    try {
      const customHeaders = parseCustomHeaders(form.customHeadersText);
      const payload: Record<string, unknown> = {
        code: form.code,
        name: form.name,
        adapterType: form.adapterType,
        baseUrl:
          form.adapterType === "cloudflare"
            ? cloudflareComputedUrl
            : form.baseUrl.trim(),
        authType: form.authType,
        customHeaders,
        defaultModelId: form.defaultModelId.trim(),
        priority: Number(form.priority) || 1,
        timeoutMs: Number(form.timeoutMs) || 12_000,
        maxRetries: Number(form.maxRetries) || 1,
        rateLimitConfig: {
          cooldown429Ms: Math.max(5, Number(form.cooldown429Sec) || 60) * 1000,
          cooldownErrorMs: 30_000,
          cooldownInvalidMs: 600_000,
        },
        billingMode: form.billingMode,
        allowPaidFallback: form.allowPaidFallback,
        enabled: form.enabled,
        providerConfig: {
          presetCode: form.presetCode,
          ...(form.accountId.trim() ? { accountId: form.accountId.trim() } : {}),
          ...(form.authHeaderName.trim()
            ? { authHeaderName: form.authHeaderName.trim() }
            : {}),
          ...(form.authPrefix.trim()
            ? { authPrefix: form.authPrefix.trim() }
            : {}),
        },
      };

      if (form.editingId) {
        await updateAiProvider(accessToken, form.editingId, payload);
        appToast.success({ title: `Đã cập nhật provider ${form.name}.` });
      } else {
        if (form.initialSecret.trim()) {
          payload.initialCredential = {
            label: `${form.name} Key 1`,
            secret: form.initialSecret.trim(),
            ...(form.accountId.trim()
              ? { accountId: form.accountId.trim() }
              : {}),
          };
        }
        await createAiProvider(accessToken, payload);
        appToast.success({ title: `Đã thêm AI Provider ${form.name}.` });
      }
      setDialogOpen(false);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể lưu AI Provider.",
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAiProvider(accessToken, deleteTarget.id);
      appToast.success({ title: `Đã xóa provider ${deleteTarget.name}.` });
      setDeleteTarget(null);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể xóa provider.",
      });
    }
  };

  return (
    <div className="@container/ai space-y-4">
      <SettingsSection
        title="Nhà cung cấp AI tập trung"
        description="Quản lý Google Gemini, Cloudflare Workers AI và bất kỳ provider chuẩn OpenAI-Compatible nào mà không cần sửa source code."
        actions={
          <Button type="button" size="sm" onClick={() => openCreateModal("cloudflare")}>
            <Plus className="h-3.5 w-3.5" />
            Thêm Provider
          </Button>
        }
        contentClassName="pt-4 pb-4 space-y-3"
      >
        <div className="grid gap-3 @xl/ai:grid-cols-2">
          {providers.map((p) => {
            const isTesting = testingId === p.id;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className="text-[10.5px] font-semibold tabular-nums">
                          #{p.priority}
                        </Badge>
                        <h3 className="text-sm font-semibold text-foreground truncate">
                          {p.name}
                        </h3>
                        <Badge variant="outline" className="text-[10px]">
                          {p.adapterType === "gemini"
                            ? "Gemini Native"
                            : p.adapterType === "cloudflare"
                              ? "Cloudflare Workers AI"
                              : "OpenAI-Compatible"}
                        </Badge>
                        {p.billingMode === "paid" ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                          >
                            Trả phí
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/35 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                          >
                            {p.billingMode === "free" ? "Free Tier" : "Free / Paid"}
                          </Badge>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground break-all">
                        {p.effectiveBaseUrl || p.baseUrl}
                      </p>
                    </div>

                    <Switch
                      aria-label={`Bật/tắt ${p.name}`}
                      checked={p.enabled}
                      onCheckedChange={(checked) => void handleToggleEnabled(p, checked)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/35 p-2.5 text-xs min-[420px]:grid-cols-2">
                    <div className="min-w-0">
                      <span className="text-muted-foreground">Model mặc định:</span>{" "}
                      <code className="block truncate font-mono font-medium text-foreground" title={p.defaultModelId}>
                        {p.defaultModelId}
                      </code>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-muted-foreground">Credentials:</span>{" "}
                      <button
                        type="button"
                        onClick={() => onOpenCredentialsForProvider(p.id)}
                        className="font-semibold text-primary hover:underline"
                      >
                        {p.enabledCredentialCount ?? 0}/{p.credentialCount ?? 0} đang bật
                      </button>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-muted-foreground">Timeout / Retries:</span>{" "}
                      <span className="font-medium text-foreground">
                        {p.timeoutMs}ms · {p.maxRetries}x
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Kiểm tra cuối:</span>{" "}
                      <span
                        className={
                          p.lastTestStatus === "OK"
                            ? "font-medium text-emerald-600 dark:text-emerald-400"
                            : p.lastTestStatus
                              ? "font-medium text-destructive"
                              : "text-muted-foreground"
                        }
                      >
                        {p.lastTestStatus || "Chưa test"}
                      </span>
                    </div>
                  </div>

                  {p.lastTestMessage ? (
                    <p
                      className="truncate text-[11px] text-muted-foreground"
                      title={p.lastTestMessage}
                    >
                      {p.lastTestMessage}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    disabled={isTesting}
                    onClick={() => void handleTestSavedProvider(p)}
                  >
                    {isTesting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FlaskConical className="h-3.5 w-3.5" />
                    )}
                    Test Connection
                  </Button>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => onOpenCredentialsForProvider(p.id)}
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      API Keys
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs"
                      onClick={() => openEditModal(p)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Xóa ${p.name}`}
                      disabled={providers.length <= 1}
                      onClick={() => setDeleteTarget(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </SettingsSection>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              {form?.editingId ? `Cập nhật ${form.name}` : "Thêm AI Provider mới"}
            </DialogTitle>
            <DialogDescription>
              Trường cấu hình tự động thay đổi theo loại Adapter. Không cần sửa source code cho các nhà cung cấp chuẩn OpenAI-Compatible.
            </DialogDescription>
          </DialogHeader>

          {form ? (
            <div className="space-y-4 py-1">
              {!form.editingId ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">Mẫu cấu hình nhanh (Preset)</label>
                  <div className="flex flex-wrap gap-1.5">
                    {presets.map((preset) => (
                      <Button
                        key={preset.code}
                        type="button"
                        size="sm"
                        variant={form.presetCode === preset.code ? "default" : "outline"}
                        className="h-7 px-2.5 text-xs"
                        onClick={() => {
                          setForm(buildFormFromPreset(preset));
                          setInlineResult(null);
                        }}
                      >
                        {preset.name}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs">Provider Name</label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="VD: Cloudflare Workers AI"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Adapter Type</label>
                  <Select
                    disabled={Boolean(form.editingId)}
                    value={form.adapterType}
                    onValueChange={(val: AiAdapterType) =>
                      setForm({
                        ...form,
                        adapterType: val,
                        authType:
                          val === "gemini"
                            ? "api_key"
                            : val === "cloudflare"
                              ? "bearer"
                              : form.authType,
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gemini">Google Gemini</SelectItem>
                      <SelectItem value="cloudflare">Cloudflare Workers AI</SelectItem>
                      <SelectItem value="openai_compatible">
                        OpenAI-Compatible (OpenAI / DeepSeek / OpenRouter / Groq / Ollama / Custom)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {form.adapterType === "cloudflare" ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3">
                  <div className="space-y-1">
                    <label className="block text-xs">
                      Account ID mặc định (tùy chọn — mỗi Credential vẫn có thể gắn Account ID riêng)
                    </label>
                    <Input
                      value={form.accountId}
                      onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                      placeholder="VD: 8f2a9c1e... (32 ký tự Cloudflare Account ID)"
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-muted-foreground">
                      Base URL tự động tạo từ Account ID
                    </label>
                    <Input
                      readOnly
                      value={cloudflareComputedUrl}
                      className="bg-muted/60 font-mono text-xs text-muted-foreground"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Endpoint: <code>POST /chat/completions</code> · Auth:{" "}
                      <code>Authorization: Bearer &#123;api_token&#125;</code>
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-xs">Base URL</label>
                    <Input
                      value={form.baseUrl}
                      onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                      placeholder="https://api.openai.com/v1"
                      className="font-mono text-xs"
                    />
                  </div>
                  {form.adapterType === "openai_compatible" ? (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs">Authentication Type</label>
                        <Select
                          value={form.authType}
                          onValueChange={(val: AiAuthType) =>
                            setForm({ ...form, authType: val })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bearer">Bearer Token</SelectItem>
                            <SelectItem value="api_key">API Key Header</SelectItem>
                            <SelectItem value="custom_header">Custom Header</SelectItem>
                            <SelectItem value="none">Không cần Auth (Local)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs">Custom Headers (mỗi dòng 1 cặp Key: Value)</label>
                        <Input
                          value={form.customHeadersText}
                          onChange={(e) =>
                            setForm({ ...form, customHeadersText: e.target.value })
                          }
                          placeholder="HTTP-Referer: https://pera.vn"
                          className="font-mono text-xs"
                        />
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs">Default Model ID</label>
                  <Input
                    value={form.defaultModelId}
                    onChange={(e) =>
                      setForm({ ...form, defaultModelId: e.target.value })
                    }
                    placeholder={
                      form.adapterType === "cloudflare"
                        ? "@cf/openai/gpt-oss-20b"
                        : "gemini-3.5-flash-lite"
                    }
                    className="font-mono text-xs"
                  />
                  {form.adapterType === "cloudflare" ? (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {[
                        "@cf/openai/gpt-oss-20b",
                        "@cf/openai/gpt-oss-120b",
                        "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                      ].map((mId) => (
                        <button
                          key={mId}
                          type="button"
                          onClick={() => setForm({ ...form, defaultModelId: mId })}
                          className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] hover:bg-muted"
                        >
                          {mId}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {!form.editingId && form.authType !== "none" ? (
                  <div className="space-y-1">
                    <label className="block text-xs">
                      {form.adapterType === "cloudflare"
                        ? "API Token đầu tiên (tùy chọn)"
                        : "API Key đầu tiên (tùy chọn)"}
                    </label>
                    <Input
                      type="password"
                      autoComplete="off"
                      value={form.initialSecret}
                      onChange={(e) =>
                        setForm({ ...form, initialSecret: e.target.value })
                      }
                      placeholder="Có thể dán ngay hoặc thêm ở tab API Keys"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="block text-xs">Loại chi phí & Guard</label>
                    <Select
                      value={form.billingMode}
                      onValueChange={(val: AiBillingMode) =>
                        setForm({ ...form, billingMode: val })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="free">Miễn phí / Free Tier</SelectItem>
                        <SelectItem value="mixed">Hỗn hợp (Free & Paid)</SelectItem>
                        <SelectItem value="paid">Trả phí (Paid)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="block text-xs">Priority</label>
                  <Input
                    type="number"
                    min={1}
                    value={form.priority}
                    onChange={(e) =>
                      setForm({ ...form, priority: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Timeout (ms)</label>
                  <Input
                    type="number"
                    min={2000}
                    max={60000}
                    step={500}
                    value={form.timeoutMs}
                    onChange={(e) =>
                      setForm({ ...form, timeoutMs: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Max Retries</label>
                  <Input
                    type="number"
                    min={0}
                    max={5}
                    value={form.maxRetries}
                    onChange={(e) =>
                      setForm({ ...form, maxRetries: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Cooldown 429 (s)</label>
                  <Input
                    type="number"
                    min={5}
                    value={form.cooldown429Sec}
                    onChange={(e) =>
                      setForm({ ...form, cooldown429Sec: Number(e.target.value) })
                    }
                  />
                </div>
              </div>

              {inlineResult ? (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                    inlineResult.ok
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-destructive/35 bg-destructive/10 text-destructive"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{inlineResult.message}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              disabled={testingInline || saving}
              onClick={() => void handleInlineTest()}
            >
              {testingInline ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              Test Connection
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Hủy
              </Button>
              <Button type="button" disabled={saving} onClick={() => void handleSave()}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {form?.editingId ? "Lưu cập nhật" : "Tạo Provider"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-destructive">
              Xóa AI Provider {deleteTarget?.name}?
            </DialogTitle>
            <DialogDescription>
              Toàn bộ Credential và Model gắn với nhà cung cấp này sẽ bị xóa, đồng thời các rule đang dùng sẽ tự động chuyển sang provider còn lại.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              Hủy
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()}>
              Xóa Provider
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
