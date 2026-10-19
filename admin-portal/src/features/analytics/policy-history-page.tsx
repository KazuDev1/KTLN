"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileClock,
  History,
  Info,
  Layers,
  Percent,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyableId } from "@/components/ui/copyable-id";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate, formatMoney } from "@/lib/business-format";
import { cn } from "@/lib/utils";
import { policies } from "./analytics-api";

export interface OverdueTierRule {
  id: string;
  minOverdueDays: number;
  maxOverdueDays: number | null;
  creditScorePenalty: number;
  allowNewLoan: boolean;
  resultingStatus:
    | "OVERDUE"
    | "DELINQUENT"
    | "SERIOUS_DELINQUENT"
    | "CRITICAL"
    | "DEFAULTED"
    | string;
}

export interface OverdueConfigurationSnapshot {
  revision?: number;
  tierRuleVersion?: string;
  legalPolicyVersion?: string;
  enabled?: boolean;
  penaltyEnabled?: boolean;
  tiers?: OverdueTierRule[];
  overduePrincipalRateMultiplier?: number;
  lateInterestAnnualRate?: number;
  maxOverdueChargePercent?: number | null;
  maxOverdueChargeAmount?: number | null;
  gracePeriodDays?: number;
  penaltyStartAfterDays?: number;
  defaultAfterDays?: number;
  penaltyBase?: "INSTALLMENT_REMAINING" | "LOAN_PRINCIPAL_OUTSTANDING" | string;
  stopNormalInterestAtDefault?: boolean;
  stopPenaltyAtDefault?: boolean;
  [key: string]: unknown;
}

export interface OverduePolicyVersionRecord {
  id?: string;
  version: string;
  revision?: number;
  legalPolicyVersion?: string;
  createdAt: string;
  configuration?: OverdueConfigurationSnapshot;
  [key: string]: unknown;
}

export interface LoanPolicySnapshotRecord {
  _id: {
    platformFeeVersion?: string | number | null;
    overdueRule?: string | null;
    loanRiskVersion?: string | null;
    disbursementPolicyVersion?: string | null;
  };
  loanCount: number;
  firstObserved?: string | null;
  lastObserved?: string | null;
}

export interface PolicyHistoryData {
  asOf: string;
  versions: OverduePolicyVersionRecord[];
  snapshots: LoanPolicySnapshotRecord[];
  warnings: string[];
}

const KNOWN_CONFIG_KEYS = new Set([
  "revision",
  "tierRuleVersion",
  "legalPolicyVersion",
  "enabled",
  "penaltyEnabled",
  "tiers",
  "overduePrincipalRateMultiplier",
  "lateInterestAnnualRate",
  "maxOverdueChargePercent",
  "maxOverdueChargeAmount",
  "gracePeriodDays",
  "penaltyStartAfterDays",
  "defaultAfterDays",
  "penaltyBase",
  "stopNormalInterestAtDefault",
  "stopPenaltyAtDefault",
]);

const STATUS_BADGE_CLASSES: Record<string, string> = {
  OVERDUE: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  DELINQUENT: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400",
  SERIOUS_DELINQUENT: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400",
  CRITICAL: "border-red-600/30 bg-red-600/10 text-red-700 dark:text-red-400 font-medium",
  DEFAULTED: "border-destructive/40 bg-destructive/15 text-destructive font-semibold",
};

export function formatPolicyVersionName(version?: string | null, locale = "vi"): string {
  if (!version) return "—";
  const overdueMatch = version.match(/^overdue[-_]?v?(\d+)$/i);
  if (overdueMatch) {
    return locale === "vi"
      ? `Phiên bản quá hạn ${overdueMatch[1]}`
      : `Overdue Policy v${overdueMatch[1]}`;
  }
  if (version === "overdue-default" || version === "default") {
    return locale === "vi"
      ? "Phiên bản quá hạn mặc định"
      : "Default Overdue Policy";
  }
  return version;
}

