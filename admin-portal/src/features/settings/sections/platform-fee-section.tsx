"use client";

import { useRef, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { Input } from "@/components/ui/input";
import { ViDecimalInput, VndInput } from "@/components/ui/localized-number-input";
import { Button } from "@/components/ui/button";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";

type PlatformFeeTier = {
  id: string;
  minLoanAmount: number;
  maxLoanAmount: number | null;
  percentageRate: number;
  fixedAmount: number;
  minFee: number | null;
  maxFee: number | null;
  enabled: boolean;
  priority: number;
  version: number;
  createdAt: string;
  updatedAt: string;
};
type PlatformFeePolicy = { policyVersion: number; tiers: PlatformFeeTier[] };

export function PlatformFeeSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<PlatformFeePolicy | null>(null);
  const [saved, setSaved] = useState<PlatformFeePolicy | null>(null);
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
    getSettingsSection(accessToken, "platform-fee-policy")
      .then((response) => {
        if (cancelled) return;
        const loaded = response.value as unknown as PlatformFeePolicy;
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) setError(caught.message || t("platformFee.loadError"));
      });
    return () => { cancelled = true; };
  }, [accessToken, t, loadAttempt]);

  const updateTier = <K extends keyof PlatformFeeTier>(index: number, field: K, next: PlatformFeeTier[K]) => {
    setValue((current) => current ? {
      ...current,
      tiers: current.tiers.map((tier, tierIndex) => tierIndex === index ? { ...tier, [field]: next } : tier),
    } : current);
    setError(null);
  };

  const addTier = () => {
    const now = new Date().toISOString();
    setValue((current) => current ? {
      ...current,
      tiers: [...current.tiers, {
        id: crypto.randomUUID(), minLoanAmount: 0, maxLoanAmount: null,
        percentageRate: 0, fixedAmount: 0, minFee: null, maxFee: null,
        enabled: true, priority: current.tiers.length + 1, version: 1,
        createdAt: now, updatedAt: now,
      }],
    } : current);
  };

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(accessToken, "platform-fee-policy", {
        policyVersion: value.policyVersion,
        tiers: value.tiers,
      });
      const updated = response.value as unknown as PlatformFeePolicy;
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("platformFee.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("platformFee.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  if (!value) {
    return <SectionCard title={t("platformFee.title")}>
      <p className="text-sm text-muted-foreground">{error ?? t("platformFee.loading")}</p>
    {error && <Button variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Thử lại</Button>}
    </SectionCard>;
  }

  return <div className="space-y-5">
    <SectionCard title={t("platformFee.title")} description={t("platformFee.description")}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{t("platformFee.policyVersion", { version: value.policyVersion })}</p>
        <Button type="button" variant="outline" size="sm" onClick={addTier}>
          <Plus className="mr-2 h-4 w-4" />{t("platformFee.addTier")}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1240px] text-left text-sm">
          <thead><tr className="border-b border-border text-muted-foreground">
            <th className="pb-2 pr-2">{t("platformFee.minimum")}</th>
            <th className="pb-2 pr-2">{t("platformFee.maximum")}</th>
            <th className="pb-2 pr-2">{t("platformFee.percentage")}</th>
            <th className="pb-2 pr-2">{t("platformFee.fixed")}</th>
            <th className="pb-2 pr-2">{t("platformFee.minFee")}</th>
            <th className="pb-2 pr-2">{t("platformFee.maxFee")}</th>
            <th className="pb-2 pr-2">{t("platformFee.priority")}</th>
            <th className="pb-2 pr-2">{t("platformFee.status")}</th>
            <th className="pb-2">{t("platformFee.actions")}</th>
          </tr></thead>
          <tbody>{value.tiers.map((tier, index) => <tr key={tier.id} className="border-b border-border last:border-0">
            <td className="py-3 pr-2"><VndInput aria-label={t("platformFee.minimum")} value={tier.minLoanAmount} onValueChange={(amount) => updateTier(index, "minLoanAmount", amount ?? 0)} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={t("platformFee.maximum")} placeholder={t("platformFee.unlimited")} value={tier.maxLoanAmount} onValueChange={(amount) => updateTier(index, "maxLoanAmount", amount)} /></td>
            <td className="py-3 pr-2"><ViDecimalInput aria-label={t("platformFee.percentage")} value={tier.percentageRate * 100} onValueChange={(percentage) => updateTier(index, "percentageRate", Number(((percentage ?? 0) / 100).toFixed(10)))} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={t("platformFee.fixed")} value={tier.fixedAmount} onValueChange={(amount) => updateTier(index, "fixedAmount", amount ?? 0)} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={t("platformFee.minFee")} placeholder={t("platformFee.none")} value={tier.minFee} onValueChange={(amount) => updateTier(index, "minFee", amount)} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={t("platformFee.maxFee")} placeholder={t("platformFee.none")} value={tier.maxFee} onValueChange={(amount) => updateTier(index, "maxFee", amount)} /></td>
            <td className="py-3 pr-2"><Input aria-label={t("platformFee.priority")} type="number" min={0} step={1} value={tier.priority} onChange={(event) => updateTier(index, "priority", Number(event.target.value))} /></td>
            <td className="py-3 pr-2"><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={tier.enabled} onChange={(event) => updateTier(index, "enabled", event.target.checked)} />{tier.enabled ? t("platformFee.enabled") : t("platformFee.disabled")}</label></td>
            <td className="py-3"><Button type="button" variant="ghost" size="icon" aria-label={t("platformFee.removeTier")} onClick={() => setValue((current) => current ? { ...current, tiers: current.tiers.filter((_, tierIndex) => tierIndex !== index) } : current)}><Trash2 className="h-4 w-4" /></Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
      <p className="mt-4 text-xs text-muted-foreground">{t("platformFee.validationNote")}</p>
    </SectionCard>
    {isDirty ? <SettingsSaveBar onSave={save} onDiscard={() => { setValue(saved); setError(null); }} isSaving={isSaving} /> : null}
  </div>;
}
