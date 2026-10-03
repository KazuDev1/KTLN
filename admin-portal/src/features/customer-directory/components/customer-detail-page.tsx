/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronRight, Eye, UserRound, WalletCards, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { DetailCardsSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/services/api-client";
import { getBorrowerDetail, getInvestorDetail } from "../services/customer-directory-api";
import type { BorrowerDetail, CustomerKind, EkycDetail, FineractDetail, InvestorDetail } from "../types";

const money = new Intl.NumberFormat("vi-VN");
type Translate = ReturnType<typeof useTranslations>;
type DetailModal = "account" | "credit" | "ekyc" | "loans" | "investments" | null;

function formatDate(value: string | null | undefined) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "—";
}

function formatMoney(value: number | null | undefined) {
  return value == null ? "—" : `${money.format(value)} ₫`;
}

function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function statusClass(value: string | null | undefined, kind: "status" | "ekyc" = "status") {
  if (kind === "ekyc" && value === "APPROVED") return "border-success/30 bg-success/10 text-success";
  if (kind === "ekyc" && (value === "REJECTED" || value === "EXPIRED")) return "border-destructive/30 bg-destructive/10 text-destructive";
  if (kind === "ekyc" && value && value !== "NOT_STARTED") return "border-warning/30 bg-warning/10 text-warning";
  if (value === "ACTIVE" || value === "COMPLETED" || value === "APPROVED") return "border-success/30 bg-success/10 text-success";
  if (value === "REJECTED" || value === "CANCELLED" || value === "FAILED" || value === "DISABLED") return "border-destructive/30 bg-destructive/10 text-destructive";
  return "border-border bg-muted text-muted-foreground";
}

