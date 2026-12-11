"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
} from "lucide-react";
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
import { TurnstileWidget } from "@/components/security/turnstile-widget";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import {
  CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY,
  CLOUDFLARE_TURNSTILE_TEST_SITE_KEY,
  getAdminTurnstileSettings,
  testAdminTurnstileSettings,
  updateAdminTurnstileSettings,
  type AdminTurnstileConfig,
  type TurnstileFailurePolicy,
  type TurnstileLanguage,
  type TurnstileSize,
  type TurnstileTestResult,
  type TurnstileTheme,
  type TurnstileWidgetMode,
} from "@/services/turnstile-api";
import {
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";

interface TurnstileDraft {
  enabled: boolean;
  siteKey: string;
  newSecretKey: string;
  widgetMode: TurnstileWidgetMode;
  theme: TurnstileTheme;
  size: TurnstileSize;
  language: TurnstileLanguage;
  failurePolicy: TurnstileFailurePolicy;
  verificationTimeoutMs: number;
  enabledActions: {
    login: boolean;
    register: boolean;
    forgotPassword: boolean;
    sendOtp: boolean;
  };
}

function toDraft(config: AdminTurnstileConfig): TurnstileDraft {
  return {
    enabled: config.enabled,
    siteKey: config.siteKey,
    newSecretKey: "",
    widgetMode: config.widgetMode,
    theme: config.theme,
    size: config.size,
    language: config.language,
    failurePolicy: config.failurePolicy ?? "fail_open_on_outage",
    verificationTimeoutMs: config.verificationTimeoutMs,
    enabledActions: { ...config.enabledActions },
  };
}

function serializeComparable(draft: TurnstileDraft | null): string {
  if (!draft) return "";
  return JSON.stringify({
    enabled: draft.enabled,
    siteKey: draft.siteKey.trim(),
    newSecretKey: draft.newSecretKey.trim(),
    widgetMode: draft.widgetMode,
    theme: draft.theme,
    size: draft.size,
    language: draft.language,
    failurePolicy: draft.failurePolicy,
    verificationTimeoutMs: draft.verificationTimeoutMs,
    enabledActions: draft.enabledActions,
  });
}

function formatDateTime(
  iso: string | null,
  locale: string,
  emptyLabel: string,
): string {
  if (!iso) return emptyLabel;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale === "en" ? "en-US" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function CloudflareTurnstileLogo() {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#F48120] to-[#FAAD3F] text-white shadow-xs"
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-current">
        <path d="M18.4 13.4c.1-.4.2-.8.2-1.2 0-2.5-2-4.5-4.5-4.5-1.8 0-3.4 1.1-4.1 2.7-.4-.2-.8-.3-1.3-.3-1.6 0-3 1.2-3.2 2.8C4 13.2 3 14.4 3 15.9 3 17.6 4.4 19 6.1 19h11.8c1.7 0 3.1-1.4 3.1-3 0-1.4-1-2.5-2.6-2.6z" />
      </svg>
    </span>
  );
}

export function TurnstileSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { accessToken } = useAuth();
  const t = useTranslations("settings.turnstile");
  const locale = useLocale();
  const saveLock = useRef(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [serverData, setServerData] = useState<AdminTurnstileConfig | null>(
    null,
  );
  const [draft, setDraft] = useState<TurnstileDraft | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<TurnstileDraft | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [showSecret, setShowSecret] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [previewResetSignal, setPreviewResetSignal] = useState(0);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<TurnstileTestResult | null>(
    null,
  );

  const isDirty = useMemo(
    () =>
      draft !== null &&
      savedSnapshot !== null &&
      serializeComparable(draft) !== serializeComparable(savedSnapshot),
    [draft, savedSnapshot],
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getAdminTurnstileSettings(accessToken)
      .then((loaded) => {
        if (cancelled) return;
        const nextDraft = toDraft(loaded);
        setServerData(loaded);
        setDraft(nextDraft);
        setSavedSnapshot(nextDraft);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) {
          setError(caught.message || t("alerts.loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, t]);

  const reload = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    try {
      const loaded = await getAdminTurnstileSettings(accessToken);
      const nextDraft = toDraft(loaded);
      setServerData(loaded);
      setDraft(nextDraft);
      setSavedSnapshot(nextDraft);
      setError(null);
    } catch (caught) {
      setError((caught as ApiError).message || t("alerts.loadError"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken, t]);

  const validationError = useMemo(() => {
    if (!draft || !serverData) return null;
    if (
      !Number.isInteger(draft.verificationTimeoutMs) ||
      draft.verificationTimeoutMs < 2_000 ||
      draft.verificationTimeoutMs > 15_000
    ) {
      return t("validation.timeoutRange");
    }
    if (draft.enabled) {
      if (!draft.siteKey.trim()) {
        return t("validation.siteKeyRequired");
      }
      if (!draft.newSecretKey.trim() && !serverData.hasSecretKey) {
        return t("validation.secretKeyRequired");
      }
    }
    return null;
  }, [draft, serverData, t]);

  const handleSave = async () => {
    if (!accessToken || !draft || saveLock.current || validationError) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const updated = await updateAdminTurnstileSettings(accessToken, {
        enabled: draft.enabled,
        siteKey: draft.siteKey.trim(),
        ...(draft.newSecretKey.trim()
          ? { secretKey: draft.newSecretKey.trim() }
          : {}),
        widgetMode: draft.widgetMode,
        theme: draft.theme,
        size: draft.size,
        language: draft.language,
        failurePolicy: draft.failurePolicy,
        verificationTimeoutMs: draft.verificationTimeoutMs,
        enabledActions: draft.enabledActions,
      });
      const nextDraft = toDraft(updated);
      setServerData(updated);
      setDraft(nextDraft);
      setSavedSnapshot(nextDraft);
      appToast.success({
        title: updated.enabled
          ? t("toasts.savedEnabled")
          : t("toasts.savedDisabled"),
      });
    } catch (caught) {
      const message = (caught as ApiError).message || t("toasts.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  const handleTestVerification = async () => {
    if (!accessToken || !draft || isTesting) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testAdminTurnstileSettings(accessToken, {
        siteKey: draft.siteKey.trim() || undefined,
        secretKey: draft.newSecretKey.trim() || undefined,
        token: previewToken || undefined,
        timeoutMs: draft.verificationTimeoutMs,
      });
      setTestResult(res);
      if (res.ok) {
        appToast.success({ title: res.message });
      } else {
        appToast.error({ title: res.message });
      }
      // Reset preview widget after consuming its single-use token
      if (previewToken) {
        setPreviewToken(null);
        setPreviewResetSignal((n) => n + 1);
      }
    } catch (caught) {
      const message = (caught as ApiError).message || t("toasts.testError");
      appToast.error({ title: message });
    } finally {
      setIsTesting(false);
    }
  };

  if (loading && !draft) {
    return <SettingsLoadingSkeleton rows={5} />;
  }

  if (!draft || !serverData) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t("alerts.loadErrorTitle")}</AlertTitle>
        <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <span>{error || t("alerts.loadError")}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void reload()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("controls.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const isDevEnvironment = serverData.environment.toLowerCase() !== "production";

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <CloudflareTurnstileLogo />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">
                {t("title")}
              </h2>
              <Badge
                variant="outline"
                className={
                  draft.enabled
                    ? "border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
                    : "text-[11px] text-muted-foreground"
                }
              >
                {draft.enabled ? t("status.enabled") : t("status.disabled")}
              </Badge>
              {serverData.isTestKeys ? (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 bg-amber-500/10 text-[10.5px] text-amber-700 dark:text-amber-300"
                >
                  {t("status.testKeys")}
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("subtitle")}{" "}
              <span className="font-medium text-foreground">
                {formatDateTime(serverData.updatedAt, locale, t("notUpdated"))}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-foreground">
            <span>{t("controls.enableLabel")}</span>
            <Switch
              aria-label={t("controls.enableAria")}
              checked={draft.enabled}
              onCheckedChange={(checked) =>
                setDraft({ ...draft, enabled: checked })
              }
            />
          </label>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void reload()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {t("controls.refresh")}
          </Button>
        </div>
      </div>

      {!draft.enabled ? (
        <Alert className="border-amber-500/35 bg-amber-500/5 text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="text-xs font-semibold">
            {t("alerts.disabledTitle")}
          </AlertTitle>
          <AlertDescription className="text-xs">
            {t("alerts.disabledDescription")}
          </AlertDescription>
        </Alert>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("alerts.errorTitle")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* Credentials Section */}
      <SettingsSection
        title={t("credentials.title")}
        description={t("credentials.description")}
        actions={
          isDevEnvironment ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft({
                  ...draft,
                  siteKey: CLOUDFLARE_TURNSTILE_TEST_SITE_KEY,
                  newSecretKey: CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY,
                });
                setShowPreview(true);
                appToast.info({
                  title: t("toasts.testKeysApplied"),
                });
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t("credentials.useTestKeys")}
            </Button>
          ) : null
        }
        contentClassName="pt-4 pb-4 space-y-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="turnstile-site-key"
              className="block text-xs font-medium text-foreground"
            >
              {t("credentials.siteKeyLabel")}
            </label>
            <Input
              id="turnstile-site-key"
              className="font-mono text-xs"
              value={draft.siteKey}
              onChange={(e) => setDraft({ ...draft, siteKey: e.target.value })}
              placeholder={t("credentials.siteKeyPlaceholder")}
            />
            <p className="text-[11px] text-muted-foreground">
              {t("credentials.siteKeyHelp")}
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="turnstile-secret-key"
                className="block text-xs font-medium text-foreground"
              >
                {t("credentials.secretKeyLabel")}
              </label>
              {serverData.hasSecretKey ? (
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                  {t("credentials.secretSaved", {
                    masked: serverData.maskedSecretKey ?? "***",
                  })}
                </code>
              ) : (
                <span className="text-[11px] text-amber-700 dark:text-amber-300">
                  {t("credentials.secretMissing")}
                </span>
              )}
            </div>
            <div className="relative flex items-center">
              <Input
                id="turnstile-secret-key"
                type={showSecret ? "text" : "password"}
                autoComplete="new-password"
                className="pr-9 font-mono text-xs"
                value={draft.newSecretKey}
                onChange={(e) =>
                  setDraft({ ...draft, newSecretKey: e.target.value })
                }
                placeholder={
                  serverData.hasSecretKey
                    ? t("credentials.secretPlaceholderKeep")
                    : t("credentials.secretPlaceholderEmpty")
                }
              />
              <button
                type="button"
                aria-label={t("credentials.secretToggleAria")}
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2.5 text-muted-foreground hover:text-foreground"
              >
                {showSecret ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t("credentials.secretHelp")}
            </p>
          </div>
        </div>
      </SettingsSection>

      {/* Widget Configuration */}
      <SettingsSection
        title={t("widget.title")}
        description={t("widget.description", {
          endpoint: "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        })}
        contentClassName="pt-4 pb-4 space-y-3"
      >
        <div className="grid gap-3 @md/settings:grid-cols-2 @3xl/settings:grid-cols-5">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {t("widget.modeLabel")}
            </label>
            <Select
              value={draft.widgetMode}
              onValueChange={(val: TurnstileWidgetMode) =>
                setDraft({ ...draft, widgetMode: val })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="managed">
                  {t("widget.modes.managed")}
                </SelectItem>
                <SelectItem value="non-interactive">
                  {t("widget.modes.nonInteractive")}
                </SelectItem>
                <SelectItem value="invisible">
                  {t("widget.modes.invisible")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {t("widget.themeLabel")}
            </label>
            <Select
              value={draft.theme}
              onValueChange={(val: TurnstileTheme) =>
                setDraft({ ...draft, theme: val })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t("widget.themes.auto")}</SelectItem>
                <SelectItem value="light">
                  {t("widget.themes.light")}
                </SelectItem>
                <SelectItem value="dark">{t("widget.themes.dark")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {t("widget.sizeLabel")}
            </label>
            <Select
              value={draft.size}
              onValueChange={(val: TurnstileSize) =>
                setDraft({ ...draft, size: val })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="flexible">
                  {t("widget.sizes.flexible")}
                </SelectItem>
                <SelectItem value="normal">
                  {t("widget.sizes.normal")}
                </SelectItem>
                <SelectItem value="compact">
                  {t("widget.sizes.compact")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {t("widget.languageLabel")}
            </label>
            <Select
              value={draft.language}
              onValueChange={(val: TurnstileLanguage) =>
                setDraft({ ...draft, language: val })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">
                  {t("widget.languages.auto")}
                </SelectItem>
                <SelectItem value="vi">{t("widget.languages.vi")}</SelectItem>
                <SelectItem value="en">{t("widget.languages.en")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-foreground">
              {t("widget.timeoutLabel")}
            </label>
            <Input
              type="number"
              min={2000}
              max={15000}
              step={500}
              value={draft.verificationTimeoutMs}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  verificationTimeoutMs: Number(e.target.value),
                })
              }
            />
          </div>
        </div>
        <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <label className="block text-xs font-medium text-foreground">
                {t("widget.failurePolicyLabel")}
              </label>
              <p className="text-[11px] text-muted-foreground">
                {t("widget.failurePolicyHelp")}
              </p>
            </div>
            <Select
              value={draft.failurePolicy}
              onValueChange={(val: TurnstileFailurePolicy) =>
                setDraft({ ...draft, failurePolicy: val })
              }
            >
              <SelectTrigger className="sm:w-72 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fail_open_on_outage">
                  {t("widget.failurePolicies.failOpenOnOutage")}
                </SelectItem>
                <SelectItem value="fail_closed">
                  {t("widget.failurePolicies.failClosed")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t("widget.modeNote")}
        </p>
      </SettingsSection>

      {/* Protected Flows */}
      <SettingsSection
        title={t("actions.title")}
        description={t("actions.description")}
        contentClassName="pt-4 pb-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              {
                key: "login",
                title: t("actions.login.title"),
                desc: t("actions.login.description"),
              },
              {
                key: "register",
                title: t("actions.register.title"),
                desc: t("actions.register.description"),
              },
              {
                key: "forgotPassword",
                title: t("actions.forgotPassword.title"),
                desc: t("actions.forgotPassword.description"),
              },
              {
                key: "sendOtp",
                title: t("actions.sendOtp.title"),
                desc: t("actions.sendOtp.description"),
              },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/20"
            >
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-foreground">
                  {item.title}
                </p>
                <p className="text-[11px] text-muted-foreground">{item.desc}</p>
              </div>
              <Switch
                checked={draft.enabledActions[item.key]}
                onCheckedChange={(checked) =>
                  setDraft({
                    ...draft,
                    enabledActions: {
                      ...draft.enabledActions,
                      [item.key]: checked,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      </SettingsSection>

      {/* Live Preview & Connection Test */}
      <SettingsSection
        title={t("preview.title")}
        description={t("preview.description")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!draft.siteKey.trim()}
              onClick={() => {
                setShowPreview((v) => !v);
                setPreviewToken(null);
              }}
            >
              <Shield className="h-3.5 w-3.5" />
              {showPreview ? t("preview.hideButton") : t("preview.showButton")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isTesting || !draft.siteKey.trim()}
              onClick={() => void handleTestVerification()}
            >
              {isTesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FlaskConical className="h-3.5 w-3.5" />
              )}
              {t("preview.testButton")}
            </Button>
          </div>
        }
        contentClassName="pt-4 pb-4 space-y-3"
      >
        {showPreview && draft.siteKey.trim() ? (
          <div className="rounded-xl border border-border bg-muted/20 p-4">
            <TurnstileWidget
              enabled={true}
              siteKey={draft.siteKey}
              theme={draft.theme}
              size={draft.size}
              language={draft.language}
              action="settings_preview"
              resetSignal={previewResetSignal}
              onTokenChange={setPreviewToken}
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t("preview.emptyHint", { action: t("preview.showButton") })}
          </p>
        )}

        {testResult ? (
          <div
            className={`rounded-lg border p-3 text-xs space-y-1 ${
              testResult.ok
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                : "border-destructive/35 bg-destructive/10 text-destructive"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span className="inline-flex items-center gap-1.5">
                {testResult.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" />
                )}
                {testResult.message}
              </span>
              <span className="tabular-nums opacity-80">
                {testResult.latencyMs}ms
              </span>
            </div>
            {testResult.hostname || testResult.challengeTs ? (
              <p className="text-[11px] opacity-85">
                {testResult.hostname
                  ? t("preview.hostname", { value: testResult.hostname })
                  : ""}
                {testResult.hostname && testResult.challengeTs ? " · " : ""}
                {testResult.challengeTs
                  ? t("preview.challengeTs", { value: testResult.challengeTs })
                  : ""}
              </p>
            ) : null}
            {testResult.errorCodes && testResult.errorCodes.length > 0 ? (
              <p className="font-mono text-[11px]">
                {t("preview.errorCodes", {
                  value: testResult.errorCodes.join(", "),
                })}
              </p>
            ) : null}
          </div>
        ) : null}
      </SettingsSection>

      {isDirty ? (
        <SettingsSaveBar
          onSave={() => void handleSave()}
          onDiscard={() => {
            setDraft(savedSnapshot);
            setError(null);
            setTestResult(null);
          }}
          isSaving={isSaving}
          disabled={Boolean(validationError)}
          validationMessage={validationError}
        />
      ) : null}
    </div>
  );
}
