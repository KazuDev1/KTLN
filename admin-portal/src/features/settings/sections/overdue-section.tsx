"use client";

import { useRef, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { Input } from "@/components/ui/input";
import { ViDecimalInput, VndInput } from "@/components/ui/localized-number-input";
import { Button } from "@/components/ui/button";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";
import { fractionToPercentage, percentageToFraction } from "./early-settlement-form";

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
  return Number(Math.min(LATE_INTEREST_FACTOR_MAX, Math.max(0, value)).toFixed(10));
}

function withoutDerivedThresholds<T extends object>(value: T): Omit<T, "penaltyStartAfterDays" | "defaultAfterDays"> {
  const editable = { ...value } as Record<string, unknown>;
  delete editable.penaltyStartAfterDays;
  delete editable.defaultAfterDays;
  return editable as Omit<T, "penaltyStartAfterDays" | "defaultAfterDays">;
}

export function OverdueSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<OverdueSettings | null>(null);
  const [saved, setSaved] = useState<OverdueSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty = useMemo(
    () => value !== null && saved !== null && JSON.stringify(value) !== JSON.stringify(saved),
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
    return () => { cancelled = true; };
  }, [accessToken, t, loadAttempt]);

  const updatePolicy = <K extends keyof OverdueSettings>(field: K, next: OverdueSettings[K]) => {
    setValue((current) => {
      if (!current) return current;
      return { ...current, [field]: next };
    });
    setError(null);
  };

  const updateTier = <K extends keyof Tier>(index: number, field: K, next: Tier[K]) => {
    setValue((current) => current ? {
      ...current,
      tiers: current.tiers.map((tier, tierIndex) =>
        tierIndex === index ? { ...tier, [field]: next } : tier,
      ),
    } : current);
    setError(null);
  };

  const addTier = () => {
    setValue((current) => {
      if (!current || current.tiers.length >= 20) return current;
      const previous = current.tiers[current.tiers.length - 1];
      const nextMin = previous.maxOverdueDays === null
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
          { ...previous, maxOverdueDays: nextMin - 1, resultingStatus: "CRITICAL" },
          next,
        ],
      };
    });
    setError(null);
  };

  const removeTier = (index: number) => {
    setValue((current) => {
      if (!current || current.tiers.length <= 1) return current;
      const tiers = current.tiers.filter((_, tierIndex) => tierIndex !== index);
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
        value as OverdueSettings & { penaltyStartAfterDays?: number; defaultAfterDays?: number },
      );
      const response = await saveSettingsSection(
        accessToken,
        "overdue",
        policyPayload as unknown as Record<string, unknown>,
      );
      const updated = withoutDerivedThresholds(response.value as unknown as OverdueSettings & {
        penaltyStartAfterDays?: number;
        defaultAfterDays?: number;
      });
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
    return <SectionCard title={t("overdue.title")}>
      <p className="text-sm text-muted-foreground">{error ?? t("overdue.loading")}</p>
    {error && <Button variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Thử lại</Button>}
    </SectionCard>;
  }

  const penaltyStartDay = value.gracePeriodDays + 1;
  const defaultStartDay = value.tiers.find((tier) => tier.resultingStatus === "DEFAULTED")?.minOverdueDays ?? null;

  return <div className="space-y-5">
    <SectionCard title={t("overdue.title")} description={t("overdue.description")}>
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">Mặc định dừng lãi thường và phí phạt khi chuyển DEFAULTED. Tắt một cờ sẽ cho phép thành phần tương ứng tiếp tục phát sinh sau ngưỡng nợ xấu; việc thu hồi nghĩa vụ đã phát sinh vẫn tiếp tục.</p>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={value.enabled}
            onChange={(event) => updatePolicy("enabled", event.target.checked)}
          />
          <span>
            <span className="block font-medium">{t("overdue.enabled")}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{t("overdue.enabledNote")}</span>
          </span>
        </label>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b border-border text-muted-foreground">
              <th className="pb-2 pr-2">{t("overdue.tier")}</th>
              <th className="pb-2 pr-2">{t("overdue.fromDay")}</th>
              <th className="pb-2 pr-2">{t("overdue.toDay")}</th>
              <th className="pb-2 pr-2">{t("overdue.status")}</th>
              <th className="pb-2">{t("overdue.actions")}</th>
            </tr></thead>
            <tbody>{value.tiers.map((tier, index) => {
              const tierLabel = t("overdue.tierLabel", { number: index + 1 });
              return <tr key={tier.id} className="border-b border-border last:border-0">
                <td className="py-3 pr-2 font-medium">{tierLabel}</td>
                <td className="py-3 pr-2"><Input aria-label={t("overdue.fromDayAria", { tier: tierLabel })} type="number" min={1} step={1} disabled={!value.enabled} value={tier.minOverdueDays} onChange={(event) => updateTier(index, "minOverdueDays", Number(event.target.value))} /></td>
                <td className="py-3 pr-2"><Input aria-label={t("overdue.toDayAria", { tier: tierLabel })} type="number" min={1} step={1} disabled={!value.enabled} placeholder={t("overdue.unlimited")} value={tier.maxOverdueDays ?? ""} onChange={(event) => updateTier(index, "maxOverdueDays", numericInput(event.target.value, true))} /></td>
                <td className="py-3 pr-2"><select aria-label={t("overdue.statusAria", { tier: tierLabel })} disabled={!value.enabled} className="h-10 w-full rounded-md border border-input bg-card px-2 disabled:opacity-50" value={tier.resultingStatus} onChange={(event) => updateTier(index, "resultingStatus", event.target.value as RepaymentStatus)}>
                  {statusOptions.map((status) => <option key={status} value={status}>{t(`overdue.statusLabels.${status}`)}</option>)}
                </select></td>
                <td className="py-3"><Button type="button" variant="outline" size="sm" disabled={!value.enabled || value.tiers.length <= 1} onClick={() => removeTier(index)}>{t("overdue.removeTier")}</Button></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <Button type="button" variant="outline" disabled={!value.enabled || value.tiers.length >= 20} onClick={addTier}>{t("overdue.addTier")}</Button>

        <label className="block max-w-xl space-y-2 text-sm font-medium">
          <span>{t("overdue.gracePeriodDays")}</span>
          <Input aria-label={t("overdue.gracePeriodDays")} type="number" min={0} max={365} step={1} value={value.gracePeriodDays} onChange={(event) => updatePolicy("gracePeriodDays", Number(event.target.value))} />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>{t("overdue.penaltyStartAfterDays")}</span>
            <Input aria-label={t("overdue.penaltyStartAfterDays")} type="number" min={1} max={3650} step={1} disabled value={penaltyStartDay} />
            <span className="block text-xs font-normal text-muted-foreground">{t("overdue.penaltyStartHelp")}</span>
          </label>
          <label className="space-y-1 text-sm font-medium"><span>{t("overdue.defaultAfterDays")}</span>
            <Input aria-label={t("overdue.defaultAfterDays")} type="number" min={Math.max(2, penaltyStartDay)} max={3650} step={1} disabled value={defaultStartDay ?? ""} />
            <span className="block text-xs font-normal text-muted-foreground">{t("overdue.defaultAfterHelp")}</span>
          </label>
        </div>
      </div>
    </SectionCard>

    <SectionCard title={t("overdue.penaltyTitle")} description={t("overdue.penaltyDescription")}>
      <div className="space-y-5">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={value.penaltyEnabled}
            onChange={(event) => updatePolicy("penaltyEnabled", event.target.checked)}
          />
          <span>
            <span className="block font-medium">{t("overdue.penaltyEnabled")}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{t("overdue.penaltyEnabledNote")}</span>
          </span>
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm"><span>{t("overdue.principalRateMultiplier")}</span>
            <ViDecimalInput aria-label={t("overdue.principalRateMultiplier")} disabled={!value.penaltyEnabled} value={value.overduePrincipalRateMultiplier} onValueChange={(next) => updatePolicy("overduePrincipalRateMultiplier", next ?? 0)} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.lateInterestRate")}</span>
            <ViDecimalInput
              aria-label={t("overdue.lateInterestRate")}
              disabled={!value.penaltyEnabled}
              min={0}
              max={fractionToPercentage(LATE_INTEREST_FACTOR_MAX)}
              step={0.01}
              value={fractionToPercentage(value.lateInterestAnnualRate)}
              onValueChange={(next) => updatePolicy("lateInterestAnnualRate", normalizeLateInterestFactor(percentageToFraction(next)))}
            />
            <span className="block text-xs text-muted-foreground">{t("overdue.lateInterestRateHelp")}</span>
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.capPercent")}</span>
            <ViDecimalInput aria-label={t("overdue.capPercent")} disabled={!value.penaltyEnabled} placeholder={t("overdue.noCap")} value={value.maxOverdueChargePercent} onValueChange={(next) => updatePolicy("maxOverdueChargePercent", next)} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.capAmount")}</span>
            <VndInput aria-label={t("overdue.capAmount")} disabled={!value.penaltyEnabled} placeholder={t("overdue.noCap")} value={value.maxOverdueChargeAmount} onValueChange={(next) => updatePolicy("maxOverdueChargeAmount", next)} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.penaltyBase")}</span>
            <select aria-label={t("overdue.penaltyBase")} className="h-10 w-full rounded-md border border-input bg-card px-2" value={value.penaltyBase} onChange={(event) => updatePolicy("penaltyBase", event.target.value as OverdueSettings["penaltyBase"])}>
              <option value="INSTALLMENT_REMAINING">{t("overdue.penaltyBaseInstallment")}</option>
              <option value="LOAN_PRINCIPAL_OUTSTANDING">{t("overdue.penaltyBaseLoan")}</option>
            </select>
            <span className="block text-xs text-muted-foreground">{t("overdue.penaltyBaseHelp")}</span>
          </label>
        </div>
        <div className="space-y-3 text-sm">
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4" checked={value.stopNormalInterestAtDefault} onChange={(event) => updatePolicy("stopNormalInterestAtDefault", event.target.checked)} /><span>{t("overdue.stopNormalInterestAtDefault")}</span></label>
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4" checked={value.stopPenaltyAtDefault} onChange={(event) => updatePolicy("stopPenaltyAtDefault", event.target.checked)} /><span>{t("overdue.stopPenaltyAtDefault")}</span></label>
        </div>
      </div>
    </SectionCard>

    {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
    {isDirty ? <SettingsSaveBar onSave={save} onDiscard={() => { setValue(saved); setError(null); }} isSaving={isSaving} /> : null}
    {!isDirty ? <Button variant="outline" disabled>{t("overdue.saved")}</Button> : null}
    <p className="text-xs text-muted-foreground">{t("overdue.versionNote", { version: value.revision, legalVersion: value.legalPolicyVersion })}</p>
  </div>;
}
