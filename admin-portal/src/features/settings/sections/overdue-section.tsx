"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ViDecimalInput,
  VndInput,
} from "@/components/ui/localized-number-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-context";
import { semanticBadgeClass } from "@/lib/status-badge";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import {
  InputGroupSuffix,
  PolicyNotice,
  SettingsField,
  SettingsGroup,
  SettingsLoadingSkeleton,
  SettingsRow,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import {
  getSettingsSection,
  saveSettingsSection,
} from "../services/settings-api";
import {
  fractionToPercentage,
  percentageToFraction,
} from "./early-settlement-form";

type RepaymentStatus =
  | "OVERDUE"
  | "DELINQUENT"
  | "SERIOUS_DELINQUENT"
  | "CRITICAL"
  | "DEFAULTED";

type Tier = {
  id: string;
  minOverdueDays: number;
  maxOverdueDays: number | null;
  resultingStatus: RepaymentStatus;
};

type OverdueSettings = {
  revision: number;
  tierRuleVersion: string;
  legalPolicyVersion: string;
  enabled: boolean;
  penaltyEnabled: boolean;
  tiers: Tier[];
  overduePrincipalRateMultiplier: number;
  lateInterestAnnualRate: number;
  maxOverdueChargePercent: number | null;
  maxOverdueChargeAmount: number | null;
  gracePeriodDays: number;
  penaltyBase: "INSTALLMENT_REMAINING" | "LOAN_PRINCIPAL_OUTSTANDING";
  stopNormalInterestAtDefault: boolean;
  stopPenaltyAtDefault: boolean;
};

const statusOptions: RepaymentStatus[] = [
  "OVERDUE",
  "DELINQUENT",
  "SERIOUS_DELINQUENT",
  "CRITICAL",
  "DEFAULTED",
];

function numericInput(value: string, nullable = false) {
  return nullable && value.trim() === "" ? null : Number(value);
}

const LATE_INTEREST_FACTOR_MAX = 0.1;

function normalizeLateInterestFactor(value: number | null) {
  if (value == null || !Number.isFinite(value)) return 0;
  return Number(
    Math.min(LATE_INTEREST_FACTOR_MAX, Math.max(0, value)).toFixed(10),
  );
}

function withoutDerivedThresholds<T extends object>(
  value: T,
): Omit<T, "penaltyStartAfterDays" | "defaultAfterDays"> {
  const editable = { ...value } as Record<string, unknown>;
  delete editable.penaltyStartAfterDays;
  delete editable.defaultAfterDays;
  return editable as Omit<T, "penaltyStartAfterDays" | "defaultAfterDays">;
}

export function OverdueSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<OverdueSettings | null>(null);
  const [saved, setSaved] = useState<OverdueSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty = useMemo(
    () =>
      value !== null &&
      saved !== null &&
      JSON.stringify(value) !== JSON.stringify(saved),
    [value, saved],
  );

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, "overdue")
      .then((response) => {
        if (cancelled) return;
        const loaded = response.value as unknown as OverdueSettings & {
          penaltyStartAfterDays?: number;
          defaultAfterDays?: number;
        };
        const normalized = withoutDerivedThresholds(loaded);
        setValue(normalized);
        setSaved(normalized);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) setError(caught.message || t("overdue.loadError"));
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const updatePolicy = <K extends keyof OverdueSettings>(
    field: K,
    next: OverdueSettings[K],
  ) => {
    setValue((current) => {
      if (!current) return current;
      return { ...current, [field]: next };
    });
    setError(null);
  };

  const updateTier = <K extends keyof Tier>(
    index: number,
    field: K,
    next: Tier[K],
  ) => {
    setValue((current) =>
      current
        ? {
            ...current,
            tiers: current.tiers.map((tier, tierIndex) =>
              tierIndex === index ? { ...tier, [field]: next } : tier,
            ),
          }
        : current,
    );
    setError(null);
  };

  const addTier = () => {
    setValue((current) => {
      if (!current || current.tiers.length >= 20) return current;
      const previous = current.tiers[current.tiers.length - 1];
      const nextMin =
        previous.maxOverdueDays === null
          ? previous.minOverdueDays + 1
          : previous.maxOverdueDays + 1;
      const next: Tier = {
        id: `tier-${Date.now()}`,
        minOverdueDays: nextMin,
        maxOverdueDays: null,
        resultingStatus: "DEFAULTED",
      };
      return {
        ...current,
        tiers: [
          ...current.tiers.slice(0, -1),
          {
            ...previous,
            maxOverdueDays: nextMin - 1,
            resultingStatus: "CRITICAL",
          },
          next,
        ],
      };
    });
    setError(null);
  };

  const removeTier = (index: number) => {
    setValue((current) => {
      if (!current || current.tiers.length <= 1) return current;
      const tiers = current.tiers.filter(
        (_, tierIndex) => tierIndex !== index,
      );
      if (index === current.tiers.length - 1) {
        const last = tiers[tiers.length - 1];
        tiers[tiers.length - 1] = {
          ...last,
          maxOverdueDays: null,
          resultingStatus: "DEFAULTED",
        };
      }
      return { ...current, tiers };
    });
    setError(null);
  };

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const policyPayload = withoutDerivedThresholds(
        value as OverdueSettings & {
          penaltyStartAfterDays?: number;
          defaultAfterDays?: number;
        },
      );
      const response = await saveSettingsSection(
        accessToken,
        "overdue",
        policyPayload as unknown as Record<string, unknown>,
      );
      const updated = withoutDerivedThresholds(
        response.value as unknown as OverdueSettings & {
          penaltyStartAfterDays?: number;
          defaultAfterDays?: number;
        },
      );
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("overdue.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("overdue.saveError");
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
          <AlertTitle>{t("overdue.title")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    return <SettingsLoadingSkeleton rows={5} />;
  }

  const penaltyStartDay = value.gracePeriodDays + 1;
  const defaultStartDay =
    value.tiers.find((tier) => tier.resultingStatus === "DEFAULTED")
      ?.minOverdueDays ?? null;

  return (
    <div className="space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("overdue.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* Section 1: Phân loại trạng thái & bậc quá hạn */}
      <SettingsSection
        title={t("overdue.title")}
        description={t("overdue.description")}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[11px]">
              v{value.revision}
            </Badge>
            <Badge
              variant="outline"
              className={semanticBadgeClass(
                value.enabled ? "ACTIVE" : "DISABLED",
              )}
            >
              {value.enabled ? "Đang bật" : "Đang tắt"}
            </Badge>
          </div>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!value.enabled || value.tiers.length >= 20 || isSaving}
            onClick={addTier}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("overdue.addTier")}
          </Button>
        }
      >
        <div className="space-y-5">
          <SettingsRow
            htmlFor="overdue-enabled-switch"
            title={t("overdue.enabled")}
            description={t("overdue.enabledNote")}
          >
            <Switch
              id="overdue-enabled-switch"
              aria-label={t("overdue.enabled")}
              checked={value.enabled}
              disabled={isSaving}
              onCheckedChange={(checked) => updatePolicy("enabled", checked)}
            />
          </SettingsRow>

          <div className="overflow-hidden rounded-lg border border-border">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead className="w-28">{t("overdue.tier")}</TableHead>
                  <TableHead className="w-40">{t("overdue.fromDay")}</TableHead>
                  <TableHead className="w-44">{t("overdue.toDay")}</TableHead>
                  <TableHead>{t("overdue.status")}</TableHead>
                  <TableHead className="w-20 text-right">
                    {t("overdue.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {value.tiers.map((tier, index) => {
                  const tierLabel = t("overdue.tierLabel", {
                    number: index + 1,
                  });
                  return (
                    <TableRow key={tier.id}>
                      <TableCell className="font-medium text-foreground">
                        {tierLabel}
                      </TableCell>
                      <TableCell>
                        <InputGroupSuffix suffix="ngày" className="max-w-[140px]">
                          <Input
                            aria-label={t("overdue.fromDayAria", {
                              tier: tierLabel,
                            })}
                            type="number"
                            min={1}
                            step={1}
                            className="text-right tabular-nums"
                            disabled={!value.enabled || isSaving}
                            value={tier.minOverdueDays}
                            onChange={(event) =>
                              updateTier(
                                index,
                                "minOverdueDays",
                                Number(event.target.value),
                              )
                            }
                          />
                        </InputGroupSuffix>
                      </TableCell>
                      <TableCell>
                        <InputGroupSuffix suffix="ngày" className="max-w-[160px]">
                          <Input
                            aria-label={t("overdue.toDayAria", {
                              tier: tierLabel,
                            })}
                            type="number"
                            min={1}
                            step={1}
                            className="text-right tabular-nums"
                            disabled={!value.enabled || isSaving}
                            placeholder={t("overdue.unlimited")}
                            value={tier.maxOverdueDays ?? ""}
                            onChange={(event) =>
                              updateTier(
                                index,
                                "maxOverdueDays",
                                numericInput(event.target.value, true),
                              )
                            }
                          />
                        </InputGroupSuffix>
                      </TableCell>
                      <TableCell>
                        <Select
                          disabled={!value.enabled || isSaving}
                          value={tier.resultingStatus}
                          onValueChange={(nextStatus) =>
                            updateTier(
                              index,
                              "resultingStatus",
                              nextStatus as RepaymentStatus,
                            )
                          }
                        >
                          <SelectTrigger
                            aria-label={t("overdue.statusAria", {
                              tier: tierLabel,
                            })}
                            className="h-9 w-full min-w-[210px] text-sm"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {statusOptions.map((status) => (
                              <SelectItem key={status} value={status}>
                                {t(`overdue.statusLabels.${status}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={t("overdue.removeTier")}
                          title={t("overdue.removeTier")}
                          disabled={
                            !value.enabled ||
                            value.tiers.length <= 1 ||
                            isSaving
                          }
                          onClick={() => removeTier(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      </SettingsSection>

      {/* Section 2: Thời gian ân hạn & Ngưỡng dẫn xuất */}
      <SettingsSection
        title="Thời gian ân hạn & Ngưỡng tự động"
        description="Thiết lập số ngày ân hạn trước khi bắt đầu tính phí phạt và đối chiếu ngưỡng chuyển nợ xấu nội bộ."
      >
        <div className="space-y-5">
          <SettingsField
            htmlFor="overdue-grace-period"
            label={t("overdue.gracePeriodDays")}
            className="max-w-xs"
          >
            <InputGroupSuffix suffix="ngày">
              <Input
                id="overdue-grace-period"
                aria-label={t("overdue.gracePeriodDays")}
                type="number"
                min={0}
                max={365}
                step={1}
                className="text-right tabular-nums"
                disabled={isSaving}
                value={value.gracePeriodDays}
                onChange={(event) =>
                  updatePolicy("gracePeriodDays", Number(event.target.value))
                }
              />
            </InputGroupSuffix>
          </SettingsField>

          <div className="grid max-w-3xl gap-4 md:grid-cols-2">
            <SettingsField
              htmlFor="overdue-penalty-start"
              label={t("overdue.penaltyStartAfterDays")}
              description={t("overdue.penaltyStartHelp")}
            >
              <InputGroupSuffix suffix="ngày">
                <Input
                  id="overdue-penalty-start"
                  aria-label={t("overdue.penaltyStartAfterDays")}
                  type="number"
                  min={1}
                  max={3650}
                  step={1}
                  className="text-right tabular-nums"
                  disabled
                  value={penaltyStartDay}
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="overdue-default-after"
              label={t("overdue.defaultAfterDays")}
              description={t("overdue.defaultAfterHelp")}
            >
              <InputGroupSuffix suffix="ngày">
                <Input
                  id="overdue-default-after"
                  aria-label={t("overdue.defaultAfterDays")}
                  type="number"
                  min={Math.max(2, penaltyStartDay)}
                  max={3650}
                  step={1}
                  className="text-right tabular-nums"
                  disabled
                  value={defaultStartDay ?? ""}
                />
              </InputGroupSuffix>
            </SettingsField>
          </div>
        </div>
      </SettingsSection>

      {/* Section 3: Phí phạt và nghĩa vụ quá hạn */}
      <SettingsSection
        title={t("overdue.penaltyTitle")}
        description={t("overdue.penaltyDescription")}
        badge={
          <Badge
            variant="outline"
            className={semanticBadgeClass(
              value.penaltyEnabled ? "ACTIVE" : "DISABLED",
            )}
          >
            {value.penaltyEnabled ? "Đang bật" : "Đang tắt"}
          </Badge>
        }
      >
        <div className="space-y-5">
          <SettingsRow
            htmlFor="overdue-penalty-enabled"
            title={t("overdue.penaltyEnabled")}
            description={t("overdue.penaltyEnabledNote")}
          >
            <Switch
              id="overdue-penalty-enabled"
              aria-label={t("overdue.penaltyEnabled")}
              checked={value.penaltyEnabled}
              disabled={isSaving}
              onCheckedChange={(checked) =>
                updatePolicy("penaltyEnabled", checked)
              }
            />
          </SettingsRow>

          <div className="grid max-w-4xl gap-4 md:grid-cols-2">
            <SettingsField
              htmlFor="overdue-principal-multiplier"
              label={t("overdue.principalRateMultiplier")}
            >
              <InputGroupSuffix suffix="×">
                <ViDecimalInput
                  id="overdue-principal-multiplier"
                  aria-label={t("overdue.principalRateMultiplier")}
                  className="text-right tabular-nums"
                  disabled={!value.penaltyEnabled || isSaving}
                  value={value.overduePrincipalRateMultiplier}
                  onValueChange={(next) =>
                    updatePolicy("overduePrincipalRateMultiplier", next ?? 0)
                  }
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="overdue-late-interest-rate"
              label={t("overdue.lateInterestRate")}
              description={t("overdue.lateInterestRateHelp")}
            >
              <InputGroupSuffix suffix="%/năm">
                <ViDecimalInput
                  id="overdue-late-interest-rate"
                  aria-label={t("overdue.lateInterestRate")}
                  className="text-right tabular-nums"
                  disabled={!value.penaltyEnabled || isSaving}
                  min={0}
                  max={fractionToPercentage(LATE_INTEREST_FACTOR_MAX)}
                  step={0.01}
                  value={fractionToPercentage(value.lateInterestAnnualRate)}
                  onValueChange={(next) =>
                    updatePolicy(
                      "lateInterestAnnualRate",
                      normalizeLateInterestFactor(percentageToFraction(next)),
                    )
                  }
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="overdue-cap-percent"
              label={t("overdue.capPercent")}
            >
              <InputGroupSuffix suffix="%">
                <ViDecimalInput
                  id="overdue-cap-percent"
                  aria-label={t("overdue.capPercent")}
                  className="text-right tabular-nums"
                  disabled={!value.penaltyEnabled || isSaving}
                  placeholder={t("overdue.noCap")}
                  value={value.maxOverdueChargePercent}
                  onValueChange={(next) =>
                    updatePolicy("maxOverdueChargePercent", next)
                  }
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="overdue-cap-amount"
              label={t("overdue.capAmount")}
            >
              <InputGroupSuffix suffix="VND">
                <VndInput
                  id="overdue-cap-amount"
                  aria-label={t("overdue.capAmount")}
                  className="text-right tabular-nums"
                  disabled={!value.penaltyEnabled || isSaving}
                  placeholder={t("overdue.noCap")}
                  value={value.maxOverdueChargeAmount}
                  onValueChange={(next) =>
                    updatePolicy("maxOverdueChargeAmount", next)
                  }
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="overdue-penalty-base"
              label={t("overdue.penaltyBase")}
              description={t("overdue.penaltyBaseHelp")}
              className="md:col-span-2 max-w-xl"
            >
              <Select
                disabled={isSaving}
                value={value.penaltyBase}
                onValueChange={(next) =>
                  updatePolicy(
                    "penaltyBase",
                    next as OverdueSettings["penaltyBase"],
                  )
                }
              >
                <SelectTrigger
                  id="overdue-penalty-base"
                  aria-label={t("overdue.penaltyBase")}
                  className="h-9 w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INSTALLMENT_REMAINING">
                    {t("overdue.penaltyBaseInstallment")}
                  </SelectItem>
                  <SelectItem value="LOAN_PRINCIPAL_OUTSTANDING">
                    {t("overdue.penaltyBaseLoan")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </SettingsField>
          </div>

          <SettingsGroup className="max-w-3xl border-t border-border pt-2">
            <SettingsRow
              htmlFor="stop-normal-interest-default"
              title={t("overdue.stopNormalInterestAtDefault")}
            >
              <Switch
                id="stop-normal-interest-default"
                aria-label={t("overdue.stopNormalInterestAtDefault")}
                checked={value.stopNormalInterestAtDefault}
                disabled={isSaving}
                onCheckedChange={(checked) =>
                  updatePolicy("stopNormalInterestAtDefault", checked)
                }
              />
            </SettingsRow>
            <SettingsRow
              htmlFor="stop-penalty-default"
              title={t("overdue.stopPenaltyAtDefault")}
            >
              <Switch
                id="stop-penalty-default"
                aria-label={t("overdue.stopPenaltyAtDefault")}
                checked={value.stopPenaltyAtDefault}
                disabled={isSaving}
                onCheckedChange={(checked) =>
                  updatePolicy("stopPenaltyAtDefault", checked)
                }
              />
            </SettingsRow>
          </SettingsGroup>
        </div>
      </SettingsSection>

      <PolicyNotice variant="info" title="Lưu ý xử lý khi chuyển nợ xấu">
        Mặc định dừng lãi thường và phí phạt khi chuyển DEFAULTED. Tắt một cờ sẽ
        cho phép thành phần tương ứng tiếp tục phát sinh sau ngưỡng nợ xấu; việc
        thu hồi nghĩa vụ đã phát sinh vẫn tiếp tục. (
        {t("overdue.versionNote", {
          version: value.revision,
          legalVersion: value.legalPolicyVersion,
        })}
        )
      </PolicyNotice>

      {isDirty ? (
        <SettingsSaveBar
          onSave={() => void save()}
          onDiscard={() => {
            setValue(saved);
            setError(null);
          }}
          isSaving={isSaving}
        />
      ) : null}
    </div>
  );
}
