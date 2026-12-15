"use client";
/* eslint-disable @next/next/no-img-element */

import { statusLabel } from "@/lib/display-labels";
import { formatDate } from "@/lib/business-format";
import { formatMoney } from "@/lib/business-format";

import { BorrowerDetailView } from "./borrower-detail-view";
import { InvestorDetailView } from "./investor-detail-view";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, ChevronRight, Eye, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CopyableId } from "@/components/ui/copyable-id";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { DetailCardsSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSetBreadcrumbLabel } from "@/components/layout/breadcrumb-context";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/utils";
import { semanticBadgeClass } from "@/lib/status-badge";
import { apiRequest } from "@/services/api-client";
import { getBorrowerBlockchainEvents, getBorrowerDetail, getInvestorBlockchainEvents, getInvestorDetail } from "../services/customer-directory-api";
import type { BlockchainDeliverySummary, BlockchainEvent, BorrowerDetail, CustomerKind, EkycDetail, FineractDetail, InvestorDetail } from "../types";


type Translate = ReturnType<typeof useTranslations>;
type DetailModal = "account" | "ekyc" | "loans" | "investments" | null;





function valueOrDash(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function statusClass(value: string | null | undefined, kind: "status" | "ekyc" = "status") {
  if (kind === "ekyc") {
    if (value === "APPROVED") return semanticBadgeClass(value, "success");
    if (value === "REJECTED" || value === "EXPIRED") return semanticBadgeClass(value, "danger");
    if (value && value !== "NOT_STARTED") return semanticBadgeClass(value, "warning");
    return semanticBadgeClass(value, "neutral");
  }
  return semanticBadgeClass(value);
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
  return statusLabel(value, namespace === "loanStatus" ? "loan" : namespace === "investmentStatus" ? "investments" : "");
}

function Metric({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return <div className="min-w-0"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className={emphasis ? "mt-1 truncate text-lg font-semibold tracking-tight" : "mt-1 break-words text-sm font-medium"}>{value}</p></div>;
}

function CompactEmpty({ message }: { message: string }) {
  return <p className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">{message}</p>;
}

function FineractDetails({ t, data }: { t: Translate; data: FineractDetail }) {
  return <div className="space-y-4">{data.client ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"><Metric label={t("detail.clientId")} value={data.client.clientId} /><Metric label={t("detail.accountNo")} value={valueOrDash(data.client.accountNo)} /><Metric label={t("detail.clientStatus")} value={enumLabel(t, "fineractStatus", data.client.status)} /><Metric label={t("detail.syncStatus")} value={enumLabel(t, "syncStatus", data.client.syncStatus)} /></div> : <CompactEmpty message={t("detail.noData")} />}{data.savingsAccounts.length ? <div className="overflow-hidden rounded-lg border border-border"><Table className="min-w-[720px]"><TableHeader><TableRow className="hover:bg-transparent"><TableHead>{t("detail.accountNo")}</TableHead><TableHead>{t("detail.bankName")}</TableHead><TableHead>{t("detail.currency")}</TableHead><TableHead>{t("detail.clientStatus")}</TableHead><TableHead>{t("detail.default")}</TableHead></TableRow></TableHeader><TableBody>{data.savingsAccounts.map((account) => <TableRow key={account.id}><TableCell>{valueOrDash(account.accountNo)}</TableCell><TableCell>{valueOrDash(account.bankName)}</TableCell><TableCell>{valueOrDash(account.currency)}</TableCell><TableCell><Badge className={statusClass(account.status)} variant="outline">{enumLabel(t, "fineractStatus", account.status)}</Badge></TableCell><TableCell>{account.isDefault ? <CheckCircle2 className="h-4 w-4 text-success" /> : "—"}</TableCell></TableRow>)}</TableBody></Table></div> : <CompactEmpty message={t("detail.noData")} />}</div>;
}

function DetailDialog({ active, onClose, title, description, children, maxWidth = "max-w-5xl" }: { active: boolean; onClose: () => void; title: string; description: string; children: ReactNode; maxWidth?: string }) {
  return <Dialog open={active} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto w-full scrollbar-thin", maxWidth)}><DialogTitle>{title}</DialogTitle><DialogDescription className="mt-1 text-xs text-muted-foreground">{description}</DialogDescription><div className="mt-4">{children}</div></DialogContent></Dialog>;
}

function AccountDetails({ t, data }: { t: Translate; data: BorrowerDetail | InvestorDetail }) {
  const borrower = "credit" in data;
  return <div className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.userId")} value={<CopyableId id={data.user.id} label="mã người dùng" prefixLength={10} suffixLength={6} maxLength={20} />} /><Metric label={t("detail.fullName")} value={data.user.fullName} emphasis /><Metric label={t("detail.phone")} value={data.user.phoneNumber} /><Metric label={t("detail.email")} value={valueOrDash(data.user.email)} /><Metric label={t("detail.dateOfBirth")} value={formatDate(data.user.dateOfBirth)} /><Metric label={t("detail.gender")} value={valueOrDash(data.user.gender)} /><Metric label={t("detail.primaryRole")} value={data.user.primaryRole} /><Metric label={t("detail.role")} value={data.user.roles.join(", ")} /><Metric label={t("detail.joined")} value={formatDate(data.user.createdAt)} /><Metric label={t("detail.lastLogin")} value={formatDate(data.user.lastLoginAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(data.user.updatedAt)} />{borrower ? <><Metric label={t("detail.employment")} value={valueOrDash(data.profile?.employmentStatus)} /><Metric label={t("detail.employer")} value={valueOrDash(data.profile?.employerName)} /><Metric label={t("detail.monthlyIncome")} value={formatMoney(data.profile?.monthlyIncome)} /><Metric label={t("detail.profileCreditScore")} value={valueOrDash(data.profile?.creditScore)} /><Metric label={t("detail.scoreUpdated")} value={formatDate(data.profile?.creditScoreUpdatedAt)} /><Metric label={t("detail.debtGroup")} value={valueOrDash(data.profile?.debtGroup)} /><Metric label={t("detail.profileCreatedAt")} value={formatDate(data.profile?.createdAt)} /><Metric label={t("detail.profileUpdatedAt")} value={formatDate(data.profile?.updatedAt)} /></> : <><Metric label={t("detail.bankName")} value={valueOrDash(data.profile?.bankName)} /><Metric label={t("detail.bankVerifiedAt")} value={formatDate(data.profile?.bankVerifiedAt)} /><Metric label={t("detail.riskTolerance")} value={valueOrDash(data.profile?.riskTolerance)} /><Metric label={t("detail.investmentTier")} value={valueOrDash(data.profile?.investmentTier)} /><Metric label={t("detail.riskAssessmentAt")} value={formatDate(data.profile?.riskAssessmentAt)} /><Metric label={t("detail.profileCreatedAt")} value={formatDate(data.profile?.createdAt)} /><Metric label={t("detail.profileUpdatedAt")} value={formatDate(data.profile?.updatedAt)} /></>}</div><div className="border-t border-border pt-4"><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.fineract")}</p><FineractDetails t={t} data={data.fineract} /><FineractAdditionalDetails t={t} data={data.fineract} /></div></div>;
}

function EkycDetails({ t, ekyc }: { t: Translate; ekyc: EkycDetail | null }) {
  if (!ekyc) return <CompactEmpty message={t("detail.noData")} />;
  return <><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.status")} value={<Badge className={statusClass(ekyc.status, "ekyc")} variant="outline">{enumLabel(t, "ekyc", ekyc.status ?? "NOT_STARTED")}</Badge>} /><Metric label={t("detail.documentType")} value={valueOrDash(ekyc.documentType)} /><Metric label={t("detail.citizenId")} value={valueOrDash(ekyc.citizenIdMasked)} /><Metric label={t("detail.liveness")} value={ekyc.livenessResult == null ? "—" : ekyc.livenessResult ? t("detail.passed") : t("detail.failed")} /><Metric label={t("detail.faceMatch")} value={ekyc.faceMatchScore == null ? "—" : `${ekyc.faceMatchScore}%`} /><Metric label={t("detail.approvedAt")} value={formatDate(ekyc.approvedAt)} /><Metric label={t("detail.submittedAt")} value={formatDate(ekyc.submittedAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(ekyc.updatedAt)} /><Metric label={t("detail.retryCount")} value={ekyc.retryCount} /></div><EkycImagesSection ekyc={ekyc} /><EkycAdditionalDetails t={t} ekyc={ekyc} /></>;
}

function EkycCardSvgPreview() { const t = useTranslations("workspace"); return <p className="p-4 text-sm text-muted-foreground">{t("missingImage")}</p>; }
function EkycImagesSection({ ekyc }: { ekyc: EkycDetail | null }) {
  const { accessToken, hasPermission } = useAuth();
  const canReveal = hasPermission("USER_READ") && hasPermission("EKYC_CITIZEN_ID_READ");
  const [fetchedImages, setFetchedImages] = useState<Array<{ side: string; url: string }> | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewSlot, setPreviewSlot] = useState<{ label: string; url?: string | null; type: string } | null>(null);

  useEffect(() => {
    if (!ekyc?.id || !accessToken || !canReveal) return;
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
  }, [accessToken, canReveal, ekyc?.id]);

  if (!ekyc || !canReveal) return null;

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
                  <EkycCardSvgPreview />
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
                <EkycCardSvgPreview />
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
  return <div className="max-h-[520px] overflow-y-auto rounded-lg border border-border scrollbar-thin"><Table className="min-w-[820px]"><TableHeader className="sticky top-0 z-10 bg-card"><TableRow className="hover:bg-transparent"><TableHead>{t("detail.loanId")}</TableHead><TableHead className="text-right">{t("detail.amount")}</TableHead><TableHead>{t("detail.loanStatus")}</TableHead><TableHead>{t("detail.joined")}</TableHead><TableHead className="text-right"></TableHead></TableRow></TableHeader><TableBody>{data.recentLoans.map((loan) => <TableRow key={loan.id}><TableCell><CopyableId id={loan.id} label="mã khoản vay" prefixLength={10} suffixLength={6} maxLength={18} /></TableCell><TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(loan.amount)}</TableCell><TableCell><Badge className={statusClass(loan.status)} variant="outline">{enumLabel(t, "loanStatus", loan.status)}</Badge></TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(loan.createdAt)}</TableCell><TableCell className="text-right"><Button asChild className="group/btn h-8 gap-1.5 px-3 text-xs font-medium" size="sm" variant="outline"><Link href={`/loan-applications/${encodeURIComponent(loan.id)}`}>{t("detail.viewDetails")}<ChevronRight className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:text-primary" /></Link></Button></TableCell></TableRow>)}</TableBody></Table></div>;
}

