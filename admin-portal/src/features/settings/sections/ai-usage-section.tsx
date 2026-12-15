"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, ArrowRight, RefreshCw, Server } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import type { ApiError } from "@/services/api-client";
import { SettingsLoadingSkeleton } from "../components/settings-primitives";
import {
  getAiUsageAnalytics,
  type AiUsageAnalyticsData,
} from "../services/ai-config-api";
import { AiUsageLogsView } from "./ai-center/ai-usage-logs-view";

export function AiUsageSection({
  onOpenAssistant,
}: {
  onOpenAssistant?: () => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [usage, setUsage] = useState<AiUsageAnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    try {
      const next = await getAiUsageAnalytics(accessToken);
      setUsage(next);
      setError(null);
    } catch (caught) {
      setError((caught as ApiError).message || t("aiUsage.loadError"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken, t]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getAiUsageAnalytics(accessToken)
      .then((next) => {
        if (cancelled) return;
        setUsage(next);
        setError(null);
      })
      .catch((caught) => {
        if (!cancelled) {
          setError((caught as ApiError).message || t("aiUsage.loadError"));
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

  if (loading && !usage) {
    return <SettingsLoadingSkeleton rows={5} />;
  }

  if (!usage) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>{t("aiUsage.title")}</AlertTitle>
        <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <span>{error || t("aiUsage.loadError")}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            {t("aiUsage.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold text-foreground">
            {t("aiUsage.title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("aiUsage.description")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAssistant ? (
            <Button type="button" size="sm" variant="outline" onClick={onOpenAssistant}>
              <Server className="h-3.5 w-3.5" />
              {t("aiUsage.openCenter")}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void load()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {t("aiUsage.refresh")}
          </Button>
        </div>
      </div>

      <AiUsageLogsView usage={usage} />
    </div>
  );
}
