"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ApiError } from "@/services/api-client";
import {
  InputGroupSuffix,
  SettingsField,
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import {
  getAiConfigDashboard,
  previewAiRoutingRule,
  updateAiRoutingRule,
  type AiRoutingRuleItem,
  type PreviewRoutingResponse,
} from "../services/ai-config-api";

interface PromptDraftState {
  systemPrompt: string;
  defaultSystemPrompt: string;
  temperature: number;
  maxOutputChars: number;
  maxOutputTokens: number;
  model: string;
  timeoutMs: number;
}

function toPromptDraft(rule: AiRoutingRuleItem): PromptDraftState {
  const defaultSystemPrompt = rule.defaultSystemPrompt || rule.systemPrompt || "";
  return {
    systemPrompt: rule.systemPrompt || defaultSystemPrompt,
    defaultSystemPrompt,
    temperature:
      typeof rule.temperature === "number" && Number.isFinite(rule.temperature)
        ? rule.temperature
        : 0.3,
    maxOutputChars:
      typeof rule.maxOutputChars === "number" && Number.isFinite(rule.maxOutputChars)
        ? rule.maxOutputChars
        : 420,
    maxOutputTokens:
      typeof rule.maxTokens === "number" && Number.isFinite(rule.maxTokens)
        ? rule.maxTokens
        : 512,
    model: rule.primaryModelId || "",
    timeoutMs: Number(rule.timeoutMs) || 12000,
  };
}

function serializePromptComparable(state: PromptDraftState | null): string {
  if (!state) return "";
  return JSON.stringify({
    systemPrompt: state.systemPrompt.trim(),
    temperature: state.temperature,
    maxOutputChars: state.maxOutputChars,
    maxOutputTokens: state.maxOutputTokens,
  });
}

export function AiPromptSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const locale = useLocale();
  const intlLocale = locale === "en" ? "en-US" : "vi-VN";
  const { accessToken } = useAuth();
  const saveLock = useRef(false);

  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<PromptDraftState | null>(null);
  const [saved, setSaved] = useState<PromptDraftState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewResult, setPreviewResult] =
    useState<PreviewRoutingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isDirty = useMemo(
    () =>
      value !== null &&
      saved !== null &&
      serializePromptComparable(value) !== serializePromptComparable(saved),
    [value, saved],
  );

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getAiConfigDashboard(accessToken)
      .then((dashboard) => {
        if (cancelled) return;
        const rule =
          dashboard.routingRules.find(
            (r) => r.taskKey === "loan_recommendation",
          ) ?? dashboard.routingRules[0];
        if (!rule) {
          setError(t("aiPrompt.loadError"));
          return;
        }
        const loaded = toPromptDraft(rule);
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) {
          setError(caught.message || t("aiPrompt.loadError"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const promptError = useMemo(() => {
    if (!value) return null;
    const len = value.systemPrompt.trim().length;
    if (len < 10 || len > 3000) {
      return t("aiPrompt.validation.promptLength");
    }
    return null;
  }, [value, t]);

  const temperatureError = useMemo(() => {
    if (!value) return null;
    if (
      !Number.isFinite(value.temperature) ||
      value.temperature < 0 ||
      value.temperature > 1
    ) {
      return t("aiPrompt.validation.temperatureRange");
    }
    return null;
  }, [value, t]);

  const maxCharsError = useMemo(() => {
    if (!value) return null;
    if (
      !Number.isInteger(value.maxOutputChars) ||
      value.maxOutputChars < 100 ||
      value.maxOutputChars > 1000
    ) {
      return t("aiPrompt.validation.maxCharsRange");
    }
    return null;
  }, [value, t]);

  const maxTokensError = useMemo(() => {
    if (!value) return null;
    if (
      !Number.isInteger(value.maxOutputTokens) ||
      value.maxOutputTokens < 128 ||
      value.maxOutputTokens > 2048
    ) {
      return t("aiPrompt.validation.maxTokensRange");
    }
    return null;
  }, [value, t]);

  const firstValidationError =
    promptError || temperatureError || maxCharsError || maxTokensError;

  const isCustomPrompt = useMemo(() => {
    if (!value) return false;
    return value.systemPrompt.trim() !== value.defaultSystemPrompt.trim();
  }, [value]);

  const handleRestoreDefaults = () => {
    setValue((current) =>
      current
        ? {
            ...current,
            systemPrompt: current.defaultSystemPrompt,
            temperature: 0.3,
            maxOutputChars: 420,
            maxOutputTokens: 512,
          }
        : current,
    );
    setError(null);
  };

  const handlePreview = async () => {
    if (!accessToken || !value || isPreviewing || firstValidationError) return;
    setIsPreviewing(true);
    try {
      const response = await previewAiRoutingRule(
        accessToken,
        "loan_recommendation",
        {
          timeoutMs: value.timeoutMs,
          systemPrompt: value.systemPrompt.trim(),
          temperature: value.temperature,
          maxTokens: value.maxOutputTokens,
        },
      );
      setPreviewResult(response);
      if (response.ok) {
        appToast.success({
          title: t("aiPrompt.testSuccess", {
            provider: response.providerName || "AI",
            model: response.modelId,
          }),
        });
      } else {
        appToast.error({
          title: response.message || t("aiPrompt.testError"),
        });
      }
    } catch (caught) {
      appToast.error({
        title: (caught as ApiError).message || t("aiPrompt.testError"),
      });
    } finally {
      setIsPreviewing(false);
    }
  };

  const save = async () => {
    if (
      !accessToken ||
      !value ||
      !saved ||
      saveLock.current ||
      firstValidationError
    ) {
      return;
    }
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const updatedRule = await updateAiRoutingRule(
        accessToken,
        "loan_recommendation",
        {
          systemPrompt: value.systemPrompt.trim(),
          temperature: value.temperature,
          maxOutputChars: value.maxOutputChars,
          maxTokens: value.maxOutputTokens,
        },
      );
      const updated = toPromptDraft(updatedRule);
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("aiPrompt.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("aiPrompt.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  if (!value) {
    if (error) {
      return (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("aiPrompt.title")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t("aiPrompt.retry")}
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
          <AlertTitle>{t("aiPrompt.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("aiPrompt.title")}
        description={t("aiPrompt.description")}
        contentClassName="pt-4 pb-4"
        badge={
          <Badge
            variant="outline"
            className={
              isCustomPrompt
                ? "border-primary/35 bg-primary/10 text-primary"
                : "text-muted-foreground"
            }
          >
            {isCustomPrompt
              ? t("aiPrompt.customized")
              : t("aiPrompt.defaultBadge")}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving || isPreviewing}
              onClick={handleRestoreDefaults}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t("aiPrompt.restoreDefaults")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSaving || isPreviewing || Boolean(firstValidationError)}
              onClick={() => void handlePreview()}
            >
              {isPreviewing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {isPreviewing
                ? t("aiPrompt.testingSample")
                : t("aiPrompt.testSample")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <SettingsField
              htmlFor="gemini-temperature"
              label={t("aiPrompt.fields.temperatureLabel")}
              description={t("aiPrompt.fields.temperatureDescription")}
              error={temperatureError}
            >
              <Input
                id="gemini-temperature"
                type="number"
                min={0}
                max={1}
                step={0.1}
                className="text-right tabular-nums"
                disabled={isSaving}
                value={value.temperature}
                onChange={(event) => {
                  setValue((current) =>
                    current
                      ? { ...current, temperature: Number(event.target.value) }
                      : current,
                  );
                  setError(null);
                }}
              />
            </SettingsField>

            <SettingsField
              htmlFor="gemini-max-chars"
              label={t("aiPrompt.fields.maxCharsLabel")}
              description={t("aiPrompt.fields.maxCharsDescription")}
              error={maxCharsError}
            >
              <InputGroupSuffix
                suffix={t("aiPrompt.fields.maxCharsSuffix")}
                invalid={Boolean(maxCharsError)}
              >
                <Input
                  id="gemini-max-chars"
                  type="number"
                  min={100}
                  max={1000}
                  step={20}
                  className="text-right tabular-nums"
                  disabled={isSaving}
                  value={value.maxOutputChars}
                  onChange={(event) => {
                    setValue((current) =>
                      current
                        ? { ...current, maxOutputChars: Number(event.target.value) }
                        : current,
                    );
                    setError(null);
                  }}
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="gemini-max-tokens"
              label={t("aiPrompt.fields.maxTokensLabel")}
              description={t("aiPrompt.fields.maxTokensDescription")}
              error={maxTokensError}
            >
              <InputGroupSuffix
                suffix={t("aiPrompt.fields.maxTokensSuffix")}
                invalid={Boolean(maxTokensError)}
              >
                <Input
                  id="gemini-max-tokens"
                  type="number"
                  min={128}
                  max={2048}
                  step={64}
                  className="text-right tabular-nums"
                  disabled={isSaving}
                  value={value.maxOutputTokens}
                  onChange={(event) => {
                    setValue((current) =>
                      current
                        ? { ...current, maxOutputTokens: Number(event.target.value) }
                        : current,
                    );
                    setError(null);
                  }}
                />
              </InputGroupSuffix>
            </SettingsField>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="gemini-system-prompt"
                className="text-sm font-medium text-foreground"
              >
                {t("aiPrompt.fields.systemPromptLabel")}
              </label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("aiPrompt.fields.systemPromptCount", {
                  count: value.systemPrompt.trim().length.toLocaleString(intlLocale),
                })}
              </span>
            </div>
            <textarea
              id="gemini-system-prompt"
              rows={7}
              disabled={isSaving}
              value={value.systemPrompt}
              onChange={(event) => {
                setValue((current) =>
                  current ? { ...current, systemPrompt: event.target.value } : current,
                );
                setError(null);
              }}
              placeholder={t("aiPrompt.fields.systemPromptPlaceholder")}
              className={cn(
                "w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-6 text-foreground shadow-2xs transition-[color,box-shadow]",
                "placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                "disabled:cursor-not-allowed disabled:opacity-50",
                promptError && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20",
              )}
            />
            {promptError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {promptError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t("aiPrompt.fields.systemPromptHelp")}
              </p>
            )}
          </div>
        </div>
      </SettingsSection>

      <SettingsSection
        title={t("aiPrompt.preview.title")}
        description={t("aiPrompt.preview.description")}
        contentClassName="pt-3 pb-3"
      >
        {previewResult ? (
          previewResult.ok && previewResult.text ? (
            <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <p className="text-sm leading-6 text-foreground">
                {previewResult.text}
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-700 dark:text-emerald-400">
                <span className="inline-flex items-center gap-1 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {previewResult.providerName || "AI"}
                  {previewResult.credentialLabel
                    ? ` · ${previewResult.credentialLabel}`
                    : ""}
                </span>
                <span>
                  {t("aiPrompt.preview.modelLabel", {
                    model: previewResult.modelId,
                  })}
                </span>
                <span>
                  {t("aiPrompt.preview.latencyMs", {
                    ms: previewResult.latencyMs,
                  })}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              {previewResult.message}
            </div>
          )
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("aiPrompt.preview.emptyPrefix")}{" "}
            <strong>{t("aiPrompt.testSample")}</strong>{" "}
            {t("aiPrompt.preview.emptySuffix")}
          </p>
        )}
      </SettingsSection>

      {isDirty ? (
        <SettingsSaveBar
          onSave={() => void save()}
          onDiscard={() => {
            setValue(saved);
            setError(null);
          }}
          isSaving={isSaving}
          disabled={Boolean(firstValidationError)}
          validationMessage={firstValidationError}
        />
      ) : null}
    </div>
  );
}