export function formatLegalPolicy(legal?: string | null, locale = "vi"): string {
  if (!legal) return "—";
  const match = legal.match(/^lending[-_]simulation[-_]?v?(\d+)$/i);
  if (match) {
    return locale === "vi"
      ? `Mô phỏng cho vay (v${match[1]})`
      : `Lending Simulation (v${match[1]})`;
  }
  if (legal === "lending-simulation") {
    return locale === "vi" ? "Mô phỏng cho vay" : "Lending Simulation";
  }
  return legal;
}

export function formatTierName(tierId: string, locale = "vi"): string {
  const match = tierId.match(/^tier[-_]?(\d+)$/i);
  if (match) {
    return locale === "vi" ? `Mức ${match[1]}` : `Tier ${match[1]}`;
  }
  return tierId;
}

export function formatGenericPolicyCode(
  code?: string | number | null,
  locale = "vi",
): string {
  if (typeof code === "number") {
    if (!Number.isFinite(code)) return "—";
    return locale === "vi" ? `Phí sàn v${code}` : `Platform Fee v${code}`;
  }
  if (typeof code !== "string" || !code) return "—";
  const overdueMatch = code.match(/^overdue[-_]?v?(\d+)$/i);
  if (overdueMatch) {
    return locale === "vi" ? `Quá hạn v${overdueMatch[1]}` : `Overdue v${overdueMatch[1]}`;
  }
  const feeMatch = code.match(/^platform[-_]fee[-_]?v?(\d+)$/i);
  if (feeMatch) {
    return locale === "vi" ? `Phí sàn v${feeMatch[1]}` : `Platform Fee v${feeMatch[1]}`;
  }
  const riskMatch = code.match(/^loan[-_]risk[-_]?v?(\d+)$/i);
  if (riskMatch) {
    return locale === "vi" ? `Rủi ro v${riskMatch[1]}` : `Risk Scoring v${riskMatch[1]}`;
  }
  const disburseMatch = code.match(/^disbursement[-_]policy[-_]?v?(\d+)$/i);
  if (disburseMatch) {
    return locale === "vi" ? `Giải ngân v${disburseMatch[1]}` : `Disbursement v${disburseMatch[1]}`;
  }
  return code;
}

type PolicyTranslationFn = ReturnType<typeof useTranslations<"policy-history">>;

function formatPenaltyBase(
  base: string | undefined,
  t: PolicyTranslationFn,
): string {
  if (base === "INSTALLMENT_REMAINING") {
    return t("parameters.penaltyBase.installmentRemaining");
  }
  if (base === "LOAN_PRINCIPAL_OUTSTANDING") {
    return t("parameters.penaltyBase.loanOutstanding");
  }
  return base || "—";
}

function formatDaysRange(
  min: number,
  max: number | null,
  t: PolicyTranslationFn,
): string {
  if (max == null) {
    return t("tiers.daysRangeFrom", { min });
  }
  if (min === max) {
    return t("tiers.daysRangeExact", { min });
  }
  return t("tiers.daysRangeBetween", { min, max });
}

function PolicyHistorySkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Skeleton className="h-10 w-64 rounded-lg" />
        <Skeleton className="h-10 w-48 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          <Skeleton className="h-10 w-full rounded-lg" />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton className="h-24 w-full rounded-lg" key={i} />
          ))}
        </div>
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

