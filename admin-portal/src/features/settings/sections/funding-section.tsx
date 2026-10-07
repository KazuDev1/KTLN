"use client";
import { Button } from "@/components/ui/button";

import { useRef, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { Input } from "@/components/ui/input";
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";

type FundingSettings = {
  fundingDurationDays: number;
  allowFundingExtension: boolean;
};

export function FundingSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<FundingSettings | null>(null);
  const [saved, setSaved] = useState<FundingSettings | null>(null);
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
    getSettingsSection(accessToken, "funding")
      .then((response) => {
        if (cancelled) return;
        const loaded = response.value as unknown as FundingSettings;
        setValue(loaded);
        setSaved(loaded);
        setError(null);
      })
      .catch((caught: ApiError) => {
        if (!cancelled) setError(caught.message || t("funding.loadError"));
      });
    return () => { cancelled = true; };
  }, [accessToken, t, loadAttempt]);

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(accessToken, "funding", value as unknown as Record<string, unknown>);
      const updated = response.value as unknown as FundingSettings;
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("funding.saved") });
    } catch (caught) {
      const message = (caught as ApiError).message || t("funding.saveError");
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setIsSaving(false);
    }
  };

  if (!value) {
    return <SectionCard title={t("funding.title")}>
      <p className="text-sm text-muted-foreground">{error ?? t("funding.loading")}</p>
    {error && <Button variant="outline" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Thử lại</Button>}
    </SectionCard>;
  }

  return <div className="space-y-5">
    <SectionCard title={t("funding.title")} description={t("funding.description")}>
      <div className="max-w-xl space-y-5">
        <label className="block space-y-2 text-sm font-medium">
          <span>{t("funding.durationDays")}</span>
          <Input
            aria-label={t("funding.durationDays")}
            type="number"
            min={1}
            max={365}
            step={1}
            value={value.fundingDurationDays}
            onChange={(event) => {
              setValue((current) => current ? { ...current, fundingDurationDays: Number(event.target.value) } : current);
              setError(null);
            }}
          />
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={value.allowFundingExtension}
            onChange={(event) => setValue((current) => current ? { ...current, allowFundingExtension: event.target.checked } : current)}
          />
          <span>
            <span className="block font-medium">{t("funding.allowExtension")}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{t("funding.extensionNote")}</span>
          </span>
        </label>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
      <p className="mt-4 text-xs text-muted-foreground">{t("funding.snapshotNote")}</p>
    </SectionCard>
    {isDirty ? <SettingsSaveBar onSave={save} onDiscard={() => { setValue(saved); setError(null); }} isSaving={isSaving} /> : null}
  </div>;
}
