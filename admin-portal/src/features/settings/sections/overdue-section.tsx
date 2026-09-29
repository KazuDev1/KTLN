"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";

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
  penaltyStartAfterDays: number;
  defaultAfterDays: number;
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

export function OverdueSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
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
        const loaded = response.value as unknown as OverdueSettings;
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) setError(caught.message || t("overdue.loadError"));
      });
    return () => { cancelled = true; };
  }, [accessToken, t]);

  const updatePolicy = <K extends keyof OverdueSettings>(field: K, next: OverdueSettings[K]) => {
    setValue((current) => current ? { ...current, [field]: next } : current);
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
    if (!accessToken || !value) return;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(
        accessToken,
        "overdue",
        value as unknown as Record<string, unknown>,
      );
      const updated = response.value as unknown as OverdueSettings;
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("overdue.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("overdue.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      setIsSaving(false);
    }
  };

  if (!value) {
    return <SectionCard title={t("overdue.title")}>
      <p className="text-sm text-muted-foreground">{error ?? t("overdue.loading")}</p>
    </SectionCard>;
  }

  return <div className="space-y-5">
    <SectionCard title={t("overdue.title")} description={t("overdue.description")}>
      <div className="space-y-5">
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
            <tbody>{value.tiers.map((tier, index) => <tr key={tier.id} className="border-b border-border last:border-0">
              <td className="py-3 pr-2 font-medium">{tier.id}</td>
              <td className="py-3 pr-2"><Input aria-label={t("overdue.fromDayAria", { tier: tier.id })} type="number" min={1} step={1} disabled={!value.enabled} value={tier.minOverdueDays} onChange={(event) => updateTier(index, "minOverdueDays", Number(event.target.value))} /></td>
              <td className="py-3 pr-2"><Input aria-label={t("overdue.toDayAria", { tier: tier.id })} type="number" min={1} step={1} disabled={!value.enabled} placeholder={t("overdue.unlimited")} value={tier.maxOverdueDays ?? ""} onChange={(event) => updateTier(index, "maxOverdueDays", numericInput(event.target.value, true))} /></td>
              <td className="py-3 pr-2"><select aria-label={t("overdue.statusAria", { tier: tier.id })} disabled={!value.enabled} className="h-10 w-full rounded-md border border-input bg-card px-2 disabled:opacity-50" value={tier.resultingStatus} onChange={(event) => updateTier(index, "resultingStatus", event.target.value as RepaymentStatus)}>
                {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
              </select></td>
              <td className="py-3"><Button type="button" variant="outline" size="sm" disabled={!value.enabled || value.tiers.length <= 1} onClick={() => removeTier(index)}>{t("overdue.removeTier")}</Button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <Button type="button" variant="outline" disabled={!value.enabled || value.tiers.length >= 20} onClick={addTier}>{t("overdue.addTier")}</Button>

        <label className="block max-w-xl space-y-2 text-sm font-medium">
          <span>{t("overdue.gracePeriodDays")}</span>
          <Input aria-label={t("overdue.gracePeriodDays")} type="number" min={0} max={365} step={1} value={value.gracePeriodDays} onChange={(event) => updatePolicy("gracePeriodDays", Number(event.target.value))} />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>{t("overdue.penaltyStartAfterDays")}</span>
            <Input aria-label={t("overdue.penaltyStartAfterDays")} type="number" min={1} max={3650} step={1} value={value.penaltyStartAfterDays} onChange={(event) => updatePolicy("penaltyStartAfterDays", Number(event.target.value))} />
          </label>
          <label className="space-y-1 text-sm font-medium"><span>{t("overdue.defaultAfterDays")}</span>
            <Input aria-label={t("overdue.defaultAfterDays")} type="number" min={2} max={3650} step={1} value={value.defaultAfterDays} onChange={(event) => updatePolicy("defaultAfterDays", Number(event.target.value))} />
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
            <Input aria-label={t("overdue.principalRateMultiplier")} type="number" min={0} max={1.5} step={0.01} disabled={!value.penaltyEnabled} value={value.overduePrincipalRateMultiplier} onChange={(event) => updatePolicy("overduePrincipalRateMultiplier", Number(event.target.value))} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.lateInterestRate")}</span>
            <Input aria-label={t("overdue.lateInterestRate")} type="number" min={0} max={10} step={0.01} disabled={!value.penaltyEnabled} value={value.lateInterestAnnualRate * 100} onChange={(event) => updatePolicy("lateInterestAnnualRate", Number(event.target.value) / 100)} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.capPercent")}</span>
            <Input aria-label={t("overdue.capPercent")} type="number" min={0} max={100} step={0.01} disabled={!value.penaltyEnabled} placeholder={t("overdue.noCap")} value={value.maxOverdueChargePercent ?? ""} onChange={(event) => updatePolicy("maxOverdueChargePercent", numericInput(event.target.value, true))} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.capAmount")}</span>
            <Input aria-label={t("overdue.capAmount")} type="number" min={0} step={1} disabled={!value.penaltyEnabled} placeholder={t("overdue.noCap")} value={value.maxOverdueChargeAmount ?? ""} onChange={(event) => updatePolicy("maxOverdueChargeAmount", numericInput(event.target.value, true))} />
          </label>
          <label className="space-y-1 text-sm"><span>{t("overdue.penaltyBase")}</span>
            <select aria-label={t("overdue.penaltyBase")} className="h-10 w-full rounded-md border border-input bg-card px-2" value={value.penaltyBase} onChange={(event) => updatePolicy("penaltyBase", event.target.value as OverdueSettings["penaltyBase"])}>
              <option value="INSTALLMENT_REMAINING">{t("overdue.penaltyBaseInstallment")}</option>
              <option value="LOAN_PRINCIPAL_OUTSTANDING">{t("overdue.penaltyBaseLoan")}</option>
            </select>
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