export function PolicyHistoryPage() {
  const t = useTranslations("policy-history");
  const locale = useLocale();
  const auth = useAuth();
  const allowed = auth.hasPermission("SYSTEM_CONFIG_MANAGE");

  const [data, setData] = useState<PolicyHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"overdue" | "snapshots">("overdue");
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");

  const load = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await policies();
      const castData = res as unknown as PolicyHistoryData;
      setData(castData);

      // Auto select the first (latest) version if available
      if (castData.versions && castData.versions.length > 0) {
        setSelectedVersionId((prev) => {
          if (prev && castData.versions.some((v) => v.version === prev || v.id === prev)) {
            return prev;
          }
          // Sort by revision desc or createdAt desc
          const sorted = [...castData.versions].sort((a, b) => {
            if (a.revision != null && b.revision != null) return b.revision - a.revision;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          });
          return sorted[0]?.version || sorted[0]?.id || "";
        });
      }
    } catch {
      setData(null);
      setError(t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [allowed, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Sorted and filtered versions
  const rawVersions = data?.versions;
  const sortedVersions = useMemo(() => {
    if (!rawVersions) return [];
    return [...rawVersions].sort((a, b) => {
      if (a.revision != null && b.revision != null) return b.revision - a.revision;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [rawVersions]);

  const filteredVersions = useMemo(() => {
    if (!searchQuery.trim()) return sortedVersions;
    const q = searchQuery.trim().toLowerCase();
    return sortedVersions.filter((v) => {
      const friendlyName = formatPolicyVersionName(v.version, locale).toLowerCase();
      const legalFriendly = formatLegalPolicy(v.legalPolicyVersion, locale).toLowerCase();
      return (
        v.version.toLowerCase().includes(q) ||
        friendlyName.includes(q) ||
        (v.revision != null && String(v.revision).includes(q)) ||
        (v.legalPolicyVersion && v.legalPolicyVersion.toLowerCase().includes(q)) ||
        legalFriendly.includes(q)
      );
    });
  }, [sortedVersions, searchQuery, locale]);

  const selectedVersion = useMemo(() => {
    if (!rawVersions?.length) return null;
    return (
      rawVersions.find(
        (v) => v.version === selectedVersionId || v.id === selectedVersionId,
      ) ??
      sortedVersions[0] ??
      null
    );
  }, [rawVersions, selectedVersionId, sortedVersions]);

  // Extract extra config fields that are not in the standard schema
  const extraConfigEntries = useMemo(() => {
    if (!selectedVersion?.configuration) return [];
    return Object.entries(selectedVersion.configuration).filter(
      ([key]) => !KNOWN_CONFIG_KEYS.has(key),
    );
  }, [selectedVersion]);

  const getStatusLabel = useCallback(
    (status: string) => {
      try {
        return t(`tiers.statuses.${status}`);
      } catch {
        return status;
      }
    },
    [t],
  );

  if (!allowed) {
    return (
      <PageContainer>
        <div className="rounded-lg border border-border bg-card p-8 text-center shadow-xs">
          <ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">
            {t("noPermission.title")}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("noPermission.description")}
          </p>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="space-y-5 pb-16">
      {/* Header */}
      <PageHeader
        actions={
          <div className="flex items-center gap-2">
            <Badge className="border-border bg-muted/40 font-normal text-muted-foreground" variant="outline">
              <ShieldCheck className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
              {t("readOnly")}
            </Badge>
            <Button
              className="h-9 gap-1.5 px-3 text-xs font-medium cursor-pointer"
              disabled={loading}
              onClick={() => void load()}
              size="sm"
              variant="outline"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              {t("refresh")}
            </Button>
          </div>
        }
        description={t("description")}
        eyebrow={t("eyebrow")}
        title={t("title")}
      />

      {/* Timestamp subline */}
      {data?.asOf ? (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          <span>{t("dataAsOf")}</span>
          <span className="font-medium text-foreground">{formatDate(data.asOf)}</span>
        </div>
      ) : null}

      {/* Main Content Area */}
      {loading && !data ? (
        <PolicyHistorySkeleton />
      ) : error && !data ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-destructive" />
          <p className="mt-2 text-sm font-semibold text-foreground">{error}</p>
          <Button className="mt-4" onClick={() => void load()} size="sm" variant="outline">
            {t("retry")}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Policy Group Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
            <button
              aria-selected={activeTab === "overdue"}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all duration-150",
                activeTab === "overdue"
                  ? "border-primary bg-primary/10 font-semibold text-primary shadow-2xs ring-1 ring-primary/30"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground",
              )}
              onClick={() => setActiveTab("overdue")}
              role="tab"
              type="button"
            >
              <History className="h-4 w-4" />
              <span>{t("tabs.overdue")}</span>
              <Badge
                className={cn(
                  "ml-1 px-1.5 py-0 text-[10px] font-semibold",
                  activeTab === "overdue"
                    ? "border-primary/40 bg-primary/20 text-primary"
                    : "border-border bg-muted/50 text-muted-foreground",
                )}
                variant="outline"
              >
                {t("tabs.overdueCount", { count: data?.versions?.length ?? 0 })}
              </Badge>
            </button>

            <button
              aria-selected={activeTab === "snapshots"}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all duration-150",
                activeTab === "snapshots"
                  ? "border-primary bg-primary/10 font-semibold text-primary shadow-2xs ring-1 ring-primary/30"
                  : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground",
              )}
              onClick={() => setActiveTab("snapshots")}
              role="tab"
              type="button"
            >
              <Layers className="h-4 w-4" />
              <span>{t("tabs.snapshots")}</span>
              <Badge
                className={cn(
                  "ml-1 px-1.5 py-0 text-[10px] font-semibold",
                  activeTab === "snapshots"
                    ? "border-primary/40 bg-primary/20 text-primary"
                    : "border-border bg-muted/50 text-muted-foreground",
                )}
                variant="outline"
              >
                {t("tabs.snapshotsCount", { count: data?.snapshots?.length ?? 0 })}
              </Badge>
            </button>
          </div>

          {/* TAB 1: Overdue Policy Versions */}
          {activeTab === "overdue" ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Version List (Col span 4 ~ 33%) */}
              <div className="space-y-3 lg:col-span-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="h-9 pl-8 text-xs placeholder:text-muted-foreground"
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("search.placeholder")}
                    value={searchQuery}
                  />
                  {searchQuery ? (
                    <button
                      className="absolute top-2.5 right-2.5 text-muted-foreground hover:text-foreground"
                      onClick={() => setSearchQuery("")}
                      type="button"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                    <span>
                      {t("search.versionList", {
                        filtered: filteredVersions.length,
                        total: sortedVersions.length,
                      })}
                    </span>
                    <span className="text-[11px] opacity-75">{t("search.newestOnTop")}</span>
                  </div>

                  {filteredVersions.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                      {t("search.noMatch")}
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[calc(100vh-280px)] overflow-y-auto pr-1 scrollbar-thin">
                      {filteredVersions.map((v, index) => {
                        const isSelected =
                          selectedVersion?.version === v.version ||
                          selectedVersion?.id === v.id;
                        const isEnabled = v.configuration?.enabled !== false;

                        return (
                          <div
                            className={cn(
                              "group relative flex cursor-pointer flex-col gap-1.5 rounded-lg border p-3.5 transition-all duration-150",
                              isSelected
                                ? "border-primary bg-primary/10 shadow-2xs ring-1 ring-primary/40"
                                : "border-border bg-card hover:border-border hover:bg-muted/40",
                            )}
                            key={v.id || v.version || index}
                            onClick={() => setSelectedVersionId(v.version || v.id || "")}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedVersionId(v.version || v.id || "");
                              }
                            }}
                            role="button"
                            tabIndex={0}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <span
                                  className={cn(
                                    "text-sm font-semibold tracking-tight block",
                                    isSelected ? "text-primary font-bold" : "text-foreground",
                                  )}
                                >
                                  {formatPolicyVersionName(v.version, locale)}
                                </span>
                                <span className="font-mono text-[11px] text-muted-foreground/80 block">
                                  {t("card.technicalCode", { code: v.version })}
                                </span>
                              </div>
                              {v.revision != null ? (
                                <Badge
                                  className={cn(
                                    "shrink-0 px-1.5 py-0 text-[10px] font-semibold",
                                    isSelected
                                      ? "border-primary/40 bg-primary/20 text-primary"
                                      : "border-border bg-muted/60 text-muted-foreground",
                                  )}
                                  variant="outline"
                                >
                                  {t("card.revision", { revision: v.revision })}
                                </Badge>
                              ) : null}
                            </div>

                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span className="flex items-center gap-1 text-[11px]">
                                <Calendar className="h-3 w-3" />
                                {formatDate(v.createdAt)}
                              </span>
                              <span
                                className={cn(
                                  "text-[10px] font-medium",
                                  isEnabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                                )}
                              >
                                {isEnabled ? t("card.enabled") : t("card.disabled")}
                              </span>
                            </div>

                            {v.legalPolicyVersion ? (
                              <p className="truncate text-[11px] text-muted-foreground/85" title={v.legalPolicyVersion}>
                                {t("card.legalPolicy", {
                                  legal: formatLegalPolicy(v.legalPolicyVersion, locale),
                                })}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Version Details (Col span 8 ~ 67%) */}
              <div className="space-y-4 lg:col-span-8">
                {selectedVersion ? (
                  <>
                    {/* Header Card: Basic Overview */}
                    <Card className="border shadow-2xs">
                      <CardHeader className="border-b border-border/80 p-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <CardTitle className="text-lg font-bold text-foreground">
                                {formatPolicyVersionName(selectedVersion.version, locale)}
                              </CardTitle>
                              {selectedVersion.revision != null ? (
                                <Badge
                                  className="border-primary/40 bg-primary/10 text-xs font-semibold text-primary"
                                  variant="outline"
                                >
                                  {t("card.revision", { revision: selectedVersion.revision })}
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {t("tabs.overdue")} ({t("detail.auditRecordSubtitle")})
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <Badge
                              className={cn(
                                "gap-1 px-2 py-0.5 text-xs font-medium",
                                selectedVersion.configuration?.enabled !== false
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                    : "border-muted bg-muted text-muted-foreground",
                              )}
                              variant="outline"
                            >
                              {selectedVersion.configuration?.enabled !== false ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              <span>
                                {selectedVersion.configuration?.enabled !== false
                                  ? t("detail.overdueStatus.enabled")
                                  : t("detail.overdueStatus.disabled")}
                              </span>
                            </Badge>

                            <Badge
                              className={cn(
                                "gap-1 px-2 py-0.5 text-xs font-medium",
                                selectedVersion.configuration?.penaltyEnabled !== false
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                  : "border-muted bg-muted text-muted-foreground",
                              )}
                              variant="outline"
                            >
                              {selectedVersion.configuration?.penaltyEnabled !== false ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              <span>
                                {selectedVersion.configuration?.penaltyEnabled !== false
                                  ? t("detail.penaltyStatus.enabled")
                                  : t("detail.penaltyStatus.disabled")}
                              </span>
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="grid grid-cols-2 gap-4 p-4 text-xs sm:grid-cols-4">
                        <div>
                          <span className="block text-[11px] text-muted-foreground">
                            {t("detail.fields.technicalCode")}
                          </span>
                          <div className="mt-0.5">
                            <CopyableId
                              id={selectedVersion.version}
                              label={t("detail.fields.technicalCode").toLowerCase()}
                              maxLength={20}
                            />
                          </div>
                        </div>

                        <div>
                          <span className="block text-[11px] text-muted-foreground">
                            {t("detail.fields.savedAt")}
                          </span>
                          <span className="mt-0.5 block font-medium text-foreground">
                            {formatDate(selectedVersion.createdAt)}
                          </span>
                        </div>

                        <div>
                          <span className="block text-[11px] text-muted-foreground">
                            {t("detail.fields.legalPolicy")}
                          </span>
                          <div className="mt-0.5">
                            <span className="block font-medium text-foreground">
                              {formatLegalPolicy(selectedVersion.legalPolicyVersion, locale)}
                            </span>
                            {selectedVersion.legalPolicyVersion ? (
                              <span className="font-mono text-[10px] text-muted-foreground block">
                                {t("detail.fields.referenceCode", {
                                  code: selectedVersion.legalPolicyVersion,
                                })}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div>
                          <span className="block text-[11px] text-muted-foreground">
                            {t("detail.fields.createdBy")}
                          </span>
                          <span className="mt-0.5 block font-mono text-[11px] text-foreground">
                            {selectedVersion.createdBy ? (
                              <CopyableId
                                id={String(selectedVersion.createdBy)}
                                label={t("detail.fields.createdBy").toLowerCase()}
                                maxLength={14}
                              />
                            ) : (
                              t("detail.fields.systemCreator")
                            )}
                          </span>
                        </div>
                      </CardContent>
                    </Card>

                    {/* Section 2: Penalty & Overdue Parameters Grid */}
                    {selectedVersion.configuration ? (
                      <Card className="border shadow-2xs">
                        <CardHeader className="border-b border-border/80 p-4">
                          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <Percent className="h-4 w-4 text-primary" />
                            <span>{t("parameters.title")}</span>
                          </CardTitle>
                        </CardHeader>

                        <CardContent className="p-4">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.multiplier.label")}
                              </span>
                              <p className="mt-1 font-mono text-base font-bold text-foreground">
                                {selectedVersion.configuration.overduePrincipalRateMultiplier != null
                                  ? locale === "vi"
                                    ? t("parameters.multiplier.multiplierValue", {
                                        val: selectedVersion.configuration.overduePrincipalRateMultiplier.toLocaleString(
                                          "vi-VN",
                                          { maximumFractionDigits: 2 },
                                        ),
                                      })
                                    : t("parameters.multiplier.multiplierValue", {
                                        val: selectedVersion.configuration.overduePrincipalRateMultiplier,
                                      })
                                  : "—"}
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {selectedVersion.configuration.overduePrincipalRateMultiplier != null
                                  ? t("parameters.multiplier.note", {
                                      pct: (
                                        selectedVersion.configuration.overduePrincipalRateMultiplier * 100
                                      ).toFixed(0),
                                    })
                                  : ""}
                              </span>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.lateInterestRate.label")}
                              </span>
                              <p className="mt-1 font-mono text-base font-bold text-foreground">
                                {selectedVersion.configuration.lateInterestAnnualRate != null
                                  ? t("parameters.lateInterestRate.rateValue", {
                                      val: (
                                        selectedVersion.configuration.lateInterestAnnualRate * 100
                                      ).toFixed(0),
                                    })
                                  : "—"}
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {t("parameters.lateInterestRate.note")}
                              </span>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.penaltyBase.label")}
                              </span>
                              <p className="mt-1 text-xs font-semibold text-foreground">
                                {formatPenaltyBase(selectedVersion.configuration.penaltyBase, t)}
                              </p>
                              {selectedVersion.configuration.penaltyBase ? (
                                <span className="text-[10px] text-muted-foreground font-mono">
                                  {t("parameters.penaltyBase.technicalCode", {
                                    code: selectedVersion.configuration.penaltyBase,
                                  })}
                                </span>
                              ) : null}
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.gracePeriod.label")}
                              </span>
                              <p className="mt-1 font-mono text-base font-bold text-foreground">
                                {t("parameters.gracePeriod.days", {
                                  count: selectedVersion.configuration.gracePeriodDays ?? 0,
                                })}
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {t("parameters.gracePeriod.note")}
                              </span>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.penaltyStart.label")}
                              </span>
                              <p className="mt-1 font-mono text-base font-bold text-foreground">
                                {selectedVersion.configuration.penaltyStartAfterDays != null
                                  ? t("parameters.penaltyStart.afterDays", {
                                      count: selectedVersion.configuration.penaltyStartAfterDays,
                                    })
                                  : selectedVersion.configuration.gracePeriodDays != null
                                    ? t("parameters.penaltyStart.afterDays", {
                                        count: selectedVersion.configuration.gracePeriodDays + 1,
                                      })
                                    : "—"}
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {t("parameters.penaltyStart.note")}
                              </span>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.defaultThreshold.label")}
                              </span>
                              <p className="mt-1 font-mono text-base font-bold text-foreground">
                                {t("parameters.defaultThreshold.afterDays", {
                                  count: selectedVersion.configuration.defaultAfterDays ?? 91,
                                })}
                              </p>
                              <span className="text-[10px] text-muted-foreground">
                                {t("parameters.defaultThreshold.note")}
                              </span>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.capPercent.label")}
                              </span>
                              <p className="mt-1 text-sm font-semibold text-foreground">
                                {selectedVersion.configuration.maxOverdueChargePercent != null
                                  ? t("parameters.capPercent.value", {
                                      val: selectedVersion.configuration.maxOverdueChargePercent,
                                    })
                                  : t("parameters.capPercent.unlimited")}
                              </p>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.capAmount.label")}
                              </span>
                              <p className="mt-1 text-sm font-semibold text-foreground">
                                {selectedVersion.configuration.maxOverdueChargeAmount != null
                                  ? formatMoney(selectedVersion.configuration.maxOverdueChargeAmount)
                                  : t("parameters.capAmount.unlimited")}
                              </p>
                            </div>

                            <div className="rounded-lg border border-border/70 bg-card p-3 shadow-2xs">
                              <span className="block text-[11px] font-medium text-muted-foreground">
                                {t("parameters.defaultRules.label")}
                              </span>
                              <div className="mt-1 space-y-1 text-[11px]">
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">
                                    {t("parameters.defaultRules.stopNormalInterest")}
                                  </span>
                                  <span className="font-semibold text-foreground">
                                    {selectedVersion.configuration.stopNormalInterestAtDefault
                                      ? t("parameters.defaultRules.yes")
                                      : t("parameters.defaultRules.no")}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">
                                    {t("parameters.defaultRules.stopPenalty")}
                                  </span>
                                  <span className="font-semibold text-foreground">
                                    {selectedVersion.configuration.stopPenaltyAtDefault
                                      ? t("parameters.defaultRules.yes")
                                      : t("parameters.defaultRules.no")}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ) : null}

                    {/* Section 3: Tiers Table */}
                    {selectedVersion.configuration?.tiers && selectedVersion.configuration.tiers.length > 0 ? (
                      <Card className="border shadow-2xs">
                        <CardHeader className="border-b border-border/80 p-4">
                          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <Layers className="h-4 w-4 text-primary" />
                            <span>
                              {t("tiers.title", {
                                count: selectedVersion.configuration.tiers.length,
                              })}
                            </span>
                          </CardTitle>
                        </CardHeader>

                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-border bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                <th className="px-4 py-3">{t("tiers.columns.tier")}</th>
                                <th className="px-4 py-3">{t("tiers.columns.daysRange")}</th>
                                <th className="px-4 py-3">{t("tiers.columns.status")}</th>
                                <th className="px-4 py-3 text-center">{t("tiers.columns.creditScore")}</th>
                                <th className="px-4 py-3 text-center">{t("tiers.columns.allowLoan")}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {selectedVersion.configuration.tiers.map((tier, idx) => {
                                const badgeClass =
                                  STATUS_BADGE_CLASSES[tier.resultingStatus] ??
                                  "border-border bg-muted text-foreground";

                                return (
                                  <tr className="transition-colors hover:bg-muted/20" key={tier.id || idx}>
                                    <td className="px-4 py-3 text-foreground">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-semibold text-xs">
                                          {formatTierName(tier.id, locale)}
                                        </span>
                                        <span className="font-mono text-[10px] text-muted-foreground">
                                          ({tier.id})
                                        </span>
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 font-medium text-foreground">
                                      {formatDaysRange(tier.minOverdueDays, tier.maxOverdueDays, t)}
                                    </td>
                                    <td className="px-4 py-3">
                                      <Badge
                                        className={cn("px-2 py-0.5 text-xs font-normal", badgeClass)}
                                        variant="outline"
                                      >
                                        {getStatusLabel(tier.resultingStatus)}
                                      </Badge>
                                    </td>
                                    <td className="px-4 py-3 text-center font-mono font-semibold">
                                      <Badge
                                        className={cn(
                                          "px-2 py-0.5 text-xs font-semibold",
                                          tier.creditScorePenalty < 0
                                            ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                            : "border-border bg-muted/40 text-muted-foreground",
                                        )}
                                        variant="outline"
                                      >
                                        {t("tiers.scorePenalty", {
                                          score:
                                            tier.creditScorePenalty > 0
                                              ? `+${tier.creditScorePenalty}`
                                              : tier.creditScorePenalty,
                                        })}
                                      </Badge>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      {tier.allowNewLoan ? (
                                        <Badge
                                          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                          variant="outline"
                                        >
                                          {t("tiers.allowed")}
                                        </Badge>
                                      ) : (
                                        <Badge
                                          className="border-destructive/30 bg-destructive/10 text-destructive font-medium"
                                          variant="outline"
                                        >
                                          {t("tiers.blocked")}
                                        </Badge>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </Card>
                    ) : null}

                    {/* Section 4: Extra Configuration (If unexpected fields exist) */}
                    {extraConfigEntries.length > 0 ? (
                      <Card className="border shadow-2xs">
                        <CardHeader className="border-b border-border/80 p-4">
                          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                            <Info className="h-4 w-4 text-muted-foreground" />
                            <span>
                              {t("extraConfig.title", {
                                count: extraConfigEntries.length,
                              })}
                            </span>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="p-4">
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {extraConfigEntries.map(([k, v]) => (
                              <div
                                className="flex items-center justify-between rounded-md border border-border/60 bg-muted/20 p-2 text-xs"
                                key={k}
                              >
                                <span className="font-mono text-muted-foreground">{k}</span>
                                <span className="font-medium text-foreground">
                                  {typeof v === "object" ? JSON.stringify(v) : String(v ?? "—")}
                                </span>
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    ) : null}
                  </>
                ) : (
                  <div className="rounded-lg border border-dashed border-border p-12 text-center text-muted-foreground">
                    <FileClock className="mx-auto h-10 w-10 text-muted-foreground/40" />
                    <p className="mt-2 text-sm font-semibold text-foreground">
                      {t("detail.noSelectedTitle")}
                    </p>
                    <p className="mt-1 text-xs">
                      {t("detail.noSelectedDescription")}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* TAB 2: Observed Loan Snapshots */}
          {activeTab === "snapshots" ? (
            <Card className="border shadow-2xs">
              <CardHeader className="border-b border-border/80 p-4">
                <CardTitle className="text-sm font-semibold text-foreground">
                  {t("snapshots.title")}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {t("snapshots.description")}
                </p>
              </CardHeader>

              <div className="overflow-x-auto">
                {data?.snapshots && data.snapshots.length > 0 ? (
                  <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <th className="w-12 px-4 py-3 text-center">{t("snapshots.columns.index")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.overdueRule")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.platformFee")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.loanRisk")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.disbursement")}</th>
                        <th className="px-4 py-3 text-right">{t("snapshots.columns.loanCount")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.firstObserved")}</th>
                        <th className="px-4 py-3">{t("snapshots.columns.lastObserved")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.snapshots.map((snap, idx) => (
                        <tr className="transition-colors hover:bg-muted/20" key={idx}>
                          <td className="px-4 py-3 text-center font-mono text-muted-foreground">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3 font-medium text-foreground">
                            {snap._id.overdueRule ? (
                              <div className="flex items-center gap-1.5">
                                <Badge className="text-[11px] font-normal" variant="outline">
                                  {formatPolicyVersionName(snap._id.overdueRule, locale)}
                                </Badge>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  ({snap._id.overdueRule})
                                </span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-foreground">
                            {snap._id.platformFeeVersion != null && snap._id.platformFeeVersion !== "" ? (
                              <Badge
                                className="font-mono text-[11px] font-normal"
                                title={String(snap._id.platformFeeVersion)}
                                variant="outline"
                              >
                                {formatGenericPolicyCode(snap._id.platformFeeVersion, locale)}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-foreground">
                            {snap._id.loanRiskVersion ? (
                              <Badge
                                className="font-mono text-[11px] font-normal"
                                title={snap._id.loanRiskVersion}
                                variant="outline"
                              >
                                {formatGenericPolicyCode(snap._id.loanRiskVersion, locale)}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-foreground">
                            {snap._id.disbursementPolicyVersion ? (
                              <Badge
                                className="font-mono text-[11px] font-normal"
                                title={snap._id.disbursementPolicyVersion}
                                variant="outline"
                              >
                                {formatGenericPolicyCode(snap._id.disbursementPolicyVersion, locale)}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-foreground">
                            {snap.loanCount.toLocaleString(locale === "vi" ? "vi-VN" : "en-US")}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {formatDate(snap.firstObserved)}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {formatDate(snap.lastObserved)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    {t("snapshots.empty")}
                  </div>
                )}
              </div>
            </Card>
          ) : null}

          {/* Audit Warnings Box */}
          {data?.warnings && data.warnings.length > 0 ? (
            <div className="rounded-lg border border-border/80 bg-muted/20 p-3.5 text-xs text-muted-foreground space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <Info className="h-3.5 w-3.5 text-primary" />
                <span>{t("audit.title")}</span>
              </div>
              <ul className="list-inside list-disc space-y-0.5 text-[11px]">
                {data.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
