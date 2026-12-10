"use client";

import { useMemo, useState } from "react";
import {
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Star,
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
  deleteAiModel,
  syncAiProviderModels,
  upsertAiModel,
  type AiModelItem,
  type AiModelType,
  type AiProviderItem,
} from "../../services/ai-config-api";

interface ModelFormState {
  id?: string;
  providerId: string;
  modelId: string;
  name: string;
  modelType: AiModelType;
  contextWindow: number;
  maxOutputTokens: number;
  defaultTemperature: number;
  streaming: boolean;
  vision: boolean;
  toolCalling: boolean;
  structuredOutput: boolean;
  enabled: boolean;
  isDefault: boolean;
  priority: number;
  billingTier: "free" | "paid";
}

export function AiModelsTab({
  accessToken,
  providers,
  models,
  onReload,
}: {
  accessToken: string;
  providers: AiProviderItem[];
  models: AiModelItem[];
  onReload: () => Promise<void>;
}) {
  const providerMap = useMemo(
    () => new Map(providers.map((p) => [p.id, p])),
    [providers],
  );
  const [filterProviderId, setFilterProviderId] = useState("ALL");
  const [syncingProviderId, setSyncingProviderId] = useState<string | null>(
    null,
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ModelFormState | null>(null);

  const filteredModels = useMemo(() => {
    if (filterProviderId === "ALL") return models;
    return models.filter((m) => m.providerId === filterProviderId);
  }, [models, filterProviderId]);

  const handleSync = async (providerId: string) => {
    setSyncingProviderId(providerId);
    try {
      const res = await syncAiProviderModels(accessToken, providerId);
      appToast.success({
        title: `Đồng bộ hoàn tất: tìm thấy ${res.discoveredCount} model (${res.inserted} model mới).`,
      });
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể đồng bộ model từ API.",
      });
    } finally {
      setSyncingProviderId(null);
    }
  };

  const openAddModal = () => {
    const providerId =
      filterProviderId !== "ALL" ? filterProviderId : providers[0]?.id ?? "";
    const prov = providerMap.get(providerId);
    setForm({
      providerId,
      modelId: "",
      name: "",
      modelType: "chat",
      contextWindow: 128_000,
      maxOutputTokens: 4_096,
      defaultTemperature: 0.3,
      streaming: true,
      vision: prov?.adapterType === "gemini",
      toolCalling: true,
      structuredOutput: true,
      enabled: true,
      isDefault: false,
      priority: 10,
      billingTier: prov?.billingMode === "paid" ? "paid" : "free",
    });
    setDialogOpen(true);
  };

  const openEditModal = (m: AiModelItem) => {
    setForm({
      id: m.id,
      providerId: m.providerId,
      modelId: m.modelId,
      name: m.name,
      modelType: m.modelType,
      contextWindow: m.contextWindow,
      maxOutputTokens: m.maxOutputTokens,
      defaultTemperature: m.defaultTemperature,
      streaming: m.capabilities.streaming,
      vision: m.capabilities.vision,
      toolCalling: m.capabilities.toolCalling,
      structuredOutput: m.capabilities.structuredOutput,
      enabled: m.enabled,
      isDefault: m.isDefault,
      priority: m.priority,
      billingTier: m.billingTier,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form || saving) return;
    setSaving(true);
    try {
      await upsertAiModel(
        accessToken,
        {
          providerId: form.providerId,
          modelId: form.modelId.trim(),
          name: form.name.trim() || form.modelId.trim(),
          modelType: form.modelType,
          contextWindow: Number(form.contextWindow) || 128_000,
          maxOutputTokens: Number(form.maxOutputTokens) || 4_096,
          defaultTemperature: Number(form.defaultTemperature) || 0.3,
          capabilities: {
            streaming: form.streaming,
            vision: form.vision,
            toolCalling: form.toolCalling,
            structuredOutput: form.structuredOutput,
          },
          enabled: form.enabled,
          isDefault: form.isDefault,
          priority: Number(form.priority) || 10,
          billingTier: form.billingTier,
        },
        form.id,
      );
      appToast.success({ title: `Đã lưu model ${form.modelId}.` });
      setDialogOpen(false);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể lưu model.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsSection
        title="Danh mục AI Models & Năng lực"
        description="Đồng bộ model tự động từ API chính thức hoặc thêm thủ công model nội bộ, cấu hình giới hạn token và capability."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {filterProviderId !== "ALL" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(syncingProviderId)}
                onClick={() => void handleSync(filterProviderId)}
              >
                {syncingProviderId === filterProviderId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Đồng bộ từ API
              </Button>
            ) : null}
            <Button type="button" size="sm" onClick={openAddModal}>
              <Plus className="h-3.5 w-3.5" />
              Thêm Model
            </Button>
          </div>
        }
        contentClassName="pt-4 pb-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={filterProviderId === "ALL" ? "default" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setFilterProviderId("ALL")}
            >
              Tất cả ({models.length})
            </Button>
            {providers.map((p) => {
              const count = models.filter((m) => m.providerId === p.id).length;
              return (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={filterProviderId === p.id ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setFilterProviderId(p.id)}
                >
                  {p.name} ({count})
                </Button>
              );
            })}
          </div>
          {filterProviderId === "ALL" && providers.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {providers.map((p) => (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-[11px]"
                  disabled={Boolean(syncingProviderId)}
                  onClick={() => void handleSync(p.id)}
                >
                  {syncingProviderId === p.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  Sync {p.code}
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[660px] text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Model & ID</th>
                <th className="px-3 py-2.5 font-medium">Provider</th>
                <th className="px-3 py-2.5 font-medium">Loại / Context</th>
                <th className="px-3 py-2.5 font-medium">Capabilities</th>
                <th className="px-3 py-2.5 font-medium">Trạng thái</th>
                <th className="px-3 py-2.5 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70 bg-card">
              {filteredModels.map((m) => {
                const prov = providerMap.get(m.providerId);
                return (
                  <tr key={m.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{m.name}</span>
                          {m.isDefault ? (
                            <Badge className="h-4 px-1.5 text-[10px]">Mặc định</Badge>
                          ) : null}
                          {m.billingTier === "paid" ? (
                            <Badge
                              variant="outline"
                              className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] text-amber-700 dark:text-amber-300"
                            >
                              Paid
                            </Badge>
                          ) : null}
                        </div>
                        <code className="block font-mono text-[11px] text-muted-foreground">
                          {m.modelId}
                        </code>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className="text-[10.5px]">
                        {prov?.name ?? m.providerId}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                      <span className="capitalize text-foreground">{m.modelType}</span> ·{" "}
                      {m.contextWindow.toLocaleString("vi-VN")} ctx · max{" "}
                      {m.maxOutputTokens.toLocaleString("vi-VN")}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {m.capabilities.streaming ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Stream
                          </Badge>
                        ) : null}
                        {m.capabilities.vision ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Vision
                          </Badge>
                        ) : null}
                        {m.capabilities.toolCalling ? (
                          <Badge variant="secondary" className="text-[10px]">
                            Tools
                          </Badge>
                        ) : null}
                        {m.capabilities.structuredOutput ? (
                          <Badge variant="secondary" className="text-[10px]">
                            JSON
                          </Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Switch
                        aria-label={`Bật/tắt model ${m.modelId}`}
                        checked={m.enabled}
                        onCheckedChange={async (checked) => {
                          await upsertAiModel(
                            accessToken,
                            {
                              providerId: m.providerId,
                              modelId: m.modelId,
                              enabled: checked,
                            },
                            m.id,
                          );
                          await onReload();
                        }}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {!m.isDefault ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Đặt làm model mặc định của provider"
                            onClick={async () => {
                              await upsertAiModel(
                                accessToken,
                                {
                                  providerId: m.providerId,
                                  modelId: m.modelId,
                                  isDefault: true,
                                },
                                m.id,
                              );
                              await onReload();
                            }}
                          >
                            <Star className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          onClick={() => openEditModal(m)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={async () => {
                            await deleteAiModel(accessToken, m.id);
                            appToast.success({ title: `Đã xóa ${m.modelId}.` });
                            await onReload();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SettingsSection>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {form?.id ? `Chỉnh sửa ${form.modelId}` : "Thêm Model thủ công"}
            </DialogTitle>
            <DialogDescription>
              Khai báo Model ID và các khả năng hỗ trợ thực tế để Router tránh fallback nhầm model thiếu năng lực.
            </DialogDescription>
          </DialogHeader>
          {form ? (
            <div className="space-y-3 py-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs">Provider</label>
                  <Select
                    disabled={Boolean(form.id)}
                    value={form.providerId}
                    onValueChange={(val) => setForm({ ...form, providerId: val })}
                  >
                    <SelectTrigger>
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
                <div className="space-y-1">
                  <label className="block text-xs">Model Type</label>
                  <Select
                    value={form.modelType}
                    onValueChange={(val: AiModelType) =>
                      setForm({ ...form, modelType: val })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="chat">Chat</SelectItem>
                      <SelectItem value="reasoning">Reasoning</SelectItem>
                      <SelectItem value="vision">Vision</SelectItem>
                      <SelectItem value="embedding">Embedding</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs">Model ID</label>
                  <Input
                    className="font-mono text-xs"
                    value={form.modelId}
                    onChange={(e) => setForm({ ...form, modelId: e.target.value })}
                    placeholder="@cf/openai/gpt-oss-120b"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Tên hiển thị</label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="OpenAI GPT-OSS 120B"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="block text-xs">Context Window</label>
                  <Input
                    type="number"
                    value={form.contextWindow}
                    onChange={(e) =>
                      setForm({ ...form, contextWindow: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Max Output Tokens</label>
                  <Input
                    type="number"
                    value={form.maxOutputTokens}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        maxOutputTokens: Number(e.target.value),
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs">Billing Tier</label>
                  <Select
                    value={form.billingTier}
                    onValueChange={(val: "free" | "paid") =>
                      setForm({ ...form, billingTier: val })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="free">Free</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs">
                {(
                  [
                    ["streaming", "Streaming"],
                    ["vision", "Vision / Image"],
                    ["toolCalling", "Tool Calling"],
                    ["structuredOutput", "Structured JSON"],
                  ] as const
                ).map(([capKey, label]) => (
                  <label key={capKey} className="flex items-center justify-between gap-2">
                    <span>{label}</span>
                    <Switch
                      checked={form[capKey]}
                      onCheckedChange={(checked) =>
                        setForm({ ...form, [capKey]: checked })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Hủy
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Lưu Model
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
