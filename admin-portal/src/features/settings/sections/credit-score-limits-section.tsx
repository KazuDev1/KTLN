"use client";
import { Button } from "@/components/ui/button";

import { useRef, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { Input } from "@/components/ui/input";
import { VndInput } from "@/components/ui/localized-number-input";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";

type CreditScoreBand = {
  minimumScore: number;
  maximumScore: number;
  rating: string;
  ratingLabel: string;
  maxLoanAmount: number;
  totalBorrowingLimit: number;
  maxConcurrentLoans: number;
};

type CreditScoreLimits = { bands: CreditScoreBand[] };

export function CreditScoreLimitsSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<CreditScoreLimits | null>(null);
  const [saved, setSaved] = useState<CreditScoreLimits | null>(null);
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
    getSettingsSection(accessToken, "credit-score-limits")
      .then((response) => {
        if (cancelled) return;
        const loaded = response.value as unknown as CreditScoreLimits;
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) setError(caught.message || t("creditLimits.loadError"));
      });
    return () => { cancelled = true; };
  }, [accessToken, t, loadAttempt]);

  const updateBand = <K extends keyof CreditScoreBand>(
    index: number,
    field: K,
    next: CreditScoreBand[K],
  ) => {
    setValue((current) => current ? {
      ...current,
      bands: current.bands.map((band, bandIndex) =>
        bandIndex === index ? { ...band, [field]: next } : band,
      ),
    } : current);
    setError(null);
  };

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(
        accessToken,
        "credit-score-limits",
        { bands: value.bands } as unknown as Record<string, unknown>,
      );
      const updated = response.value as unknown as CreditScoreLimits;
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("creditLimits.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("creditLimits.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  if (!value) {
    return <SectionCard title={t("creditLimits.title")}>
      <p className="text-sm text-muted-foreground">{error ?? t("creditLimits.loading")}</p>
    {error && <Button variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Thử lại</Button>}
    </SectionCard>;
  }

  return <div className="space-y-5">
    <SectionCard title={t("creditLimits.title")} description={t("creditLimits.description")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead><tr className="border-b border-border text-muted-foreground">
            <th className="pb-2 pr-2">{t("creditLimits.band")}</th>
            <th className="pb-2 pr-2">{t("creditLimits.minimumScore")}</th>
            <th className="pb-2 pr-2">{t("creditLimits.maximumScore")}</th>
            <th className="pb-2 pr-2">{t("creditLimits.perLoan")}</th>
            <th className="pb-2 pr-2">{t("creditLimits.total")}</th>
            <th className="pb-2">{t("creditLimits.concurrent")}</th>
          </tr></thead>
          <tbody>{value.bands.map((band, index) => <tr key={band.rating} className="border-b border-border last:border-0">
            <td className="py-3 pr-2 font-medium">{band.ratingLabel} <span className="text-muted-foreground">({band.rating})</span></td>
            <td className="py-3 pr-2"><Input aria-label={`${band.rating} ${t("creditLimits.minimumScore")}`} type="number" min={0} max={1000} step={1} value={band.minimumScore} onChange={(event) => updateBand(index, "minimumScore", Number(event.target.value))} /></td>
            <td className="py-3 pr-2"><Input aria-label={`${band.rating} ${t("creditLimits.maximumScore")}`} type="number" min={0} max={1000} step={1} value={band.maximumScore} onChange={(event) => updateBand(index, "maximumScore", Number(event.target.value))} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={`${band.rating} ${t("creditLimits.perLoan")}`} value={band.maxLoanAmount} onValueChange={(amount) => updateBand(index, "maxLoanAmount", amount ?? 0)} /></td>
            <td className="py-3 pr-2"><VndInput aria-label={`${band.rating} ${t("creditLimits.total")}`} value={band.totalBorrowingLimit} onValueChange={(amount) => updateBand(index, "totalBorrowingLimit", amount ?? 0)} /></td>
            <td className="py-3"><Input aria-label={`${band.rating} ${t("creditLimits.concurrent")}`} type="number" min={0} step={1} value={band.maxConcurrentLoans} onChange={(event) => updateBand(index, "maxConcurrentLoans", Number(event.target.value))} /></td>
          </tr>)}</tbody>
        </table>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
      <p className="mt-4 text-xs text-muted-foreground">{t("creditLimits.validationNote")}</p>
    </SectionCard>
    {isDirty ? <SettingsSaveBar onSave={save} onDiscard={() => { setValue(saved); setError(null); }} isSaving={isSaving} /> : null}
  </div>;
}
