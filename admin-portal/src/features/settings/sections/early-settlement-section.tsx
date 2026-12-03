"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ViDecimalInput } from "@/components/ui/localized-number-input";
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
import { displayError } from "@/lib/display-error";
import { semanticBadgeClass } from "@/lib/status-badge";
import { appToast } from "@/lib/toast";
import {
  InputGroupSuffix,
  PolicyNotice,
  SettingsField,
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

type Policy = {
  policyVersion: number;
  enabled: boolean;
  tiers: { minRatio: number; maxRatio: number; rate: number }[];
  investorSharePercent: number;
  platformSharePercent: number;
};

function formatPercent(value: number) {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(
    value,
  );
}

export function EarlySettlementSection({
  onDirtyChange,
}: {
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<Policy | null>(null);
  const [saved, setSaved] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty =
    value !== null &&
    saved !== null &&
    JSON.stringify(value) !== JSON.stringify(saved);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, "early-settlement-policy")
      .then((response) => {
        if (cancelled) return;
        const policy = response.value as unknown as Policy;
        setValue(policy);
        setSaved(policy);
        setError(null);
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(displayError(caught.message));
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, loadAttempt]);

  const updateTier = (
    index: number,
    field: "minRatio" | "maxRatio" | "rate",
    percent: number,
  ) => {
    setValue((current) =>
      current
        ? {
            ...current,
            tiers: current.tiers.map((tier, i) =>
              i === index
                ? { ...tier, [field]: percentageToFraction(percent) }
                : tier,
            ),
          }
        : current,
    );
    setError(null);
  };

  const validation = useMemo(() => {
    if (!value) {
      return {
        tierErrors: [] as (string | null)[],
        investorError: null as string | null,
        platformError: null as string | null,
        allocationError: null as string | null,
        totalShare: 0,
        summary: null as string | null,
      };
    }

    const tierErrors = value.tiers.map((tier) => {
      if (tier.minRatio < 0 || tier.maxRatio > 1) {
        return "Tỷ lệ dư nợ phải nằm trong khoảng 0% – 100%.";
      }
      if (tier.minRatio >= tier.maxRatio) {
        return "Cận dưới phải nhỏ hơn cận trên.";
      }
      if (tier.rate < 0 || tier.rate > 1) {
        return "Tỷ lệ phí phải nằm trong khoảng 0% – 100%.";
      }
      return null;
    });

    const investorError =
      value.investorSharePercent < 0 || value.investorSharePercent > 100
        ? "Tỷ lệ phải từ 0% đến 100%."
        : null;
    const platformError =
      value.platformSharePercent < 0 || value.platformSharePercent > 100
        ? "Tỷ lệ phải từ 0% đến 100%."
        : null;

    const totalShare = Number(
      (value.investorSharePercent + value.platformSharePercent).toFixed(4),
    );
    const allocationError =
      Math.abs(totalShare - 100) > 0.001
        ? `Tổng tỷ lệ phân bổ phải bằng 100% (hiện tại: ${formatPercent(totalShare)}%).`
        : null;

    const summary =
      tierErrors.find(Boolean) ??
      investorError ??
      platformError ??
      allocationError ??
      null;

    return {
      tierErrors,
      investorError,
      platformError,
      allocationError,
      totalShare,
      summary,
    };
  }, [value]);

  const save = async () => {
    if (
      !accessToken ||
      !value ||
      !saved ||
      saveLock.current ||
      validation.summary
    ) {
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setError(null);
    try {
      const response = await saveSettingsSection(
        accessToken,
        "early-settlement-policy",
        { ...value },
      );
      const policy = response.value as unknown as Policy;
      setValue(policy);
      setSaved(policy);
      setError(null);
      appToast.success({ title: "Đã lưu chính sách phí tất toán sớm." });
    } catch (caught) {
      const message =
        caught instanceof Error
          ? displayError(caught.message)
          : "Không thể lưu chính sách.";
      setError(message);
      appToast.error({ title: message });
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  if (!value) {
    if (error) {
      return (
        <Alert variant="destructive" className="max-w-4xl">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Không tải được chính sách tất toán sớm</AlertTitle>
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
    return <SettingsLoadingSkeleton rows={4} />;
  }

  const investorWidth =
    validation.totalShare > 0
      ? Math.max(
          0,
          Math.min(100, (value.investorSharePercent / validation.totalShare) * 100),
        )
      : 0;
  const platformWidth =
    validation.totalShare > 0
      ? Math.max(0, Math.min(100, 100 - investorWidth))
      : 0;

  return (
    <div className="max-w-4xl space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Không thể lưu chính sách</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {/* Section A — Policy Overview */}
      <SettingsSection
        title="Chính sách phí tất toán sớm"
        description="Cấu hình biểu phí và tỷ lệ phân bổ khi khách hàng tất toán khoản vay trước hạn."
        badge={
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="font-mono text-[11px]">
              Phiên bản v{value.policyVersion}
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
      >
        <div className="space-y-4">
          <SettingsRow
            htmlFor="early-settlement-enabled"
            title="Bật phí tất toán sớm"
            description="Áp dụng thu phí tất toán sớm theo biểu phí bên dưới đối với các khoản vay mới."
          >
            <Switch
              id="early-settlement-enabled"
              aria-label="Bật phí tất toán sớm"
              checked={value.enabled}
              disabled={saving}
              onCheckedChange={(checked) =>
                setValue({ ...value, enabled: checked })
              }
            />
          </SettingsRow>

          <PolicyNotice variant="info" title="Phạm vi áp dụng">
            Áp dụng cho khoản vay mới. Chính sách đã ký được lưu cùng hợp đồng
            vay; các thay đổi tại đây không cập nhật hợp đồng cũ.
          </PolicyNotice>
        </div>
      </SettingsSection>

      {/* Section B — Cấu hình biểu phí */}
      <SettingsSection
        title="Biểu phí theo dư nợ gốc còn lại"
        description="Phí tính trên dư nợ gốc còn lại tại ngày tất toán. Các khoảng gồm cận trên, không gồm cận dưới; tỷ lệ còn lại bằng 0% không thu phí."
      >
        <div className="overflow-hidden rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="w-[220px]">
                  Khoảng tỷ lệ dư nợ còn lại
                </TableHead>
                <TableHead className="w-[150px]">Từ (%)</TableHead>
                <TableHead className="w-[150px]">Đến (%)</TableHead>
                <TableHead className="w-[150px]">Tỷ lệ phí (%)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {value.tiers.map((tier, index) => {
                const rowError = validation.tierErrors[index];
                const minPercent = fractionToPercentage(tier.minRatio);
                const maxPercent = fractionToPercentage(tier.maxRatio);

                return (
                  <TableRow key={index} className="align-top">
                    <TableCell className="py-3">
                      <div className="font-medium text-foreground">
                        Mức {index + 1}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {formatPercent(minPercent)}% –{" "}
                        {formatPercent(maxPercent)}%
                      </div>
                      {rowError ? (
                        <p className="mt-1 text-xs font-medium text-destructive">
                          {rowError}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-3">
                      <InputGroupSuffix
                        suffix="%"
                        className="max-w-[136px]"
                        invalid={Boolean(rowError)}
                      >
                        <ViDecimalInput
                          aria-label={`Cận dưới khoảng ${index + 1}`}
                          className="text-right tabular-nums"
                          value={minPercent}
                          onValueChange={(next) =>
                            updateTier(index, "minRatio", next ?? 0)
                          }
                          disabled={saving || !value.enabled}
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell className="py-3">
                      <InputGroupSuffix
                        suffix="%"
                        className="max-w-[136px]"
                        invalid={Boolean(rowError)}
                      >
                        <ViDecimalInput
                          aria-label={`Cận trên khoảng ${index + 1}`}
                          className="text-right tabular-nums"
                          value={maxPercent}
                          onValueChange={(next) =>
                            updateTier(index, "maxRatio", next ?? 0)
                          }
                          disabled={saving || !value.enabled}
                        />
                      </InputGroupSuffix>
                    </TableCell>
                    <TableCell className="py-3">
                      <InputGroupSuffix
                        suffix="%"
                        className="max-w-[136px]"
                        invalid={Boolean(rowError)}
                      >
                        <ViDecimalInput
                          aria-label={`Tỷ lệ phí khoảng ${index + 1}`}
                          className="text-right font-medium tabular-nums"
                          value={fractionToPercentage(tier.rate)}
                          onValueChange={(next) =>
                            updateTier(index, "rate", next ?? 0)
                          }
                          disabled={saving || !value.enabled}
                        />
                      </InputGroupSuffix>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </SettingsSection>

      {/* Section C — Phân bổ phí tất toán */}
      <SettingsSection
        title="Phân bổ phí tất toán"
        description="Quy định tỷ lệ chia sẻ khoản phí tất toán sớm thu được giữa nhà đầu tư và nền tảng."
        actions={
          <Badge
            variant="outline"
            className={semanticBadgeClass(
              validation.allocationError ? "FAILED" : "ACTIVE",
            )}
          >
            Tổng: {formatPercent(validation.totalShare)}%
          </Badge>
        }
      >
        <div className="space-y-5">
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <SettingsField
              htmlFor="investor-share-percent"
              label="Phân bổ cho nhà đầu tư"
              error={validation.investorError}
            >
              <InputGroupSuffix
                suffix="%"
                invalid={Boolean(
                  validation.investorError || validation.allocationError,
                )}
              >
                <ViDecimalInput
                  id="investor-share-percent"
                  className="text-right tabular-nums"
                  value={value.investorSharePercent}
                  onValueChange={(next) =>
                    setValue({ ...value, investorSharePercent: next ?? 0 })
                  }
                  disabled={saving}
                />
              </InputGroupSuffix>
            </SettingsField>

            <SettingsField
              htmlFor="platform-share-percent"
              label="Phân bổ cho nền tảng"
              error={validation.platformError}
            >
              <InputGroupSuffix
                suffix="%"
                invalid={Boolean(
                  validation.platformError || validation.allocationError,
                )}
              >
                <ViDecimalInput
                  id="platform-share-percent"
                  className="text-right tabular-nums"
                  value={value.platformSharePercent}
                  onValueChange={(next) =>
                    setValue({ ...value, platformSharePercent: next ?? 0 })
                  }
                  disabled={saving}
                />
              </InputGroupSuffix>
            </SettingsField>
          </div>

          <div className="max-w-xl space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Tỷ lệ phân bổ trực quan</span>
              <span className="font-medium tabular-nums text-foreground">
                {formatPercent(value.investorSharePercent)}% /{" "}
                {formatPercent(value.platformSharePercent)}%
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="bg-primary transition-all duration-200"
                style={{ width: `${investorWidth}%` }}
              />
              <div
                className="bg-sky-500/75 transition-all duration-200"
                style={{ width: `${platformWidth}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-primary" />
                Nhà đầu tư ({formatPercent(value.investorSharePercent)}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-500/75" />
                Nền tảng ({formatPercent(value.platformSharePercent)}%)
              </span>
            </div>
          </div>

          {validation.allocationError ? (
            <Alert variant="destructive" className="max-w-xl">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Tỷ lệ phân bổ không hợp lệ</AlertTitle>
              <AlertDescription className="text-xs">
                {validation.allocationError}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </SettingsSection>

      {/* Section D — Lưu ý chính sách */}
      <PolicyNotice variant="default" title="Lưu ý quy tắc chính sách">
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>
            Thay đổi chỉ áp dụng cho khoản vay mới; các hợp đồng đã ký giữ
            nguyên chính sách tại thời điểm ký.
          </li>
          <li>
            Phí tính trên dư nợ gốc còn lại tại ngày tất toán; các khoảng gồm
            cận trên, không gồm cận dưới và tỷ lệ còn lại bằng 0% không thu phí.
          </li>
          <li>
            Tổng tỷ lệ phân bổ cho nhà đầu tư và nền tảng phải bằng đúng 100%.
          </li>
          <li>Từ ngày đáo hạn trở đi, phí tất toán sớm bằng 0.</li>
        </ul>
      </PolicyNotice>

      {/* Section E — Form Actions */}
      {dirty ? (
        <SettingsSaveBar
          isSaving={saving}
          disabled={Boolean(validation.summary)}
          validationMessage={validation.summary}
          onSave={() => void save()}
          onDiscard={() => {
            setValue(saved);
            setError(null);
          }}
        />
      ) : null}
    </div>
  );
}
