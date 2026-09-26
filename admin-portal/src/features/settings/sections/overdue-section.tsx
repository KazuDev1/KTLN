"use client";

import { useEffect, useMemo, useState } from "react";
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
  creditScorePenalty: number;
  allowNewLoan: boolean;
  resultingStatus: RepaymentStatus;
};

type OverdueSettings = {
  tierRuleVersion: string;
  legalPolicyVersion: string;
  tiers: Tier[];
  overduePrincipalRateMultiplier: number;
  lateInterestAnnualRate: number;
  maxOverdueChargePercent: number | null;
  maxOverdueChargeAmount: number | null;
  gracePeriodDays: number;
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
  const { accessToken } = useAuth();
  const [value, setValue] = useState<OverdueSettings | null>(null);
  const [saved, setSaved] = useState<OverdueSettings | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDirty = useMemo(
    () => value !== null && saved !== null && JSON.stringify(value) !== JSON.stringify(saved),
    [value, saved],
  );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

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
        if (!cancelled) setError(caught.message || "Không tải được cấu hình quá hạn.");
      });
    return () => { cancelled = true; };
  }, [accessToken]);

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
        ? previous.minOverdueDays + 30
        : previous.maxOverdueDays + 1;
      const next: Tier = {
        id: `tier-${Date.now()}`,
        minOverdueDays: nextMin,
        maxOverdueDays: null,
        creditScorePenalty: previous.creditScorePenalty,
        allowNewLoan: false,
        resultingStatus: "DEFAULTED",
      };
      return {
        ...current,
        tiers: [
          ...current.tiers.slice(0, -1),
          { ...previous, maxOverdueDays: nextMin - 1, resultingStatus: "CRITICAL", allowNewLoan: true },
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
          allowNewLoan: false,
          resultingStatus: "DEFAULTED",
        };
      } else {
        tiers[index] = {
          ...tiers[index],
          minOverdueDays: current.tiers[index].minOverdueDays,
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
      appToast.success({ title: "Đã lưu cấu hình quá hạn." });
    } catch (caught) {
      const message = (caught as ApiError).message || "Không lưu được cấu hình quá hạn.";
      setError(message);
      appToast.error({ title: message });
    } finally {
      setIsSaving(false);
    }
  };

  if (!value) {
    return <SectionCard title="Cấu hình quá hạn">
      <p className="text-sm text-muted-foreground">{error ?? "Đang tải cấu hình quá hạn..."}</p>
    </SectionCard>;
  }

  return <div className="space-y-5">
    <SectionCard
      title="Các mức quá hạn"
      description="Các khoảng ngày phải liên tục, bắt đầu từ ngày 1. Mức cuối phải là DEFAULTED và chặn vay mới. Điểm trừ chỉ áp dụng một lần khi chuyển mức."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead><tr className="border-b border-border text-muted-foreground">
            <th className="pb-2 pr-2">Mức</th>
            <th className="pb-2 pr-2">Từ ngày</th>
            <th className="pb-2 pr-2">Đến ngày</th>
            <th className="pb-2 pr-2">Trừ điểm</th>
            <th className="pb-2 pr-2">Trạng thái</th>
            <th className="pb-2">Cho vay mới</th>
            <th className="pb-2">&nbsp;</th>
          </tr></thead>
          <tbody>{value.tiers.map((tier, index) => <tr key={tier.id} className="border-b border-border last:border-0">
            <td className="py-3 pr-2 font-medium">{tier.id}</td>
            <td className="py-3 pr-2"><Input aria-label={`Ngày bắt đầu ${tier.id}`} type="number" min={1} step={1} value={tier.minOverdueDays} onChange={(event) => updateTier(index, "minOverdueDays", Number(event.target.value))} /></td>
            <td className="py-3 pr-2"><Input aria-label={`Ngày kết thúc ${tier.id}`} type="number" min={1} step={1} placeholder="Không giới hạn" value={tier.maxOverdueDays ?? ""} onChange={(event) => updateTier(index, "maxOverdueDays", numericInput(event.target.value, true))} /></td>
            <td className="py-3 pr-2"><Input aria-label={`Điểm trừ ${tier.id}`} type="number" max={0} step={1} value={tier.creditScorePenalty} onChange={(event) => updateTier(index, "creditScorePenalty", Number(event.target.value))} /></td>
            <td className="py-3 pr-2"><select aria-label={`Trạng thái ${tier.id}`} className="h-10 w-full rounded-md border border-input bg-card px-2" value={tier.resultingStatus} onChange={(event) => updateTier(index, "resultingStatus", event.target.value as RepaymentStatus)}>
              {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
            </select></td>
            <td className="py-3"><input aria-label={`Cho vay mới ${tier.id}`} type="checkbox" className="h-4 w-4" checked={tier.allowNewLoan} onChange={(event) => updateTier(index, "allowNewLoan", event.target.checked)} /></td>
            <td className="py-3"><Button type="button" variant="outline" size="sm" disabled={value.tiers.length <= 1} onClick={() => removeTier(index)}>Xóa</Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <Button type="button" variant="outline" className="mt-4" disabled={value.tiers.length >= 20} onClick={addTier}>Thêm mức quá hạn</Button>
    </SectionCard>

    <SectionCard
      title="Lãi quá hạn và giới hạn cộng dồn"
      description="Lãi quá hạn trên gốc không vượt 1,5 lần lãi trong hạn. Lãi chậm trả trên phần lãi chưa thanh toán không vượt 10%/năm. Backend sẽ từ chối cấu hình vượt trần."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-1 text-sm"><span>Hệ số lãi gốc quá hạn (tối đa 1,5)</span>
          <Input type="number" min={0} max={1.5} step={0.01} value={value.overduePrincipalRateMultiplier} onChange={(event) => updatePolicy("overduePrincipalRateMultiplier", Number(event.target.value))} />
        </label>
        <label className="space-y-1 text-sm"><span>Lãi chậm trả trên lãi (%/năm, tối đa 10)</span>
          <Input type="number" min={0} max={10} step={0.01} value={value.lateInterestAnnualRate * 100} onChange={(event) => updatePolicy("lateInterestAnnualRate", Number(event.target.value) / 100)} />
        </label>
        <label className="space-y-1 text-sm"><span>Trần tiền quá hạn (% của dư nợ quá hạn ban đầu)</span>
          <Input type="number" min={0} max={100} step={0.01} placeholder="Không đặt" value={value.maxOverdueChargePercent ?? ""} onChange={(event) => updatePolicy("maxOverdueChargePercent", numericInput(event.target.value, true))} />
        </label>
        <label className="space-y-1 text-sm"><span>Trần tiền quá hạn (VND)</span>
          <Input type="number" min={0} step={1} placeholder="Không đặt" value={value.maxOverdueChargeAmount ?? ""} onChange={(event) => updatePolicy("maxOverdueChargeAmount", numericInput(event.target.value, true))} />
        </label>
        <label className="space-y-1 text-sm"><span>Thời gian ân hạn (ngày)</span>
          <Input type="number" min={0} max={365} step={1} value={value.gracePeriodDays} onChange={(event) => updatePolicy("gracePeriodDays", Number(event.target.value))} />
        </label>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Phiên bản quy tắc: {value.tierRuleVersion} · Chính sách giới hạn: {value.legalPolicyVersion}</p>
    </SectionCard>

    {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p> : null}
    {isDirty ? <SettingsSaveBar onSave={save} onDiscard={() => { setValue(saved); setError(null); }} isSaving={isSaving} /> : null}
    {!isDirty ? <Button variant="outline" disabled>Đã lưu</Button> : null}
  </div>;
}
