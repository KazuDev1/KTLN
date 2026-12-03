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
import { appToast } from "@/lib/toast";
import type { ApiError } from "@/services/api-client";
import {
  InputGroupSuffix,
  PolicyNotice,
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import {
  getSettingsSection,
  saveSettingsSection,
} from "../services/settings-api";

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

export function PlatformFeeSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<PlatformFeePolicy | null>(null);
  const [saved, setSaved] = useState<PlatformFeePolicy | null>(null);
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
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const updateTier = <K extends keyof PlatformFeeTier>(
    index: number,
    field: K,
    next: PlatformFeeTier[K],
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
    const now = new Date().toISOString();
    setValue((current) =>
      current
        ? {
            ...current,
            tiers: [
              ...current.tiers,
              {
                id: crypto.randomUUID(),
                minLoanAmount: 0,
                maxLoanAmount: null,
                percentageRate: 0,
                fixedAmount: 0,
                minFee: null,
                maxFee: null,
                enabled: true,
                priority: current.tiers.length + 1,
                version: 1,
                createdAt: now,
                updatedAt: now,
              },
            ],
          }
        : current,
    );
  };

  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(
        accessToken,
        "platform-fee-policy",
        {
          policyVersion: value.policyVersion,
          tiers: value.tiers,
        },
      );
      const updated = response.value as unknown as PlatformFeePolicy;
      setValue(updated);
      setSaved(updated);
      appToast.success({ title: t("platformFee.saved") });
    } catch (caught) {
      const message =
        (caught as ApiError).message || t("platformFee.saveError");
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
          <AlertTitle>{t("platformFee.title")}</AlertTitle>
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

  return (
    <div className="space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("platformFee.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("platformFee.title")}
        description={t("platformFee.description")}
        badge={
          <Badge variant="outline" className="font-mono text-[11px]">
            {t("platformFee.policyVersion", { version: value.policyVersion })}
          </Badge>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSaving}
            onClick={addTier}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("platformFee.addTier")}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-border">
            <Table className="min-w-[1260px]">
              <TableHeader>
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead>{t("platformFee.minimum")}</TableHead>
                  <TableHead>{t("platformFee.maximum")}</TableHead>
                  <TableHead>{t("platformFee.percentage")}</TableHead>
                  <TableHead>{t("platformFee.fixed")}</TableHead>
                  <TableHead>{t("platformFee.minFee")}</TableHead>
                  <TableHead>{t("platformFee.maxFee")}</TableHead>
                  <TableHead className="w-24">
                    {t("platformFee.priority")}
                  </TableHead>
                  <TableHead className="w-32">
                    {t("platformFee.status")}
                  </TableHead>
                  <TableHead className="w-16 text-right">
                    {t("platformFee.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {value.tiers.map((tier, index) => (
                  <TableRow key={tier.id}>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="min-w-[155px]">
                        <VndInput
                          aria-label={t("platformFee.minimum")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={tier.minLoanAmount}
                          onValueChange={(amount) =>
                            updateTier(index, "minLoanAmount", amount ?? 0)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="min-w-[165px]">
                        <VndInput
                          aria-label={t("platformFee.maximum")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          placeholder={t("platformFee.unlimited")}
                          value={tier.maxLoanAmount}
                          onValueChange={(amount) =>
                            updateTier(index, "maxLoanAmount", amount)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="%" className="min-w-[110px]">
                        <ViDecimalInput
                          aria-label={t("platformFee.percentage")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={tier.percentageRate * 100}
                          onValueChange={(percentage) =>
                            updateTier(
                              index,
                              "percentageRate",
                              Number(((percentage ?? 0) / 100).toFixed(10)),
                            )
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="min-w-[145px]">
                        <VndInput
                          aria-label={t("platformFee.fixed")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={tier.fixedAmount}
                          onValueChange={(amount) =>
                            updateTier(index, "fixedAmount", amount ?? 0)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="min-w-[150px]">
                        <VndInput
                          aria-label={t("platformFee.minFee")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          placeholder={t("platformFee.none")}
                          value={tier.minFee}
                          onValueChange={(amount) =>
                            updateTier(index, "minFee", amount)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="min-w-[150px]">
                        <VndInput
                          aria-label={t("platformFee.maxFee")}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          placeholder={t("platformFee.none")}
                          value={tier.maxFee}
                          onValueChange={(amount) =>
                            updateTier(index, "maxFee", amount)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={t("platformFee.priority")}
                        type="number"
                        min={0}
                        step={1}
                        className="w-20 text-right tabular-nums"
                        disabled={isSaving}
                        value={tier.priority}
                        onChange={(event) =>
                          updateTier(
                            index,
                            "priority",
                            Number(event.target.value),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Switch
                          aria-label={t("platformFee.status")}
                          checked={tier.enabled}
                          disabled={isSaving}
                          onCheckedChange={(checked) =>
                            updateTier(index, "enabled", checked)
                          }
                        />
                        <span className="text-xs text-muted-foreground">
                          {tier.enabled
                            ? t("platformFee.enabled")
                            : t("platformFee.disabled")}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={t("platformFee.removeTier")}
                        disabled={isSaving}
                        onClick={() =>
                          setValue((current) =>
                            current
                              ? {
                                  ...current,
                                  tiers: current.tiers.filter(
                                    (_, tierIndex) => tierIndex !== index,
                                  ),
                                }
                              : current,
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <PolicyNotice variant="info" title="Nguyên tắc áp dụng biểu phí">
            {t("platformFee.validationNote")}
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
        />
      ) : null}
    </div>
  );
}
