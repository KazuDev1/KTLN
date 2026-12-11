"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import type {
  TurnstileLanguage,
  TurnstileSize,
  TurnstileTheme,
} from "@/services/turnstile-api";

interface TurnstileRenderOptions {
  sitekey: string;
  theme?: TurnstileTheme;
  size?: TurnstileSize;
  language?: string;
  action?: string;
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (errorCode?: string) => void;
}

interface TurnstileGlobalApi {
  render: (
    container: HTMLElement,
    options: TurnstileRenderOptions,
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileGlobalApi;
  }
}

const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let turnstileLoadPromise: Promise<TurnstileGlobalApi> | null = null;

function loadTurnstileSdk(): Promise<TurnstileGlobalApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("BROWSER_ONLY"));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (turnstileLoadPromise) {
    return turnstileLoadPromise;
  }

  turnstileLoadPromise = new Promise<TurnstileGlobalApi>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      turnstileLoadPromise = null;
      reject(new Error("SDK_LOAD_FAILED"));
    }, 10_000);

    const finishResolve = (api: TurnstileGlobalApi) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(api);
    };

    const finishReject = (code: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      turnstileLoadPromise = null;
      reject(new Error(code));
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-cf-turnstile="true"]',
    );

    const resolveWhenReady = () => {
      if (window.turnstile) {
        finishResolve(window.turnstile);
      } else {
        finishReject("SDK_INIT_FAILED");
      }
    };

    if (existing) {
      if (window.turnstile) {
        finishResolve(window.turnstile);
        return;
      }
      existing.addEventListener("load", resolveWhenReady, { once: true });
      existing.addEventListener(
        "error",
        () => finishReject("SDK_LOAD_FAILED"),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.cfTurnstile = "true";
    script.onload = resolveWhenReady;
    script.onerror = () => {
      script.remove();
      finishReject("SDK_LOAD_FAILED");
    };
    document.head.appendChild(script);
  });

  return turnstileLoadPromise;
}

export type TurnstileWidgetStatus =
  | "loading"
  | "ready"
  | "verified"
  | "expired"
  | "error";

export interface TurnstileWidgetProps {
  enabled: boolean;
  siteKey: string;
  theme?: TurnstileTheme;
  size?: TurnstileSize;
  language?: TurnstileLanguage;
  action?: string;
  resetSignal?: number;
  onTokenChange: (token: string | null) => void;
  onStatusChange?: (status: TurnstileWidgetStatus) => void;
  errorHint?: string;
  className?: string;
}

export function TurnstileWidget({
  enabled,
  siteKey,
  theme = "auto",
  size = "flexible",
  language = "auto",
  action,
  resetSignal = 0,
  onTokenChange,
  onStatusChange,
  errorHint,
  className,
}: TurnstileWidgetProps) {
  const t = useTranslations("common.turnstile");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const onStatusChangeRef = useRef(onStatusChange);
  const [status, setStatus] = useState<TurnstileWidgetStatus>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [manualReload, setManualReload] = useState(0);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    onStatusChangeRef.current?.(status);
  }, [status]);

  const cleanSiteKey = siteKey.trim();

  // Only load SDK and render widget when enabled with a non-empty Site Key
  useEffect(() => {
    if (!enabled || !cleanSiteKey) {
      return;
    }

    let cancelled = false;

    loadTurnstileSdk()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        if (widgetIdRef.current) {
          try {
            api.remove(widgetIdRef.current);
          } catch {
            // Ignore stale widget id cleanup
          }
          widgetIdRef.current = null;
        }
        containerRef.current.replaceChildren();
        setStatus("ready");
        setErrorMessage(null);

        const widgetId = api.render(containerRef.current, {
          sitekey: cleanSiteKey,
          theme,
          size,
          ...(language !== "auto" ? { language } : {}),
          ...(action ? { action } : {}),
          callback: (token) => {
            if (cancelled) return;
            setStatus("verified");
            setErrorMessage(null);
            onTokenChangeRef.current(token);
          },
          "expired-callback": () => {
            if (cancelled) return;
            setStatus("expired");
            setErrorMessage(t("expired"));
            onTokenChangeRef.current(null);
          },
          "error-callback": () => {
            if (cancelled) return;
            setStatus("error");
            setErrorMessage(t("verifyError"));
            onTokenChangeRef.current(null);
          },
        });
        widgetIdRef.current = widgetId;
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("error");
        const code = err instanceof Error ? err.message : "SDK_LOAD_FAILED";
        const localized =
          code === "BROWSER_ONLY"
            ? t("browserOnly")
            : code === "SDK_INIT_FAILED"
              ? t("sdkInitFailed")
              : t("sdkLoadFailed");
        setErrorMessage(localized);
        onTokenChangeRef.current(null);
      });

    return () => {
      cancelled = true;
      onTokenChangeRef.current(null);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup errors
        }
      }
      widgetIdRef.current = null;
    };
  }, [enabled, cleanSiteKey, theme, size, language, action, manualReload, t]);

  // Reset widget when parent increments resetSignal (e.g., failed form submit)
  useEffect(() => {
    if (resetSignal === 0) return;
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Fallback to full re-mount if reset fails
      }
      onTokenChangeRef.current(null);
    }
  }, [resetSignal]);

  if (!enabled || !cleanSiteKey) {
    return null;
  }

  return (
    <div className={className}>
      <div className="w-full max-w-full min-w-0 overflow-x-auto">
        <div
          ref={containerRef}
          className={
            size === "flexible"
              ? "min-h-[65px] w-full"
              : "flex min-h-[65px] w-full max-w-full justify-center [&>div]:max-w-full"
          }
        />
      </div>

      {status === "loading" ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{t("loading")}</span>
        </div>
      ) : null}

      {status === "verified" ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>{t("verified")}</span>
        </div>
      ) : null}

      {status === "expired" || status === "error" ? (
        <div className="mt-1.5 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                onTokenChange(null);
                if (widgetIdRef.current && window.turnstile) {
                  try {
                    window.turnstile.reset(widgetIdRef.current);
                    setStatus("ready");
                    setErrorMessage(null);
                    return;
                  } catch {
                    // Fall through to full re-render
                  }
                }
                setStatus("loading");
                setErrorMessage(null);
                setManualReload((n) => n + 1);
              }}
              className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
            >
              <RefreshCw className="h-3 w-3" />
              {t("retry")}
            </button>
          </div>
          {status === "error" && errorHint ? (
            <p className="text-[11px] text-muted-foreground">{errorHint}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