function InvestmentsDetails({ t, data }: { t: Translate; data: InvestorDetail }) {
  if (!data.recentInvestments.length) return <CompactEmpty message={t("detail.noInvestments")} />;
  return <div className="max-h-[520px] overflow-y-auto rounded-lg border border-border scrollbar-thin"><Table className="min-w-[820px]"><TableHeader className="sticky top-0 z-10 bg-card"><TableRow className="hover:bg-transparent"><TableHead>{t("detail.investmentId")}</TableHead><TableHead>{t("detail.loanId")}</TableHead><TableHead className="text-right">{t("detail.amount")}</TableHead><TableHead>{t("detail.investmentStatus")}</TableHead><TableHead>{t("detail.joined")}</TableHead></TableRow></TableHeader><TableBody>{data.recentInvestments.map((investment) => <TableRow key={investment.id}><TableCell><CopyableId id={investment.id} label="mã đầu tư" prefixLength={10} suffixLength={6} maxLength={18} /></TableCell><TableCell><CopyableId id={investment.loanId} label="mã khoản vay" prefixLength={10} suffixLength={6} maxLength={18} /></TableCell><TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(investment.amount)}</TableCell><TableCell><Badge className={statusClass(investment.status)} variant="outline">{enumLabel(t, "investmentStatus", investment.status)}</Badge></TableCell><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(investment.createdAt)}</TableCell></TableRow>)}</TableBody></Table></div>;
}

