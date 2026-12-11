"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("settings.aiCenter.providers");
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
        title: enabled
          ? t("toasts.enabled", { name: provider.name })
          : t("toasts.disabled", { name: provider.name }),
      });
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || t("toasts.toggleError"),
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
        title: (caught as ApiError).message || t("toasts.testFailed"),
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
      const msg = (caught as ApiError).message || t("toasts.testFailed");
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
        appToast.success({ title: t("toasts.updated", { name: form.name }) });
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
        appToast.success({ title: t("toasts.created", { name: form.name }) });
      }
      setDialogOpen(false);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || t("toasts.saveError"),
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAiProvider(accessToken, deleteTarget.id);
      appToast.success({
        title: t("toasts.deleted", { name: deleteTarget.name }),
      });
      setDeleteTarget(null);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || t("toasts.deleteError"),
      });
    }
  };

  return (
    <div className="@container/ai space-y-4">
      <SettingsSection
        title={t("sectionTitle")}
        description={t("sectionDescription")}
        actions={
          <Button type="button" size="sm" onClick={() => openCreateModal("cloudflare")}>
            <Plus className="h-3.5 w-3.5" />
            {t("addButton")}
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
                            ? t("adapterGemini")
                            : p.adapterType === "cloudflare"
                              ? t("adapterCloudflare")
                              : t("adapterOpenAi")}
                        </Badge>
                        {p.billingMode === "paid" ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                          >
                            {t("billingPaid")}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/35 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                          >
                            {p.billingMode === "free" ? t("billingFree") : t("billingMixed")}
                          </Badge>
                        )}
                      </div>
                      <p className="font-mono text-[11px] text-muted-foreground break-all">
                        {p.effectiveBaseUrl || p.baseUrl}
                      </p>
                    </div>

                    <Switch
                      aria-label={t("toggleAria", { name: p.name })}
                      checked={p.enabled}
                      onCheckedChange={(checked) => void handleToggleEnabled(p, checked)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/35 p-2.5 text-xs min-[420px]:grid-cols-2">
                    <div className="min-w-0">
                      <span className="text-muted-foreground">{t("defaultModelLabel")}</span>{" "}
                      <code className="block truncate font-mono font-medium text-foreground" title={p.defaultModelId}>
                        {p.defaultModelId}
                      </code>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-muted-foreground">{t("credentialsLabel")}</span>{" "}
                      <button
                        type="button"
                        onClick={() => onOpenCredentialsForProvider(p.id)}
                        className="font-semibold text-primary hover:underline"
                      >
                        {t("credentialsActive", {
                          enabled: p.enabledCredentialCount ?? 0,
                          total: p.credentialCount ?? 0,
                        })}
                      </button>
                    </div>
                    <div className="tabular-nums">
                      <span className="text-muted-foreground">{t("timeoutRetriesLabel")}</span>{" "}
                      <span className="font-medium text-foreground">
                        {t("timeoutRetriesValue", {
                          timeoutMs: p.timeoutMs,
                          retries: p.maxRetries,
                        })}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">{t("lastCheckLabel")}</span>{" "}
                      <span
                        className={
                          p.lastTestStatus === "OK"
                            ? "font-medium text-emerald-600 dark:text-emerald-400"
                            : p.lastTestStatus
                              ? "font-medium text-destructive"
                              : "text-muted-foreground"
                        }
                      >
                        {p.lastTestStatus === "OK"
                          ? t("lastCheckOk")
                          : p.lastTestStatus || t("notTested")}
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
                    {t("testConnection")}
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
                      {t("apiKeys")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-xs"
                      onClick={() => openEditModal(p)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t("edit")}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={t("deleteAria", { name: p.name })}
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
              {form?.editingId
                ? t("form.editTitle", { name: form.name })
                : t("form.createTitle")}
            </DialogTitle>
            <DialogDescription>{t("form.description")}</DialogDescription>
          </DialogHeader>

          {form ? (
            <div className="space-y-4 py-1">
              {!form.editingId ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">
                    {t("form.presetLabel")}
                  </label>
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
                  <label className="block text-xs">{t("form.nameLabel")}</label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={t("form.namePlaceholder")}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">{t("form.adapterLabel")}</label>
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
                      <SelectItem value="gemini">
                        {t("form.adapterOptionGemini")}
                      </SelectItem>
                      <SelectItem value="cloudflare">
                        {t("form.adapterOptionCloudflare")}
                      </SelectItem>
                      <SelectItem value="openai_compatible">
                        {t("form.adapterOptionOpenAi")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {form.adapterType === "cloudflare" ? (
                <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-3">
                  <div className="space-y-1">
                    <label className="block text-xs">
                      {t("form.cfAccountIdLabel")}
                    </label>
                    <Input
                      value={form.accountId}
                      onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                      placeholder={t("form.cfAccountIdPlaceholder")}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-muted-foreground">
                      {t("form.cfComputedUrlLabel")}
                    </label>
                    <Input
                      readOnly
                      value={cloudflareComputedUrl}
                      className="bg-muted/60 font-mono text-xs text-muted-foreground"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      {t("form.cfEndpointNote")}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-xs">{t("form.baseUrlLabel")}</label>
                    <Input
                      value={form.baseUrl}
                      onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                      placeholder={t("form.baseUrlPlaceholder")}
                      className="font-mono text-xs"
                    />
                  </div>
                  {form.adapterType === "openai_compatible" ? (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs">
                          {t("form.authTypeLabel")}
                        </label>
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
                            <SelectItem value="bearer">{t("form.authBearer")}</SelectItem>
                            <SelectItem value="api_key">{t("form.authApiKey")}</SelectItem>
                            <SelectItem value="custom_header">
                              {t("form.authCustomHeader")}
                            </SelectItem>
                            <SelectItem value="none">{t("form.authNone")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label className="block text-xs">
                          {t("form.customHeadersLabel")}
                        </label>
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
                  <label className="block text-xs">{t("form.defaultModelLabel")}</label>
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
                        ? t("form.initialTokenLabel")
                        : t("form.initialKeyLabel")}
                    </label>
                    <Input
                      type="password"
                      autoComplete="off"
                      value={form.initialSecret}
                      onChange={(e) =>
                        setForm({ ...form, initialSecret: e.target.value })
                      }
                      placeholder={t("form.initialSecretPlaceholder")}
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="block text-xs">{t("form.billingLabel")}</label>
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
                        <SelectItem value="free">{t("form.billingOptionFree")}</SelectItem>
                        <SelectItem value="mixed">{t("form.billingOptionMixed")}</SelectItem>
                        <SelectItem value="paid">{t("form.billingOptionPaid")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <label className="block text-xs">{t("form.priorityLabel")}</label>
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
                  <label className="block text-xs">{t("form.timeoutLabel")}</label>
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
                  <label className="block text-xs">{t("form.maxRetriesLabel")}</label>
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
                  <label className="block text-xs">{t("form.cooldownLabel")}</label>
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
              {t("testConnection")}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                {t("form.cancel")}
              </Button>
              <Button type="button" disabled={saving} onClick={() => void handleSave()}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {form?.editingId ? t("form.saveUpdate") : t("form.createSubmit")}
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
              {t("deleteModal.title", { name: deleteTarget?.name ?? "" })}
            </DialogTitle>
            <DialogDescription>
              {t("deleteModal.description")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("deleteModal.cancel")}
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()}>
              {t("deleteModal.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
