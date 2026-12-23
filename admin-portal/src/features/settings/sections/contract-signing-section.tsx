"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/feedback/error-state";
import { Input } from "@/components/ui/input";
import { appToast } from "@/lib/toast";
import {
  InputGroupSuffix,
  PolicyNotice,
  SettingsField,
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { useSettingsSection } from "../hooks/use-settings-section";
import {
  parseSigningPolicy,
  signingForm,
  type SigningForm,
  type SigningPolicy,
} from "./contract-signing-form";

export function ContractSigningSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings.contractSigning");
  const [form, setForm] = useState<SigningForm | null>(null);
  const [saved, setSaved] = useState<SigningForm | null>(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback((policy: SigningPolicy) => {
    const values = signingForm(policy);
    setForm(values);
    setSaved(values);
  }, []);
  const { status, retry, save } = useSettingsSection("contract-signing", load);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  if (status === "LOADING") return <SettingsLoadingSkeleton rows={3} />;
  if (status === "ERROR" || !form) {
    return <ErrorState message={t("loadError")} onAction={retry} />;
  }

  const policy = parseSigningPolicy(form);
  const error = typeof policy === "string" ? t(policy) : null;
  const submit = async () => {
    if (saving || typeof policy === "string") return;
    setSaving(true);
    try {
      await save(policy);
      load(policy);
      appToast.success({ title: t("saved") });
    } catch {
      appToast.error({ title: t("saveError") });
    } finally {
      setSaving(false);
    }
  };

  function field(name: keyof SigningForm, values: SigningForm) {
    const duration = name === "duration";
    const invalid = duration ? policy === "invalidDuration" : policy === "invalidReminder";
    const id = `signing-${name}`;
    return (
      <SettingsField htmlFor={id} label={t(name)}>
        <InputGroupSuffix suffix={t("hours")} invalid={invalid}>
          <Input
            id={id}
            type="number"
            min={1}
            max={duration ? 8760 : Math.max(1, Number(values.duration) - 1)}
            step={1}
            required={duration}
            aria-invalid={invalid}
            disabled={saving}
            value={values[name]}
            onChange={(event) => setForm({ ...values, [name]: event.target.value })}
            className="text-right tabular-nums"
          />
        </InputGroupSuffix>
      </SettingsField>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <SettingsSection title={t("title")} description={t("description")}>
        <div className="space-y-5">
          <div className="max-w-xs">{field("duration", form)}</div>
          <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
            {field("firstReminder", form)}
            {field("lastReminder", form)}
            <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">
              {t("reminderHelp")}
            </p>
          </div>
          <PolicyNotice>{t("snapshot")}</PolicyNotice>
        </div>
      </SettingsSection>
      {dirty && (
        <SettingsSaveBar
          onSave={() => void submit()}
          onDiscard={() => setForm(saved)}
          isSaving={saving}
          disabled={Boolean(error)}
          validationMessage={error}
        />
      )}
    </div>
  );
}
