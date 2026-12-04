"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-context";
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

type FundingSettings = {
  fundingDurationDays: number;
  allowFundingExtension: boolean;
};

export function FundingSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<FundingSettings | null>(null);
  const [saved, setSaved] = useState<FundingSettings | null>(null);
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
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const durationError = useMemo(() => {
    if (!value) return null;
    if (
      !Number.isInteger(value.fundingDurationDays) ||
      value.fundingDurationDays < 1 ||
      value.fundingDurationDays > 365
    ) {
      return "Thời hạn gọi vốn phải là số nguyên từ 1 đến 365 ngày.";
    }
    return null;
  }, [value]);

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current || durationError) {
      return;
    }
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(
        accessToken,
        "funding",
        value as unknown as Record<string, unknown>,
      );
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
    if (error) {
      return (
        <Alert variant="destructive" className="max-w-3xl">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("funding.title")}</AlertTitle>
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
    return <SettingsLoadingSkeleton rows={3} />;
  }

  return (
    <div className="max-w-3xl space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("funding.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("funding.title")}
        description={t("funding.description")}
      >
        <div className="space-y-6">
          <SettingsField
            htmlFor="funding-duration-days"
            label={t("funding.durationDays")}
            description="Giá trị cho phép từ 1 đến 365 ngày (mặc định 30 ngày)."
            error={durationError}
            className="max-w-[240px]"
          >
            <InputGroupSuffix suffix="ngày" invalid={Boolean(durationError)}>
              <Input
                id="funding-duration-days"
                aria-label={t("funding.durationDays")}
                type="number"
                min={1}
                max={365}
                step={1}
                className="text-right tabular-nums"
                disabled={isSaving}
                value={value.fundingDurationDays}
                onChange={(event) => {
                  setValue((current) =>
                    current
                      ? {
                          ...current,
                          fundingDurationDays: Number(event.target.value),
                        }
                      : current,
                  );
                  setError(null);
                }}
              />
            </InputGroupSuffix>
          </SettingsField>

          <SettingsGroup className="border-t border-border pt-2">
            <SettingsRow
              htmlFor="funding-allow-extension"
              title={t("funding.allowExtension")}
              description={t("funding.extensionNote")}
            >
              <Switch
                id="funding-allow-extension"
                aria-label={t("funding.allowExtension")}
                checked={value.allowFundingExtension}
                disabled={isSaving}
                onCheckedChange={(checked) =>
                  setValue((current) =>
                    current
                      ? { ...current, allowFundingExtension: checked }
                      : current,
                  )
                }
              />
            </SettingsRow>
          </SettingsGroup>

          <PolicyNotice variant="info" title="Phạm vi áp dụng">
            {t("funding.snapshotNote")}
          </PolicyNotice>
        </div>
      </SettingsSection>

      {isDirty ? (
        <SettingsSaveBar
          onSave={() => void save()}
          onDiscard={() => {
            setValue(saved);
            setError(null);
          }}
          isSaving={isSaving}
          disabled={Boolean(durationError)}
          validationMessage={durationError}
        />
      ) : null}
    </div>
  );
}