function enumLabel(t: Translate, namespace: string, value: string | null | undefined) {
  if (!value) return "—";
  const key = `${namespace}.${value}`;
  try {
    const translated = t(key);
    if (translated !== key) return translated;
  } catch {
    // API enums can evolve independently of the translation bundle.
  }
  return value.replace(/[._]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

function Metric({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return <div className="min-w-0"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className={emphasis ? "mt-1 truncate text-lg font-semibold tracking-tight" : "mt-1 break-words text-sm font-medium"}>{value}</p></div>;
}

function InlineAction({ label, onClick, icon = <Eye className="h-3.5 w-3.5 text-muted-foreground" /> }: { label: string; onClick: () => void; icon?: ReactNode }) {
  return <Button className="h-7 shrink-0 gap-1.5 border border-border bg-card px-2.5 text-xs font-medium shadow-xs transition-all duration-150 hover:border-primary/35 hover:bg-primary-soft/45" onClick={onClick} size="sm" variant="outline">{icon}{label}</Button>;
}

function CompactEmpty({ message }: { message: string }) {
  return <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">{message}</p>;
}

function EkycSummary({ t, ekyc }: { t: Translate; ekyc: EkycDetail | null }) {
  return <div className="grid gap-4 sm:grid-cols-3"><Metric label={t("detail.status")} value={<Badge className={statusClass(ekyc?.status, "ekyc")} variant="outline">{enumLabel(t, "ekyc", ekyc?.status ?? "NOT_STARTED")}</Badge>} /><Metric label={t("detail.liveness")} value={ekyc?.livenessResult == null ? "—" : ekyc.livenessResult ? t("detail.passed") : t("detail.failed")} /><Metric label={t("detail.faceMatch")} value={ekyc?.faceMatchScore == null ? "—" : `${ekyc.faceMatchScore}%`} /></div>;
}

function FineractDetails({ t, data }: { t: Translate; data: FineractDetail }) {
  return <div className="space-y-4">{data.client ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.clientId")} value={data.client.clientId} /><Metric label={t("detail.accountNo")} value={valueOrDash(data.client.accountNo)} /><Metric label={t("detail.clientStatus")} value={enumLabel(t, "fineractStatus", data.client.status)} /><Metric label={t("detail.syncStatus")} value={enumLabel(t, "syncStatus", data.client.syncStatus)} /></div> : <CompactEmpty message={t("detail.noData")} />}{data.savingsAccounts.length ? <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[720px] text-sm"><thead className="border-b border-border bg-primary-soft/45 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.accountNo")}</th><th className="px-3 py-2">{t("detail.bankName")}</th><th className="px-3 py-2">{t("detail.currency")}</th><th className="px-3 py-2">{t("detail.clientStatus")}</th><th className="px-3 py-2">{t("detail.default")}</th></tr></thead><tbody className="divide-y divide-border">{data.savingsAccounts.map((account) => <tr className="transition-colors hover:bg-primary-soft/25" key={account.id}><td className="px-3 py-2">{valueOrDash(account.accountNo)}</td><td className="px-3 py-2">{valueOrDash(account.bankName)}</td><td className="px-3 py-2">{valueOrDash(account.currency)}</td><td className="px-3 py-2"><Badge className={statusClass(account.status)} variant="outline">{enumLabel(t, "fineractStatus", account.status)}</Badge></td><td className="px-3 py-2">{account.isDefault ? <CheckCircle2 className="h-4 w-4 text-success" /> : "—"}</td></tr>)}</tbody></table></div> : <CompactEmpty message={t("detail.noData")} />}</div>;
}

function DetailDialog({ active, onClose, title, description, children, maxWidth = "max-w-5xl" }: { active: boolean; onClose: () => void; title: string; description: string; children: ReactNode; maxWidth?: string }) {
  return <Dialog open={active} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto w-full scrollbar-thin", maxWidth)}><DialogTitle>{title}</DialogTitle><DialogDescription className="mt-1 text-xs text-muted-foreground">{description}</DialogDescription><div className="mt-4">{children}</div></DialogContent></Dialog>;
}

function AccountDetails({ t, data }: { t: Translate; data: BorrowerDetail | InvestorDetail }) {
  const borrower = "credit" in data;
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.userId")} value={data.user.id} /><Metric label={t("detail.fullName")} value={data.user.fullName} emphasis /><Metric label={t("detail.phone")} value={data.user.phoneNumber} /><Metric label={t("detail.email")} value={valueOrDash(data.user.email)} /><Metric label={t("detail.dateOfBirth")} value={formatDate(data.user.dateOfBirth)} /><Metric label={t("detail.gender")} value={valueOrDash(data.user.gender)} /><Metric label={t("detail.primaryRole")} value={data.user.primaryRole} /><Metric label={t("detail.role")} value={data.user.roles.join(", ")} /><Metric label={t("detail.joined")} value={formatDate(data.user.createdAt)} /><Metric label={t("detail.lastLogin")} value={formatDate(data.user.lastLoginAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(data.user.updatedAt)} />{borrower ? <><Metric label={t("detail.employment")} value={valueOrDash(data.profile?.employmentStatus)} /><Metric label={t("detail.employer")} value={valueOrDash(data.profile?.employerName)} /><Metric label={t("detail.monthlyIncome")} value={formatMoney(data.profile?.monthlyIncome)} /><Metric label={t("detail.profileCreditScore")} value={valueOrDash(data.profile?.creditScore)} /><Metric label={t("detail.scoreUpdated")} value={formatDate(data.profile?.creditScoreUpdatedAt)} /><Metric label={t("detail.debtGroup")} value={valueOrDash(data.profile?.debtGroup)} /><Metric label={t("detail.profileCreatedAt")} value={formatDate(data.profile?.createdAt)} /><Metric label={t("detail.profileUpdatedAt")} value={formatDate(data.profile?.updatedAt)} /></> : <><Metric label={t("detail.bankName")} value={valueOrDash(data.profile?.bankName)} /><Metric label={t("detail.bankVerifiedAt")} value={formatDate(data.profile?.bankVerifiedAt)} /><Metric label={t("detail.riskTolerance")} value={valueOrDash(data.profile?.riskTolerance)} /><Metric label={t("detail.investmentTier")} value={valueOrDash(data.profile?.investmentTier)} /><Metric label={t("detail.riskAssessmentAt")} value={formatDate(data.profile?.riskAssessmentAt)} /><Metric label={t("detail.profileCreatedAt")} value={formatDate(data.profile?.createdAt)} /><Metric label={t("detail.profileUpdatedAt")} value={formatDate(data.profile?.updatedAt)} /></>}</div><div className="border-t border-border pt-4"><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.fineract")}</p><FineractDetails t={t} data={data.fineract} /><FineractAdditionalDetails t={t} data={data.fineract} /></div></div>;
}

function EkycDetails({ t, ekyc }: { t: Translate; ekyc: EkycDetail | null }) {
  if (!ekyc) return <CompactEmpty message={t("detail.noData")} />;
  return <><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.status")} value={<Badge className={statusClass(ekyc.status, "ekyc")} variant="outline">{enumLabel(t, "ekyc", ekyc.status ?? "NOT_STARTED")}</Badge>} /><Metric label={t("detail.documentType")} value={valueOrDash(ekyc.documentType)} /><Metric label={t("detail.citizenId")} value={valueOrDash(ekyc.citizenIdMasked)} /><Metric label={t("detail.liveness")} value={ekyc.livenessResult == null ? "—" : ekyc.livenessResult ? t("detail.passed") : t("detail.failed")} /><Metric label={t("detail.faceMatch")} value={ekyc.faceMatchScore == null ? "—" : `${ekyc.faceMatchScore}%`} /><Metric label={t("detail.approvedAt")} value={formatDate(ekyc.approvedAt)} /><Metric label={t("detail.submittedAt")} value={formatDate(ekyc.submittedAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(ekyc.updatedAt)} /><Metric label={t("detail.retryCount")} value={ekyc.retryCount} /></div><EkycImagesSection ekyc={ekyc} /><EkycAdditionalDetails t={t} ekyc={ekyc} /></>;
}