function FineractAdditionalDetails({ t, data }: { t: Translate; data: FineractDetail }) {
  if (!data.client && !data.savingsAccounts.length) return null;
  return <div className="mt-4 space-y-3 border-t border-border pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("detail.additionalDetails")}</p>{data.client ? <div className="rounded-lg border border-border bg-muted/10 p-3"><p className="mb-3 text-xs font-semibold">{t("detail.clientId")}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.fineractId")} value={valueOrDash(data.client.id)} /><Metric label={t("detail.officeId")} value={valueOrDash(data.client.officeId)} /><Metric label={t("detail.activatedAt")} value={formatDate(data.client.activatedAt)} /><Metric label={t("detail.lastSyncedAt")} value={formatDate(data.client.lastSyncedAt)} /></div></div> : null}{data.savingsAccounts.map((account) => <div className="rounded-lg border border-border bg-muted/10 p-3" key={`${account.id}-details`}><p className="mb-3 text-xs font-semibold">{valueOrDash(account.accountNo)}</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Metric label={t("detail.fineractClientId")} value={account.fineractClientId} /><Metric label={t("detail.fineractSavingsAccountId")} value={account.fineractSavingsAccountId} /><Metric label={t("detail.fineractProductId")} value={account.fineractProductId} /><Metric label={t("detail.activatedAt")} value={formatDate(account.activatedAt)} /><Metric label={t("detail.bankCode")} value={valueOrDash(account.bankCode)} /><Metric label={t("detail.provider")} value={valueOrDash(account.provider)} /><Metric label={t("detail.linkedAt")} value={formatDate(account.linkedAt)} /><Metric label={t("detail.lastSyncedAt")} value={formatDate(account.lastSyncedAt)} /><Metric label={t("detail.createdAt")} value={formatDate(account.createdAt)} /><Metric label={t("detail.updatedAt")} value={formatDate(account.updatedAt)} /></div></div>)}</div>;
}

