"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Loader2,
  Play,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
} from "lucide-react";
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
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSection } from "../../components/settings-primitives";
import {
  previewAiRoutingRule,
  updateAiRoutingRule,
  type AiCredentialRotationStrategy,
  type AiModelItem,
  type AiProviderItem,
  type AiRoutingRuleItem,
  type AiTaskKey,
  type PreviewRoutingResponse,
} from "../../services/ai-config-api";

export function AiRoutingTab({
  accessToken,
  providers,
  models,
  routingRules,
  onReload,
}: {
  accessToken: string;
  providers: AiProviderItem[];
  models: AiModelItem[];
  routingRules: AiRoutingRuleItem[];
  onReload: () => Promise<void>;
}) {
  const [selectedTask, setSelectedTask] = useState<AiTaskKey>("loan_recommendation");
  const rule = useMemo(
    () =>
      routingRules.find((r) => r.taskKey === selectedTask) ?? routingRules[0],
    [routingRules, selectedTask],
  );

  const [editedDraft, setEditedDraft] = useState<AiRoutingRuleItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] =
    useState<PreviewRoutingResponse | null>(null);
  const [newFallbackProviderId, setNewFallbackProviderId] = useState(
    providers[1]?.id ?? providers[0]?.id ?? "",
  );
  const [newFallbackModelId, setNewFallbackModelId] = useState("");

  const draft =
    editedDraft && editedDraft.taskKey === rule?.taskKey
      ? editedDraft
      : (rule ?? null);
  const setDraft = (next: AiRoutingRuleItem) => setEditedDraft(next);

  const providerMap = useMemo(
    () => new Map(providers.map((p) => [p.id, p])),
    [providers],
  );

  const modelsForProvider = (providerId: string) =>
    models.filter((m) => m.providerId === providerId && m.enabled);

  const handleSave = async () => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      await updateAiRoutingRule(accessToken, draft.taskKey, {
        enabled: draft.enabled,
        primaryProviderId: draft.primaryProviderId,
        primaryModelId: draft.primaryModelId,
        fallbackTargets: draft.fallbackTargets,
        rotationStrategy: draft.rotationStrategy,
        temperature: Number(draft.temperature),
        maxTokens: Number(draft.maxTokens),
        maxOutputChars: Number(draft.maxOutputChars),
        timeoutMs: Number(draft.timeoutMs),
        maxRetries: Number(draft.maxRetries),
        allowPaidFallback: draft.allowPaidFallback,
        systemPrompt: draft.systemPrompt,
        requiredCapabilities: draft.requiredCapabilities,
      });
      appToast.success({ title: `Đã lưu định tuyến cho "${draft.label}".` });
      setEditedDraft(null);
      await onReload();
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể lưu cấu hình định tuyến.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    if (!draft || previewing) return;
    setPreviewing(true);
    try {
      const res = await previewAiRoutingRule(accessToken, draft.taskKey, {
        systemPrompt: draft.systemPrompt,
        temperature: Number(draft.temperature),
        maxTokens: Number(draft.maxTokens),
        timeoutMs: Number(draft.timeoutMs),
      });
      setPreviewResult(res);
      if (res.ok) {
        appToast.success({
          title: `Chạy thử thành công qua ${res.providerName} (${res.modelId}).`,
        });
      } else {
        appToast.error({ title: res.message || "Chạy thử thất bại." });
      }
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || "Không thể chạy thử routing.",
      });
    } finally {
      setPreviewing(false);
    }
  };

  if (!draft) return null;

  const primaryModels = modelsForProvider(draft.primaryProviderId);
  const fallbackCandidateModels = modelsForProvider(newFallbackProviderId);
  const effectiveNewFallbackModel =
    newFallbackModelId ||
    fallbackCandidateModels[0]?.modelId ||
    providerMap.get(newFallbackProviderId)?.defaultModelId ||
    "";

  return (
    <div className="@container/ai space-y-4">
      <SettingsSection
        title="Định tuyến & Fallback theo Nghiệp vụ"
        description="Chọn Provider chính, chuỗi dự phòng (Fallback Chain) và chiến lược xoay vòng Credential mà không cần sửa business code."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={previewing}
              onClick={() => void handlePreview()}
            >
              {previewing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Chạy thử Chain
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Lưu Định tuyến
            </Button>
          </div>
        }
        contentClassName="pt-4 pb-4 space-y-5"
      >
        {/* Task Switcher */}
        <div className="flex flex-wrap gap-2">
          {routingRules.map((item) => (
            <Button
              key={item.taskKey}
              type="button"
              size="sm"
              variant={item.taskKey === selectedTask ? "default" : "outline"}
              className="h-8 text-xs"
              onClick={() => {
                setSelectedTask(item.taskKey);
                setEditedDraft(null);
                setPreviewResult(null);
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>

        {/* Visual Chain Banner */}
        <div className="rounded-xl border border-border bg-muted/25 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">{draft.label}</p>
              <p className="text-[11px] text-muted-foreground">{draft.description}</p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium">
              <span>Kích hoạt nghiệp vụ</span>
              <Switch
                checked={draft.enabled}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, enabled: checked })
                }
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
            <Badge className="gap-1">
              1. Primary: {providerMap.get(draft.primaryProviderId)?.name ?? draft.primaryProviderId}{" "}
              ({draft.primaryModelId})
            </Badge>
            {draft.fallbackTargets.map((fb, idx) => (
              <span key={`${fb.providerId}::${fb.modelId}::${idx}`} className="inline-flex items-center gap-1.5">
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                <Badge variant="outline">
                  {idx + 2}. {providerMap.get(fb.providerId)?.name ?? fb.providerId} ({fb.modelId})
                </Badge>
              </span>
            ))}
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
            <Badge variant="secondary">Normalized Error</Badge>
          </div>
        </div>

        {/* Primary & Rotation */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-1">
            <label className="block text-xs">Primary Provider</label>
            <Select
              value={draft.primaryProviderId}
              onValueChange={(providerId) => {
                const prov = providerMap.get(providerId);
                setDraft({
                  ...draft,
                  primaryProviderId: providerId,
                  primaryModelId:
                    prov?.defaultModelId ||
                    modelsForProvider(providerId)[0]?.modelId ||
                    "",
                });
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} {!p.enabled ? "(Đang tắt)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs">Primary Model</label>
            {primaryModels.length > 0 ? (
              <Select
                value={draft.primaryModelId}
                onValueChange={(modelId) =>
                  setDraft({ ...draft, primaryModelId: modelId })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {primaryModels.map((m) => (
                    <SelectItem key={m.modelId} value={m.modelId}>
                      {m.name} ({m.modelId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={draft.primaryModelId}
                onChange={(e) =>
                  setDraft({ ...draft, primaryModelId: e.target.value })
                }
                className="font-mono text-xs"
              />
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-xs">Chiến lược xoay vòng Credential</label>
            <Select
              value={draft.rotationStrategy}
              onValueChange={(val: AiCredentialRotationStrategy) =>
                setDraft({ ...draft, rotationStrategy: val })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="priority">Priority Based (Theo thứ tự ưu tiên)</SelectItem>
                <SelectItem value="round_robin">Round Robin (Xoay vòng đều)</SelectItem>
                <SelectItem value="healthy_first">Healthy First (Ưu tiên key ít lỗi)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Fallback Targets Builder */}
        <div className="space-y-2.5 rounded-xl border border-border p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold">
              Chuỗi Fallback (khi Primary hết quota / lỗi)
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
              <span>Cho phép fallback sang provider trả phí</span>
              <Switch
                checked={draft.allowPaidFallback}
                onCheckedChange={(checked) =>
                  setDraft({ ...draft, allowPaidFallback: checked })
                }
              />
            </label>
          </div>

          {draft.fallbackTargets.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Chưa cấu hình fallback target nào.
            </p>
          ) : (
            <div className="divide-y divide-border/70 rounded-lg border border-border bg-card">
              {draft.fallbackTargets.map((target, idx) => (
                <div
                  key={`${target.providerId}::${target.modelId}::${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="tabular-nums">
                      Fallback #{idx + 1}
                    </Badge>
                    <span className="font-medium text-foreground">
                      {providerMap.get(target.providerId)?.name ?? target.providerId}
                    </span>
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                      {target.modelId}
                    </code>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...draft.fallbackTargets];
                        const [m] = next.splice(idx, 1);
                        next.splice(idx - 1, 0, m);
                        setDraft({ ...draft, fallbackTargets: next });
                      }}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      disabled={idx === draft.fallbackTargets.length - 1}
                      onClick={() => {
                        const next = [...draft.fallbackTargets];
                        const [m] = next.splice(idx, 1);
                        next.splice(idx + 1, 0, m);
                        setDraft({ ...draft, fallbackTargets: next });
                      }}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          fallbackTargets: draft.fallbackTargets.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2 pt-1">
            <div className="w-full min-w-0 space-y-1 @md/ai:min-w-[180px] @md/ai:flex-1">
              <label className="block text-[11px] text-muted-foreground">Thêm Provider Fallback</label>
              <Select
                value={newFallbackProviderId}
                onValueChange={(val) => {
                  setNewFallbackProviderId(val);
                  setNewFallbackModelId("");
                }}
              >
                <SelectTrigger className="h-8 text-xs">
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
            <div className="w-full min-w-0 space-y-1 @md/ai:min-w-[210px] @md/ai:flex-1">
              <label className="block text-[11px] text-muted-foreground">Model Fallback</label>
              {fallbackCandidateModels.length > 0 ? (
                <Select
                  value={effectiveNewFallbackModel}
                  onValueChange={setNewFallbackModelId}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fallbackCandidateModels.map((m) => (
                      <SelectItem key={m.modelId} value={m.modelId}>
                        {m.name} ({m.modelId})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  className="h-8 font-mono text-xs"
                  value={newFallbackModelId}
                  onChange={(e) => setNewFallbackModelId(e.target.value)}
                  placeholder="Model ID..."
                />
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              disabled={!newFallbackProviderId || !effectiveNewFallbackModel}
              onClick={() =>
                setDraft({
                  ...draft,
                  fallbackTargets: [
                    ...draft.fallbackTargets,
                    {
                      providerId: newFallbackProviderId,
                      modelId: effectiveNewFallbackModel,
                    },
                  ],
                })
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm Fallback
            </Button>
          </div>
        </div>

        {/* Parameters & Prompt */}
        <div className="grid grid-cols-2 gap-3 @lg/ai:grid-cols-3 @3xl/ai:grid-cols-5">
          <div className="space-y-1">
            <label className="block text-xs">Temperature</label>
            <Input
              type="number"
              step={0.05}
              min={0}
              max={2}
              value={draft.temperature}
              onChange={(e) =>
                setDraft({ ...draft, temperature: Number(e.target.value) })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs">Max Tokens</label>
            <Input
              type="number"
              min={64}
              max={16384}
              value={draft.maxTokens}
              onChange={(e) =>
                setDraft({ ...draft, maxTokens: Number(e.target.value) })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs">Max Chars</label>
            <Input
              type="number"
              min={100}
              max={4000}
              value={draft.maxOutputChars}
              onChange={(e) =>
                setDraft({ ...draft, maxOutputChars: Number(e.target.value) })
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
              value={draft.timeoutMs}
              onChange={(e) =>
                setDraft({ ...draft, timeoutMs: Number(e.target.value) })
              }
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs">Max Retries</label>
            <Input
              type="number"
              min={0}
              max={5}
              value={draft.maxRetries}
              onChange={(e) =>
                setDraft({ ...draft, maxRetries: Number(e.target.value) })
              }
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium">System Prompt áp dụng cho nghiệp vụ</label>
          <textarea
            rows={5}
            value={draft.systemPrompt}
            onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {previewResult ? (
          <div
            className={`rounded-lg border p-3 text-xs space-y-1 ${
              previewResult.ok
                ? "border-emerald-500/35 bg-emerald-500/10"
                : "border-destructive/35 bg-destructive/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span>
                {previewResult.ok
                  ? `Thực thi qua ${previewResult.providerName} · ${previewResult.modelId}`
                  : `Thất bại trên ${previewResult.providerName || "Chain"}`}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {previewResult.latencyMs}ms
                {previewResult.usage?.totalTokens
                  ? ` · ${previewResult.usage.totalTokens} tokens`
                  : ""}
              </span>
            </div>
            <p className="text-foreground">
              {previewResult.text || previewResult.message}
            </p>
          </div>
        ) : null}
      </SettingsSection>
    </div>
  );
}
