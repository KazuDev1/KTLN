"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Cpu,
  GitBranch,
  KeyRound,
  RefreshCw,
  Server,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import type { ApiError } from "@/services/api-client";
import { SettingsLoadingSkeleton } from "../components/settings-primitives";
import {
  getAiConfigDashboard,
  type AiConfigDashboardResponse,
} from "../services/ai-config-api";
import { AiCredentialsTab } from "./ai-center/ai-credentials-tab";
import { AiModelsTab } from "./ai-center/ai-models-tab";
import { AiProvidersTab } from "./ai-center/ai-providers-tab";
import { AiRoutingTab } from "./ai-center/ai-routing-tab";
import { AiUsageLogsView } from "./ai-center/ai-usage-logs-view";

type CenterTab = "providers" | "keys" | "models" | "routing" | "usage";

const TABS: Array<{
  id: CenterTab;
  label: string;
  icon: typeof Server;
}> = [
  { id: "providers", label: "Providers", icon: Server },
  { id: "keys", label: "API Keys", icon: KeyRound },
  { id: "models", label: "Models", icon: Cpu },
  { id: "routing", label: "Routing & Fallback", icon: GitBranch },
  { id: "usage", label: "Usage & Logs", icon: Activity },
];

export function AiAssistantSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onOpenUsageDashboard?: () => void;
}) {
  const { accessToken } = useAuth();
  const [activeTab, setActiveTab] = useState<CenterTab>("providers");
  const [selectedProviderFilter, setSelectedProviderFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<AiConfigDashboardResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange(false);
  }, [onDirtyChange]);

  const reload = useCallback(async () => {
    if (!accessToken) return;
    setRefreshing(true);
    try {
      const next = await getAiConfigDashboard(accessToken);
      setData(next);
      setError(null);
    } catch (caught) {
      setError(
        (caught as ApiError).message ||
          "Không thể tải trung tâm cấu hình AI đa nhà cung cấp.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getAiConfigDashboard(accessToken)
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError(null);
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(
            (caught as ApiError).message ||
              "Không thể tải trung tâm cấu hình AI đa nhà cung cấp.",
          );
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
  }, [accessToken]);

  const stats = useMemo(() => {
    if (!data) return { enabledProviders: 0, enabledCreds: 0, primaryLabel: "—" };
    const enabledProviders = data.providers.filter((p) => p.enabled).length;
    const enabledCreds = data.credentials.filter((c) => c.enabled).length;
    const primaryRule =
      data.routingRules.find((r) => r.taskKey === "loan_recommendation") ??
      data.routingRules[0];
    const primaryProvider = data.providers.find(
      (p) => p.id === primaryRule?.primaryProviderId,
    );
    const primaryLabel = primaryProvider
      ? `${primaryProvider.name} (${primaryRule?.primaryModelId ?? primaryProvider.defaultModelId})`
      : "—";
    return { enabledProviders, enabledCreds, primaryLabel };
  }, [data]);

  if (loading && !data) {
    return <SettingsLoadingSkeleton rows={5} />;
  }

  if (!data || !accessToken) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>AI Configuration Center</AlertTitle>
        <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <span>{error || "Không tải được dữ liệu cấu hình AI."}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void reload()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              AI Configuration Center
            </h2>
            <Badge
              variant="outline"
              className="border-emerald-500/35 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-300"
            >
              {stats.enabledProviders}/{data.providers.length} Provider bật
            </Badge>
            <Badge variant="secondary" className="text-[11px] tabular-nums">
              {stats.enabledCreds}/{data.credentials.length} Credential bật
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Mặc định hiện tại: <strong className="text-foreground">{stats.primaryLabel}</strong> ·
            Hỗ trợ Google Gemini, Cloudflare Workers AI & OpenAI-Compatible.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={refreshing}
          onClick={() => void reload()}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          Làm mới
        </Button>
      </div>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Phân mục cấu hình AI"
        className="scrollbar-hidden flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-border bg-muted/35 p-1 sm:flex-wrap"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex flex-1 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-card text-foreground shadow-xs ring-1 ring-border/70"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "providers" ? (
        <AiProvidersTab
          accessToken={accessToken}
          providers={data.providers}
          presets={data.presets}
          onReload={reload}
          onOpenCredentialsForProvider={(providerId) => {
            setSelectedProviderFilter(providerId);
            setActiveTab("keys");
          }}
        />
      ) : null}

      {activeTab === "keys" ? (
        <AiCredentialsTab
          accessToken={accessToken}
          providers={data.providers}
          credentials={data.credentials}
          selectedProviderFilter={selectedProviderFilter}
          onChangeProviderFilter={setSelectedProviderFilter}
          onReload={reload}
        />
      ) : null}

      {activeTab === "models" ? (
        <AiModelsTab
          accessToken={accessToken}
          providers={data.providers}
          models={data.models}
          onReload={reload}
        />
      ) : null}

      {activeTab === "routing" ? (
        <AiRoutingTab
          accessToken={accessToken}
          providers={data.providers}
          models={data.models}
          routingRules={data.routingRules}
          onReload={reload}
        />
      ) : null}

      {activeTab === "usage" ? <AiUsageLogsView usage={data.usage} /> : null}
    </div>
  );
}