export function CustomerDetailPage({ kind }: { kind: CustomerKind }) {
  const t = useTranslations("customer-directory");
  const tSidebar = useTranslations("sidebar");
  const params = useParams<{ id: string }>();
  const { accessToken, user } = useAuth();
  const isStaff = user?.actorType === "STAFF" && user.roles.some((role) => role === "ADMIN" || role === "EMPLOYEE");
  const id = decodeURIComponent(params.id);
  const [data, setData] = useState<BorrowerDetail | InvestorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [blockchainEvents, setBlockchainEvents] = useState<BlockchainEvent[]>([]);
  const [blockchainEventsLoading, setBlockchainEventsLoading] = useState(false);
  const [blockchainError, setBlockchainError] = useState("");
  const [blockchainAvailable, setBlockchainAvailable] = useState(true);
  const [blockchainDeliverySummary, setBlockchainDeliverySummary] = useState<BlockchainDeliverySummary | undefined>(undefined);
  const [blockchainBookmarkStack, setBlockchainBookmarkStack] = useState<string[]>([""]);
  const [blockchainNextBookmark, setBlockchainNextBookmark] = useState("");
  const [blockchainHasMore, setBlockchainHasMore] = useState(false);
  const [blockchainEventType, setBlockchainEventType] = useState("ALL");
  const [activeModal, setActiveModal] = useState<DetailModal>(null);
  useSetBreadcrumbLabel(
    data?.user.id === id ? data.user.fullName : null,
  );

  const loadBlockchainPage = useCallback(async (bookmark: string, eventType: string) => {
    if (!accessToken || !isStaff) return;
    setBlockchainEventsLoading(true);
    setBlockchainError("");
    try {
      const response = kind === "borrower"
        ? await getBorrowerBlockchainEvents(accessToken, id, { pageSize: 25, bookmark, eventType })
        : await getInvestorBlockchainEvents(accessToken, id, { pageSize: 25, bookmark, eventType });
      if (Array.isArray(response)) {
        setBlockchainEvents(response);
        setBlockchainNextBookmark("");
        setBlockchainHasMore(false);
        setBlockchainAvailable(true);
        setBlockchainDeliverySummary(undefined);
      } else {
        setBlockchainEvents(response.items);
        setBlockchainNextBookmark(response.nextBookmark);
        setBlockchainHasMore(response.hasMore);
        setBlockchainAvailable(response.blockchainAvailable);
        setBlockchainDeliverySummary(response.deliverySummary);
      }
    } catch {
      setBlockchainEvents([]);
      setBlockchainError("Không thể kết nối máy chủ để tải nhật ký Blockchain.");
      setBlockchainAvailable(false);
    } finally {
      setBlockchainEventsLoading(false);
    }
  }, [accessToken, id, isStaff, kind]);

  const load = useCallback(async () => {
    if (!accessToken || !isStaff) return;
    setLoading(true);
    setError("");
    setBlockchainEvents([]);
    setBlockchainBookmarkStack([""]);
    try {
      const customer = kind === "borrower"
        ? await getBorrowerDetail(accessToken, id)
        : await getInvestorDetail(accessToken, id);
      setData(customer);
      void loadBlockchainPage("", blockchainEventType);
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, blockchainEventType, id, isStaff, kind, loadBlockchainPage, t]);

  const handleBlockchainEventTypeChange = useCallback((value: string) => {
    setBlockchainEventType(value);
    setBlockchainBookmarkStack([""]);
    void loadBlockchainPage("", value);
  }, [loadBlockchainPage]);

  const handleBlockchainNextPage = useCallback(() => {
    if (!blockchainHasMore || !blockchainNextBookmark) return;
    setBlockchainBookmarkStack((prev) => [...prev, blockchainNextBookmark]);
    void loadBlockchainPage(blockchainNextBookmark, blockchainEventType);
  }, [blockchainEventType, blockchainHasMore, blockchainNextBookmark, loadBlockchainPage]);

  const handleBlockchainPrevPage = useCallback(() => {
    if (blockchainBookmarkStack.length <= 1) return;
    const nextStack = blockchainBookmarkStack.slice(0, -1);
    setBlockchainBookmarkStack(nextStack);
    void loadBlockchainPage(nextStack[nextStack.length - 1] ?? "", blockchainEventType);
  }, [blockchainBookmarkStack, blockchainEventType, loadBlockchainPage]);

  const currentBlockchainBookmark = blockchainBookmarkStack[blockchainBookmarkStack.length - 1] ?? "";
  const blockchainTimelineProps = {
    error: blockchainError,
    blockchainAvailable,
    deliverySummary: blockchainDeliverySummary,
    eventTypeFilter: blockchainEventType,
    onEventTypeChange: handleBlockchainEventTypeChange,
    hasMore: blockchainHasMore,
    hasPrevPage: blockchainBookmarkStack.length > 1,
    pageNumber: blockchainBookmarkStack.length,
    onNextPage: handleBlockchainNextPage,
    onPrevPage: handleBlockchainPrevPage,
    onRefresh: () => void loadBlockchainPage(currentBlockchainBookmark, blockchainEventType),
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  if (!isStaff) return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  if (loading && !data) return <PageContainer><DetailCardsSkeleton /></PageContainer>;
  if (error) return <PageContainer><ErrorState message={error} onAction={() => void load()} actionLabel={t("detail.refresh")} /></PageContainer>;
  if (!data) return <PageContainer><EmptyState message={t("detail.noData")} /></PageContainer>;

  const borrower = kind === "borrower" ? data as BorrowerDetail : null;
  const investor = kind === "investor" ? data as InvestorDetail : null;
  const isEkycApproved = (data.ekyc?.status ?? data.user.ekycStatus)?.toUpperCase() === "APPROVED";

  return (
    <PageContainer className="gap-4 space-y-0 py-3">
      {data.ekyc?.id && user?.permissions.includes("USER_READ") && (
        <div className="flex justify-end">
          <Button
            asChild
            size="sm"
            className={isEkycApproved ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-emerald-600 text-white hover:bg-emerald-700"}
          >
            <Link href={`/ekyc-reviews/${encodeURIComponent(data.ekyc.id)}`}>
              {isEkycApproved ? "Xem hồ sơ eKYC" : tSidebar("items.ekycReviews")}
            </Link>
          </Button>
        </div>
      )}
      {borrower ? (
        <BorrowerDetailView
          borrower={borrower}
          blockchainEvents={blockchainEvents}
          blockchainEventsLoading={blockchainEventsLoading}
          blockchainTimeline={blockchainTimelineProps}
          onOpenModal={setActiveModal}
        />
      ) : null}

      {investor ? (
        <InvestorDetailView
          investor={investor}
          blockchainEvents={blockchainEvents}
          blockchainEventsLoading={blockchainEventsLoading}
          blockchainTimeline={blockchainTimelineProps}
          onRefresh={() => void load()}
          isRefreshing={loading}
          onOpenModal={setActiveModal}
        />
      ) : null}

      {investor ? (
        <DetailDialog
          active={activeModal === "account"}
          onClose={() => setActiveModal(null)}
          title={t("detail.investorTitle")}
          description={t("detail.accountDetailsDescription")}
        >
          <AccountDetails t={t} data={investor} />
        </DetailDialog>
      ) : null}
      <DetailDialog active={activeModal === "ekyc" && !borrower} onClose={() => setActiveModal(null)} title={t("detail.verification")} description={t("detail.ekycDetailsDescription")}><EkycDetails t={t} ekyc={data.ekyc} /></DetailDialog>
      <DetailDialog active={activeModal === "loans"} onClose={() => setActiveModal(null)} title={t("detail.loans")} description={t("detail.loanDetailsDescription")}>{borrower ? <LoansDetails t={t} data={borrower} /> : null}</DetailDialog>
      <DetailDialog active={activeModal === "investments"} onClose={() => setActiveModal(null)} title={t("detail.investments")} description={t("detail.investmentDetailsDescription")}>{investor ? <InvestmentsDetails t={t} data={investor} /> : null}</DetailDialog>
    </PageContainer>
  );
}
