"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VndInput } from "@/components/ui/localized-number-input";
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
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";
import { SettingsSaveBar } from "../components/settings-save-bar";
import {
  getSettingsSection,
  saveSettingsSection,
} from "../services/settings-api";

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
    return () => {
      cancelled = true;
    };
  }, [accessToken, t, loadAttempt]);

  const updateBand = <K extends keyof CreditScoreBand>(
    index: number,
    field: K,
    next: CreditScoreBand[K],
  ) => {
    setValue((current) =>
      current
        ? {
            ...current,
            bands: current.bands.map((band, bandIndex) =>
              bandIndex === index ? { ...band, [field]: next } : band,
            ),
          }
        : current,
    );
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
      const message =
        (caught as ApiError).message || t("creditLimits.saveError");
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
          <AlertTitle>{t("creditLimits.title")}</AlertTitle>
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
          <AlertTitle>{t("creditLimits.saveError")}</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("creditLimits.title")}
        description={t("creditLimits.description")}
        badge={
          <Badge variant="outline" className="text-[11px]">
            {value.bands.length} hạng điểm
          </Badge>
        }
      >
        <div className="space-y-4">
          <div className="overflow-hidden rounded-lg border border-border">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead className="w-[180px]">
                    {t("creditLimits.band")}
                  </TableHead>
                  <TableHead className="w-[125px]">
                    {t("creditLimits.minimumScore")}
                  </TableHead>
                  <TableHead className="w-[125px]">
                    {t("creditLimits.maximumScore")}
                  </TableHead>
                  <TableHead className="w-[210px]">
                    {t("creditLimits.perLoan")}
                  </TableHead>
                  <TableHead className="w-[210px]">
                    {t("creditLimits.total")}
                  </TableHead>
                  <TableHead className="w-[140px]">
                    {t("creditLimits.concurrent")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {value.bands.map((band, index) => (
                  <TableRow key={band.rating}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className={semanticBadgeClass(band.rating)}
                        >
                          {band.rating}
                        </Badge>
                        <span className="text-sm font-medium text-foreground">
                          {band.ratingLabel}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={`${band.rating} ${t("creditLimits.minimumScore")}`}
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        className="w-24 text-right tabular-nums"
                        disabled={isSaving}
                        value={band.minimumScore}
                        onChange={(event) =>
                          updateBand(
                            index,
                            "minimumScore",
                            Number(event.target.value),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        aria-label={`${band.rating} ${t("creditLimits.maximumScore")}`}
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        className="w-24 text-right tabular-nums"
                        disabled={isSaving}
                        value={band.maximumScore}
                        onChange={(event) =>
                          updateBand(
                            index,
                            "maximumScore",
                            Number(event.target.value),
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="max-w-[190px]">
                        <VndInput
                          aria-label={`${band.rating} ${t("creditLimits.perLoan")}`}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={band.maxLoanAmount}
                          onValueChange={(amount) =>
                            updateBand(index, "maxLoanAmount", amount ?? 0)
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="VND" className="max-w-[190px]">
                        <VndInput
                          aria-label={`${band.rating} ${t("creditLimits.total")}`}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={band.totalBorrowingLimit}
                          onValueChange={(amount) =>
                            updateBand(
                              index,
                              "totalBorrowingLimit",
                              amount ?? 0,
                            )
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell>
                      <InputGroupSuffix suffix="khoản" className="max-w-[130px]">
                        <Input
                          aria-label={`${band.rating} ${t("creditLimits.concurrent")}`}
                          type="number"
                          min={0}
                          step={1}
                          className="text-right tabular-nums"
                          disabled={isSaving}
                          value={band.maxConcurrentLoans}
                          onChange={(event) =>
                            updateBand(
                              index,
                              "maxConcurrentLoans",
                              Number(event.target.value),
                            )
                          }
                        />
                      </InputGroupSuffix>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <PolicyNotice variant="info" title="Quy tắc kiểm tra hợp lệ">
            {t("creditLimits.validationNote")}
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