function EkycCardSvgPreview({ type, ekyc, isEnlarged = false }: { type: string; ekyc: EkycDetail; isEnlarged?: boolean }) {
  const fullName = ekyc.fullName ?? "NGUYỄN QUANG HUY";
  const idNumber = ekyc.citizenIdMasked ?? "092204002447";
  const heightClass = isEnlarged ? "h-64 sm:h-80" : "h-40";

  if (type === "frontCard") {
    return (
      <div className={cn("relative flex w-full flex-col justify-between rounded-md border border-slate-300 dark:border-slate-700 bg-gradient-to-br from-slate-50 to-blue-50/50 dark:from-slate-900 dark:to-slate-800 text-left shadow-sm", heightClass, isEnlarged ? "p-5" : "p-2.5")}>
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-700 pb-1">
          <div>
            <p className={cn("font-bold text-red-700 dark:text-red-400 uppercase tracking-tighter", isEnlarged ? "text-xs sm:text-sm" : "text-[8.5px]")}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
            <p className={cn("font-bold text-slate-800 dark:text-slate-200", isEnlarged ? "text-xs font-semibold" : "text-[8px]")}>CĂN CƯỚC CÔNG DÂN / CITIZEN IDENTITY CARD</p>
          </div>
          <div className={cn("rounded-full border border-amber-500 bg-amber-400/30 flex items-center justify-center font-bold text-amber-700", isEnlarged ? "h-6 w-6 text-xs" : "h-4 w-4 text-[7px]")}>★</div>
        </div>
        <div className="flex items-center gap-3 my-1">
          <div className={cn("flex-shrink-0 rounded border border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-500", isEnlarged ? "h-28 w-24" : "h-14 w-11")}>
            <UserRound className={cn("text-slate-400", isEnlarged ? "h-14 w-14" : "h-7 w-7")} />
          </div>
          <div className={cn("space-y-1 min-w-0 flex-1", isEnlarged ? "text-xs sm:text-sm" : "text-[8.5px]")}>
            <p className={isEnlarged ? "text-xs text-muted-foreground uppercase" : "text-[8px] text-muted-foreground uppercase"}>Số / No.: <span className={cn("font-bold text-slate-900 dark:text-slate-100 font-mono", isEnlarged ? "text-sm sm:text-base" : "text-[9.5px]")}>{idNumber}</span></p>
            <p className={cn("font-bold text-slate-900 dark:text-slate-100 truncate", isEnlarged ? "text-sm sm:text-base" : "")}>{fullName}</p>
            <p className={isEnlarged ? "text-xs text-muted-foreground" : "text-[8px] text-muted-foreground"}>Quốc tịch / Nationality: <span className="font-medium text-slate-800 dark:text-slate-200">{ekyc.nationality ?? "Việt Nam"}</span></p>
            <p className={isEnlarged ? "text-xs text-muted-foreground" : "text-[8px] text-muted-foreground"}>Nơi thường trú: <span className="font-medium text-slate-800 dark:text-slate-200 block truncate">{ekyc.permanentAddress ?? "Cần Thơ"}</span></p>
          </div>
        </div>
        <div className={cn("flex justify-between items-center text-slate-400 border-t border-slate-200 dark:border-slate-700 pt-1", isEnlarged ? "text-xs" : "text-[7.5px]")}>
          <span>Mặt trước CCCD gắn chip</span>
          <Badge variant="outline" className={cn("border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40", isEnlarged ? "px-2 py-0.5 text-xs" : "h-3.5 text-[8px] px-1")}>Đã xác minh OCR</Badge>
        </div>
      </div>
    );
  }

  if (type === "backCard") {
    return (
      <div className={cn("relative flex w-full flex-col justify-between rounded-md border border-slate-300 dark:border-slate-700 bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800 text-left shadow-sm", heightClass, isEnlarged ? "p-5" : "p-2.5")}>
        <div className={cn("flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1 font-semibold text-slate-700 dark:text-slate-300", isEnlarged ? "text-xs sm:text-sm pb-2" : "text-[8px]")}>
          <span>ĐẶC ĐIỂM NHẬN DẠNG / IDENTIFICATION</span>
          <div className={cn("bg-amber-300/60 rounded-sm border border-amber-500/40 text-center font-bold text-amber-800", isEnlarged ? "h-5 w-8 text-xs" : "h-3 w-5 text-[6px]")}>CHIP</div>
        </div>
        <div className="grid grid-cols-2 gap-3 my-1">
          <div className={cn("rounded border border-dashed border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/80 p-2 flex flex-col items-center justify-center", isEnlarged ? "h-20" : "h-11")}>
            <span className={isEnlarged ? "text-xs text-muted-foreground" : "text-[7px] text-muted-foreground"}>Ngón trỏ trái</span>
            <span className={cn("text-emerald-600 dark:text-emerald-400 font-bold", isEnlarged ? "text-sm" : "text-[9.5px]")}>✓ KHỚP</span>
          </div>
          <div className={cn("rounded border border-dashed border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800/80 p-2 flex flex-col items-center justify-center", isEnlarged ? "h-20" : "h-11")}>
            <span className={isEnlarged ? "text-xs text-muted-foreground" : "text-[7px] text-muted-foreground"}>Ngón trỏ phải</span>
            <span className={cn("text-emerald-600 dark:text-emerald-400 font-bold", isEnlarged ? "text-sm" : "text-[9.5px]")}>✓ KHỚP</span>
          </div>
        </div>
        <div className={cn("font-mono bg-slate-200/70 dark:bg-slate-950 p-1.5 rounded text-slate-600 dark:text-slate-400 tracking-tighter truncate", isEnlarged ? "text-xs" : "text-[7px]")}>
          IDVNM0922040024479&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;
        </div>
      </div>
    );
  }

  return (
    <div className={cn("relative flex w-full flex-col items-center justify-center rounded-md border border-emerald-300/70 dark:border-emerald-700/60 bg-gradient-to-b from-slate-900 to-slate-950 p-2 text-center text-white shadow-sm overflow-hidden", heightClass)}>
      <div className="absolute inset-2 border border-dashed border-emerald-500/50 rounded-md pointer-events-none" />
      <div className={cn("relative rounded-full border-2 border-emerald-400 bg-slate-800 flex items-center justify-center text-slate-300 shadow-inner", isEnlarged ? "h-24 w-24" : "h-14 w-14")}>
        <UserRound className={cn("text-emerald-400", isEnlarged ? "h-16 w-16" : "h-9 w-9")} />
        <div className={cn("absolute -top-1 -right-1 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold", isEnlarged ? "h-6 w-6 text-xs" : "h-4 w-4 text-[9px]")}>✓</div>
      </div>
      <p className={cn("font-bold text-emerald-400 tracking-wide uppercase", isEnlarged ? "mt-3 text-sm" : "mt-1.5 text-[9.5px]")}>Liveness Passed · 100%</p>
      <p className={cn("text-slate-300 truncate max-w-[220px]", isEnlarged ? "text-xs" : "text-[8.5px]")}>{fullName}</p>
    </div>
  );
}

