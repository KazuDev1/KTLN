"use client";
import { displayError } from "@/lib/display-error";

import { useRef, useEffect, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { SectionCard } from "@/components/cards/section-card";
import { ViDecimalInput } from "@/components/ui/localized-number-input";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { getSettingsSection, saveSettingsSection } from "../services/settings-api";
import { percentageToFraction, fractionToPercentage } from "./early-settlement-form";

type Policy = { policyVersion: number; enabled: boolean;
  tiers: { minRatio: number; maxRatio: number; rate: number }[];
  investorSharePercent: number; platformSharePercent: number };

export function EarlySettlementSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { accessToken } = useAuth();
  const saveLock = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [value, setValue] = useState<Policy | null>(null);
  const [saved, setSaved] = useState<Policy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    getSettingsSection(accessToken, "early-settlement-policy").then((response) => {
      if (cancelled) return;
      const policy = response.value as unknown as Policy;
      setValue(policy); setSaved(policy); setError(null);
    }).catch((caught: Error) => { if (!cancelled) setError(caught.message); });
    return () => { cancelled = true; };
  }, [accessToken, loadAttempt]);
  const updateTier = (index: number, field: "minRatio" | "maxRatio" | "rate", percent: number) => {
    setValue((current) => current ? { ...current, tiers: current.tiers.map((tier, i) => i === index
      ? { ...tier, [field]: percentageToFraction(percent) } : tier) } : current);
  };
  const save = async () => {
    if (!accessToken || !value || !saved || saveLock.current) return;
    saveLock.current = true;
    setSaving(true); setError(null);
    try {
      const response = await saveSettingsSection(accessToken, "early-settlement-policy", { ...value });
      const policy = response.value as unknown as Policy;
      setValue(policy); setSaved(policy); setError(null);
    } catch (caught) { setError(caught instanceof Error ? displayError(caught.message) : "Không thể lưu chính sách."); }
    finally { saveLock.current = false; setSaving(false); }
  };
  return <SectionCard title="Chính sách phí tất toán sớm" description="Áp dụng cho khoản vay mới. Chính sách đã ký được lưu cùng khoản vay; thay đổi này không cập nhật hợp đồng cũ.">
    {error && <p role="alert" className="text-sm text-destructive">{error}{!value && <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Thử lại</button>}</p>}
    {!value ? <p>Đang tải chính sách…</p> : <div className="space-y-4">
      <label className="flex items-center gap-2"><input type="checkbox" checked={value.enabled} disabled={saving}
        onChange={(event) => setValue({ ...value, enabled: event.target.checked })} />Bật phí tất toán sớm</label>
      <p className="text-sm text-muted-foreground">Phí tính trên dư nợ gốc còn lại tại ngày tất toán. Các khoảng gồm cận trên, không gồm cận dưới; tỷ lệ còn lại bằng 0% không thu phí.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th>Tỷ lệ còn lại từ (%)</th><th>Đến (%)</th><th>Tỷ lệ phí (%)</th></tr></thead>
        <tbody>{value.tiers.map((tier, index) => <tr key={index}>{(["minRatio", "maxRatio", "rate"] as const).map((field) =>
          <td key={field} className="p-2"><ViDecimalInput aria-label={`${field === 'rate' ? 'Tỷ lệ phí' : field === 'minRatio' ? 'Cận dưới' : 'Cận trên'} khoảng ${index + 1}`}
            value={fractionToPercentage(tier[field])} onValueChange={(next) => updateTier(index, field, next ?? 0)} disabled={saving} /></td>)}</tr>)}</tbody></table></div>
      <label className="block">Phân bổ cho nhà đầu tư (%)<ViDecimalInput value={value.investorSharePercent}
        onValueChange={(next) => setValue({ ...value, investorSharePercent: next ?? 0 })} disabled={saving} /></label>
      <label className="block">Phân bổ nền tảng (%)<ViDecimalInput value={value.platformSharePercent}
        onValueChange={(next) => setValue({ ...value, platformSharePercent: next ?? 0 })} disabled={saving} /></label>
      <p className="text-sm text-muted-foreground">Tổng phân bổ phải bằng 100%. Từ ngày đáo hạn trở đi, phí tất toán sớm bằng 0.</p>
    </div>}
    {dirty && <SettingsSaveBar isSaving={saving} onSave={() => void save()} onDiscard={() => { setValue(saved); setError(null); }} />}
  </SectionCard>;
}