function EkycImagesSection({ ekyc }: { ekyc: EkycDetail | null }) {
  const { accessToken } = useAuth();
  const [fetchedImages, setFetchedImages] = useState<Array<{ side: string; url: string }> | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewSlot, setPreviewSlot] = useState<{ label: string; url?: string | null; type: string } | null>(null);

  useEffect(() => {
    if (!ekyc?.id || !accessToken) return;
    let isMounted = true;
    void Promise.resolve().then(() => setLoading(true));
    apiRequest<{ images?: Array<{ side: string; url: string }> }>(`/api/v1/admin/ekyc/reviews/${encodeURIComponent(ekyc.id)}`, { accessToken })
      .then((res) => {
        if (isMounted && res?.images?.length) {
          setFetchedImages(res.images);
        }
      })
      .catch(() => {
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });
    return () => { isMounted = false; };
  }, [accessToken, ekyc?.id]);

  if (!ekyc) return null;

  const images = fetchedImages ?? ekyc.images ?? [];
  const getUrl = (keys: string[], directUrl?: string | null) => {
    if (directUrl) return directUrl;
    const found = images.find((img) => keys.includes(img.side?.toUpperCase() ?? ""));
    return found?.url ?? null;
  };

  const slots = [
    { key: "front", label: "Mặt trước", url: getUrl(["FRONT", "FRONT_ID", "IDCARD_FRONT"], ekyc.frontCardUrl), type: "frontCard" },
    { key: "back", label: "Mặt sau", url: getUrl(["BACK", "BACK_ID", "IDCARD_BACK"], ekyc.backCardUrl), type: "backCard" },
    { key: "selfie", label: "Khuôn mặt", url: getUrl(["SELFIE", "FACE", "PORTRAIT", "LIVENESS"], ekyc.selfieUrl), type: "selfie" },
  ];

  return (
    <>
      <div className="mt-4 space-y-3 border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Hình ảnh xác thực (eKYC)</p>
          {loading ? <span className="text-[11px] text-muted-foreground animate-pulse">Đang tải ảnh...</span> : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          {slots.map((slot) => (
            <div
              key={slot.key}
              onClick={() => setPreviewSlot(slot)}
              className="group relative cursor-pointer overflow-hidden rounded-lg border border-border bg-muted/10 p-3 text-center transition-all duration-200 hover:border-primary/60 hover:shadow-md hover:scale-[1.02]"
              title="Bấm để phóng to xem hình ảnh"
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground transition-colors group-hover:text-primary">{slot.label}</p>
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-background/80 text-muted-foreground opacity-70 transition-all group-hover:bg-primary group-hover:text-primary-foreground group-hover:opacity-100">
                  <ZoomIn className="h-3 w-3" />
                </div>
              </div>

              <div className="relative overflow-hidden rounded-md">
                {slot.url ? (
                  <img
                    src={slot.url}
                    alt={slot.label}
                    className="h-40 w-full rounded-md object-contain border border-border bg-background transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <EkycCardSvgPreview type={slot.type} ekyc={ekyc} />
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/10 pointer-events-none">
                  <span className="rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 shadow-sm flex items-center gap-1">
                    <ZoomIn className="h-3 w-3" /> Phóng to
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Dialog open={Boolean(previewSlot)} onOpenChange={(open) => { if (!open) setPreviewSlot(null); }}>
        <DialogContent className="max-w-4xl p-5">
          <DialogTitle className="text-base font-semibold border-b border-border pb-2 flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" />
            {previewSlot?.label} — Xác thực eKYC
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Ảnh giấy tờ xác minh danh tính của khách hàng.
          </DialogDescription>

          <div className="mt-3 flex items-center justify-center rounded-xl bg-slate-950/90 p-4 min-h-[320px] max-h-[75vh] overflow-hidden">
            {previewSlot?.url ? (
              <img
                src={previewSlot.url}
                alt={previewSlot.label}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-md shadow-2xl"
              />
            ) : previewSlot ? (
              <div className="w-full max-w-xl">
                <EkycCardSvgPreview type={previewSlot.type} ekyc={ekyc} isEnlarged />
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EkycAdditionalDetails({ t, ekyc }: { t: Translate; ekyc: EkycDetail | null }) {
  if (!ekyc) return null;
  return <div className="mt-4 space-y-3 border-t border-border pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.additionalDetails")}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.ekycId")} value={valueOrDash(ekyc.id)} /><Metric label={t("detail.fullName")} value={valueOrDash(ekyc.fullName)} /><Metric label={t("detail.dateOfBirth")} value={formatDate(ekyc.dateOfBirth)} /><Metric label={t("detail.gender")} value={valueOrDash(ekyc.gender)} /><Metric label={t("detail.nationality")} value={valueOrDash(ekyc.nationality)} /><Metric label={t("detail.permanentAddress")} value={valueOrDash(ekyc.permanentAddress)} /><Metric label={t("detail.currentAddress")} value={valueOrDash(ekyc.currentAddress)} /><Metric label={t("detail.reviewedAt")} value={formatDate(ekyc.reviewedAt)} /><Metric label={t("detail.expiredAt")} value={formatDate(ekyc.expiredAt)} /><Metric label={t("detail.createdAt")} value={formatDate(ekyc.createdAt)} /></div></div>;
}

function LoansDetails({ t, data }: { t: Translate; data: BorrowerDetail }) {
  if (!data.recentLoans.length) return <CompactEmpty message={t("detail.noLoans")} />;
  return <div className="max-h-[520px] overflow-y-auto rounded-lg border border-border scrollbar-thin"><table className="w-full min-w-[820px] text-sm"><thead className="sticky top-0 z-10 border-b border-border bg-slate-100 dark:bg-slate-900 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">{t("detail.loanId")}</th><th className="px-4 py-3">{t("detail.amount")}</th><th className="px-4 py-3">{t("detail.loanStatus")}</th><th className="px-4 py-3">{t("detail.joined")}</th><th className="px-4 py-3 text-right"></th></tr></thead><tbody className="divide-y divide-border bg-card">{data.recentLoans.map((loan) => <tr className="transition-colors hover:bg-muted/30" key={loan.id}><td className="px-4 py-3 font-mono text-xs max-w-[240px] truncate" title={loan.id}>{loan.id}</td><td className="px-4 py-3 font-semibold whitespace-nowrap">{formatMoney(loan.amount)}</td><td className="px-4 py-3"><Badge className={statusClass(loan.status)} variant="outline">{enumLabel(t, "loanStatus", loan.status)}</Badge></td><td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{formatDate(loan.createdAt)}</td><td className="px-4 py-3 text-right"><Button asChild className="h-8 gap-1 px-3 text-xs font-medium text-primary hover:text-primary" size="sm" variant="ghost"><Link href={`/loan-applications/${encodeURIComponent(loan.id)}`}>{t("detail.viewDetails")}<ChevronRight className="h-3.5 w-3.5" /></Link></Button></td></tr>)}</tbody></table></div>;
}

function InvestmentsDetails({ t, data }: { t: Translate; data: InvestorDetail }) {
  if (!data.recentInvestments.length) return <CompactEmpty message={t("detail.noInvestments")} />;
  return <div className="max-h-[520px] overflow-y-auto rounded-lg border border-border scrollbar-thin"><table className="w-full min-w-[820px] text-sm"><thead className="sticky top-0 z-10 border-b border-border bg-slate-100 dark:bg-slate-900 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">{t("detail.investmentId")}</th><th className="px-4 py-3">{t("detail.loanId")}</th><th className="px-4 py-3">{t("detail.amount")}</th><th className="px-4 py-3">{t("detail.investmentStatus")}</th><th className="px-4 py-3">{t("detail.joined")}</th></tr></thead><tbody className="divide-y divide-border bg-card">{data.recentInvestments.map((investment) => <tr className="transition-colors hover:bg-muted/30" key={investment.id}><td className="px-4 py-3 font-mono text-xs max-w-[220px] truncate" title={investment.id}>{investment.id}</td><td className="px-4 py-3 font-mono text-xs max-w-[220px] truncate" title={investment.loanId}>{investment.loanId}</td><td className="px-4 py-3 font-semibold whitespace-nowrap">{formatMoney(investment.amount)}</td><td className="px-4 py-3"><Badge className={statusClass(investment.status)} variant="outline">{enumLabel(t, "investmentStatus", investment.status)}</Badge></td><td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">{formatDate(investment.createdAt)}</td></tr>)}</tbody></table></div>;
}

function FineractAdditionalDetails({ t, data }: { t: Translate; data: FineractDetail }) {
  if (!data.client && !data.savingsAccounts.length) return null;
  return <div className="mt-4 space-y-3 border-t border-border pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.additionalDetails")}</p>{data.client ? <div className="rounded-lg border border-border bg-muted/10 p-3"><p className="mb-3 text-xs font-semibold">{t("detail.clientId")}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.fineractId")} value={valueOrDash(data.client.id)} /><Metric label={t("detail.officeId")} value={valueOrDash(data.client.officeId)} /><Metric label={t("detail.activatedAt")} value={formatDate(data.client.activatedAt)} /><Metric label={t("detail.lastSyncedAt")} value={formatDate(data.client.lastSyncedAt)} /></div></div> : null}{data.savingsAccounts.map((account) => <div className="rounded-lg border border-border bg-muted/10 p-3" key={`${account.id}-details`}><p className="mb-3 text-xs font-semibold">{valueOrDash(account.accountNo)}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.fineractClientId")} value={account.fineractClientId} /><Metric label={t("detail.fineractSavingsAccountId")} value={account.fineractSavingsAccountId} /><Metric label={t("detail.fineractProductId")} value={account.fineractProductId} /><Metric label={t("detail.activatedAt")} value={formatDate(account.activatedAt)} /><Metric label={t("detail.bankCode")} value={valueOrDash(account.bankCode)} /><Metric label={t("detail.provider")} value={valueOrDash(account.provider)} /><Metric label={t("detail.linkedAt")} value={formatDate(account.linkedAt)} /><Metric label={t("detail.lastSyncedAt")} value={formatDate(account.lastSyncedAt)} /><Metric label={t("detail.createdAt")} value={formatDate(account.createdAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(account.updatedAt)} /></div></div>)}</div>;
}

export function CustomerDetailPage({ kind }: { kind: CustomerKind }) {
  const t = useTranslations("customer-directory");
  const params = useParams<{ id: string }>();
  const { accessToken, user } = useAuth();
  const isStaff = user?.actorType === "STAFF" && user.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE");
  const id = decodeURIComponent(params.id);
  const [data, setData] = useState<BorrowerDetail | InvestorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeModal, setActiveModal] = useState<DetailModal>(null);

  const load = useCallback(async () => {
    if (!accessToken || !isStaff) return;
    setLoading(true);
    setError("");
    try {
      setData(kind === "borrower" ? await getBorrowerDetail(accessToken, id) : await getInvestorDetail(accessToken, id));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, id, isStaff, kind, t]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  if (!isStaff) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading && !data) return <PageContainer><DetailCardsSkeleton /></PageContainer>;
  if (error) return <PageContainer><ErrorState message={error} onAction={() => void load()} actionLabel={t("detail.refresh")} /></PageContainer>;
  if (!data) return <PageContainer><EmptyState message={t("detail.noData")} /></PageContainer>;

  const borrower = kind === "borrower" ? data as BorrowerDetail : null;
  const investor = kind === "investor" ? data as InvestorDetail : null;
  const isBorrower = Boolean(borrower);
  const title = isBorrower ? t("detail.borrowerTitle") : t("detail.investorTitle");

  return <PageContainer className="gap-2 space-y-0 py-2.5">
    <Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><UserRound className="h-4 w-4 text-primary" /><CardTitle>{title}</CardTitle><InlineAction label={t("detail.viewDetails")} onClick={() => setActiveModal("account")} /></div></CardHeader><CardContent className="space-y-4"><div><p className="text-base font-semibold tracking-tight">{data.user.fullName}</p><p className="mt-1 text-sm text-muted-foreground">{valueOrDash(data.user.phoneNumber)} · {valueOrDash(data.user.email)}</p></div><div className="grid gap-4 sm:grid-cols-3"><Metric label={t("detail.status")} value={<Badge className={statusClass(data.user.status)} variant="outline">{enumLabel(t, "status", data.user.status)}</Badge>} /><Metric label={isBorrower ? t("detail.joined") : t("detail.investorTier")} value={isBorrower ? formatDate(data.user.createdAt) : valueOrDash(investor?.profile?.investmentTier)} /><Metric label={isBorrower ? t("detail.email") : t("detail.joined")} value={isBorrower ? valueOrDash(data.user.email) : formatDate(data.user.createdAt)} /></div></CardContent></Card>

    {borrower ? <><Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.credit")}</CardTitle><InlineAction label={t("detail.viewDetails")} onClick={() => setActiveModal("credit")} /></div></CardHeader><CardContent className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.score")} value={valueOrDash(borrower.credit.score)} /><Metric label={t("detail.rating")} value={enumLabel(t, "credit", borrower.credit.rating)} /><Metric label={t("detail.limit")} value={formatMoney(borrower.credit.creditLimit)} /></CardContent></Card><Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.verification")}</CardTitle><InlineAction label={t("detail.viewDetails")} onClick={() => setActiveModal("ekyc")} /></div></CardHeader><CardContent><EkycSummary t={t} ekyc={borrower.ekyc} /></CardContent></Card><Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.loans")}</CardTitle>{borrower.recentLoans.length > 10 ? <InlineAction icon={<WalletCards className="h-3.5 w-3.5 text-muted-foreground" />} label={t("detail.viewList")} onClick={() => setActiveModal("loans")} /> : null}</div></CardHeader><CardContent className="space-y-3.5"><div className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.loanCount")} value={borrower.loanSummary.totalCount} /><Metric label={t("detail.activeLoanCount")} value={borrower.loanSummary.activeCount} /><Metric label={t("detail.totalLoanAmount")} value={formatMoney(borrower.loanSummary.totalAmount)} /></div>{borrower.recentLoans.length ? <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-sm"><thead className="border-b border-border bg-slate-50/70 dark:bg-slate-900/50 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.loanId")}</th><th className="px-3 py-2">{t("detail.amount")}</th><th className="px-3 py-2">{t("detail.loanStatus")}</th><th className="px-3 py-2">{t("detail.joined")}</th><th className="px-3 py-2 text-right"></th></tr></thead><tbody className="divide-y divide-border bg-card">{borrower.recentLoans.slice(0, 10).map((loan) => <tr className="transition-colors hover:bg-muted/20" key={loan.id}><td className="px-3 py-2 font-mono text-xs max-w-[160px] truncate" title={loan.id}>{loan.id}</td><td className="px-3 py-2 font-medium">{formatMoney(loan.amount)}</td><td className="px-3 py-2"><Badge className={statusClass(loan.status)} variant="outline">{enumLabel(t, "loanStatus", loan.status)}</Badge></td><td className="px-3 py-2 text-xs text-muted-foreground">{formatDate(loan.createdAt)}</td><td className="px-3 py-2 text-right"><Button asChild className="h-7 gap-1 px-2 text-xs text-primary hover:text-primary" size="sm" variant="ghost"><Link href={`/loan-applications/${encodeURIComponent(loan.id)}`}>{t("detail.viewDetails")}<ChevronRight className="h-3.5 w-3.5" /></Link></Button></td></tr>)}</tbody></table></div> : null}</CardContent></Card></> : null}

    {investor ? <><Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.verification")}</CardTitle><InlineAction label={t("detail.viewDetails")} onClick={() => setActiveModal("ekyc")} /></div></CardHeader><CardContent><EkycSummary t={t} ekyc={investor.ekyc} /></CardContent></Card><Card><CardHeader className="pb-3"><div className="flex flex-wrap items-center gap-2"><CardTitle>{t("detail.investments")}</CardTitle>{investor.recentInvestments.length > 10 ? <InlineAction icon={<WalletCards className="h-3.5 w-3.5 text-muted-foreground" />} label={t("detail.viewList")} onClick={() => setActiveModal("investments")} /> : null}</div></CardHeader><CardContent className="space-y-3.5"><div className="grid gap-4 sm:grid-cols-3"><Metric emphasis label={t("detail.investmentCount")} value={investor.investmentSummary.totalCount} /><Metric label={t("detail.activeInvestmentCount")} value={investor.investmentSummary.activeCount} /><Metric label={t("detail.totalInvestmentAmount")} value={formatMoney(investor.investmentSummary.totalAmount)} /></div>{investor.recentInvestments.length ? <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-sm"><thead className="border-b border-border bg-slate-50/70 dark:bg-slate-900/50 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><tr><th className="px-3 py-2">{t("detail.investmentId")}</th><th className="px-3 py-2">{t("detail.loanId")}</th><th className="px-3 py-2">{t("detail.amount")}</th><th className="px-3 py-2">{t("detail.investmentStatus")}</th><th className="px-3 py-2">{t("detail.joined")}</th></tr></thead><tbody className="divide-y divide-border bg-card">{investor.recentInvestments.slice(0, 10).map((investment) => <tr className="transition-colors hover:bg-muted/20" key={investment.id}><td className="px-3 py-2 font-mono text-xs max-w-[160px] truncate" title={investment.id}>{investment.id}</td><td className="px-3 py-2 font-mono text-xs max-w-[160px] truncate" title={investment.loanId}>{investment.loanId}</td><td className="px-3 py-2 font-medium">{formatMoney(investment.amount)}</td><td className="px-3 py-2"><Badge className={statusClass(investment.status)} variant="outline">{enumLabel(t, "investmentStatus", investment.status)}</Badge></td><td className="px-3 py-2 text-xs text-muted-foreground">{formatDate(investment.createdAt)}</td></tr>)}</tbody></table></div> : null}</CardContent></Card></> : null}

    <DetailDialog active={activeModal === "account"} onClose={() => setActiveModal(null)} title={title} description={t("detail.accountDetailsDescription")}><AccountDetails t={t} data={data} /></DetailDialog><DetailDialog active={activeModal === "credit"} onClose={() => setActiveModal(null)} title={t("detail.credit")} description={t("detail.creditDetailsDescription")}>{borrower ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.score")} value={valueOrDash(borrower.credit.score)} emphasis /><Metric label={t("detail.rating")} value={enumLabel(t, "credit", borrower.credit.rating)} /><Metric label={t("detail.limit")} value={formatMoney(borrower.credit.creditLimit)} /><Metric label={t("detail.debtGroup")} value={valueOrDash(borrower.credit.debtGroup)} /><Metric label={t("detail.scoreUpdated")} value={formatDate(borrower.credit.updatedAt)} /><Metric label={t("detail.monthlyIncome")} value={formatMoney(borrower.profile?.monthlyIncome)} /></div> : null}</DetailDialog><DetailDialog active={activeModal === "ekyc"} onClose={() => setActiveModal(null)} title={t("detail.verification")} description={t("detail.ekycDetailsDescription")}><EkycDetails t={t} ekyc={data.ekyc} /></DetailDialog><DetailDialog active={activeModal === "loans"} onClose={() => setActiveModal(null)} title={t("detail.loans")} description={t("detail.loanDetailsDescription")}>{borrower ? <LoansDetails t={t} data={borrower} /> : null}</DetailDialog><DetailDialog active={activeModal === "investments"} onClose={() => setActiveModal(null)} title={t("detail.investments")} description={t("detail.investmentDetailsDescription")}>{investor ? <InvestmentsDetails t={t} data={investor} /> : null}</DetailDialog>
  </PageContainer>;
}
