"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  Blocks,
  CheckCircle2,
  ChevronRight,
  Coins,
  ExternalLink,
  FileText,
  Landmark,
  Search,
  ShieldCheck,
  User,
  WalletCards,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyableId } from "@/components/ui/copyable-id";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatMoney } from "@/lib/business-format";
import { statusLabel } from "@/lib/display-labels";
import type { BlockchainEvent, InvestorDetail } from "../types";
import { EkycImagesInline } from "./ekyc-images-inline";
import { BlockchainEventTimeline, type BlockchainEventTimelineProps } from "./blockchain-event-timeline";
import {
  type DetailModal,
  customerStatusBadgeClass,
  documentTypeLabels,
  genderLabels,
  investmentTierLabels,
  riskToleranceLabels,
} from "./customer-directory-shared";

export interface InvestorDetailViewProps {
  investor: InvestorDetail;
  blockchainEvents: BlockchainEvent[];
  blockchainEventsLoading: boolean;
  blockchainTimeline?: Partial<BlockchainEventTimelineProps>;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenModal: (modal: DetailModal) => void;
}

function DetailField({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-base font-medium text-foreground">
        {children}
      </dd>
    </div>
  );
}

function formatFaceMatch(score: number | null | undefined) {
  if (score == null) return "—";
  return `${Math.round(score <= 1 ? score * 100 : score)}%`;
}

const INVESTMENT_STATUS_MAP: Record<string, string> = {
  PENDING: "Đang chờ xử lý",
  CONFIRMED: "Đã xác nhận",
  ACTIVE: "Đang hoạt động",
  COMPLETED: "Đã hoàn tất",
  CANCELLED: "Đã hủy",
  FAILED: "Thất bại",
  TRANSFERRED: "Đã chuyển nhượng",
  REFUND_PENDING: "Chờ hoàn tiền",
  REFUNDED: "Đã hoàn tiền",
  REPAID: "Đã tất toán",
  SETTLED: "Đã tất toán",
};

export function InvestorDetailView({
  investor,
  blockchainEvents,
  blockchainEventsLoading,
  blockchainTimeline,
  onOpenModal,
}: InvestorDetailViewProps) {
  const [activeTab, setActiveTab] = useState<"personal" | "profile" | "ekyc" | "investments" | "blockchain">("personal");
  const [investmentCategory, setInvestmentCategory] = useState<
    "all" | "active" | "completed" | "cancelled"
  >("all");
  const [investmentSearch, setInvestmentSearch] = useState("");

  const recentInvestments = useMemo(
    () => investor.recentInvestments ?? [],
    [investor.recentInvestments],
  );

  // Group counts for investment category tabs
  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let cancelled = 0;
    for (const inv of recentInvestments) {
      if (["ACTIVE", "CONFIRMED", "PENDING"].includes(inv.status)) {
        active++;
      } else if (["COMPLETED", "REPAID", "SETTLED"].includes(inv.status)) {
        completed++;
      } else if (
        ["CANCELLED", "FAILED", "TRANSFERRED", "REFUNDED"].includes(inv.status)
      ) {
        cancelled++;
      }
    }

    return { active, completed, cancelled };
  }, [recentInvestments]);

  // Filter and sort investments
  const filteredInvestments = useMemo(() => {
    let list = [...recentInvestments];

    if (investmentCategory === "active") {
      list = list.filter((inv) =>
        ["ACTIVE", "CONFIRMED", "PENDING"].includes(inv.status),
      );
    } else if (investmentCategory === "completed") {
      list = list.filter((inv) =>
        ["COMPLETED", "REPAID", "SETTLED"].includes(inv.status),
      );
    } else if (investmentCategory === "cancelled") {
      list = list.filter((inv) =>
        ["CANCELLED", "FAILED", "TRANSFERRED", "REFUNDED"].includes(inv.status),
      );
    }

    if (investmentSearch.trim()) {
      const q = investmentSearch.trim().toLowerCase();
      list = list.filter(
        (inv) =>
          inv.id.toLowerCase().includes(q) ||
          inv.loanId.toLowerCase().includes(q),
      );
    }

    const priority = (status: string) => {
      if (status === "ACTIVE" || status === "CONFIRMED") return 1;
      if (status === "PENDING") return 2;
      if (["COMPLETED", "REPAID", "SETTLED"].includes(status)) return 3;
      return 4;
    };

    list.sort((a, b) => {
      const prioA = priority(a.status);
      const prioB = priority(b.status);
      if (prioA !== prioB) return prioA - prioB;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return list;
  }, [recentInvestments, investmentCategory, investmentSearch]);

  // Resolved personal info
  const dateOfBirth = investor.user.dateOfBirth || investor.ekyc?.dateOfBirth;
  const rawGender = investor.user.gender || investor.ekyc?.gender;
  const genderLabel = rawGender ? genderLabels[rawGender] ?? rawGender : "Chưa cập nhật";
  const permanentAddress = investor.ekyc?.permanentAddress || "Chưa cập nhật";
  const currentAddress =
    investor.ekyc?.currentAddress ||
    investor.ekyc?.permanentAddress ||
    "Chưa cập nhật";
  const nationalityCode = investor.ekyc?.nationality?.trim();
  const nationality = !nationalityCode
    ? "Chưa cập nhật"
    : nationalityCode.toUpperCase() === "VIETNAMESE"
      ? "Việt Nam"
      : nationalityCode;

  // Risk & Tier labels
  const riskTolerance = investor.profile?.riskTolerance;
  const riskToleranceLabel = riskTolerance
    ? riskToleranceLabels[riskTolerance] ?? riskTolerance
    : "Chưa đánh giá";

  const rawTier = investor.profile?.investmentTier || "STANDARD";
  const tierLabel = investmentTierLabels[rawTier] ?? rawTier;

  return (
    <div className="space-y-4">
      {/* Investor overview KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Landmark className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-muted-foreground">Tổng vốn đầu tư lịch sử</div>
            <div className="mt-1 truncate text-xl font-bold tracking-tight text-foreground">{formatMoney(investor.investmentSummary.totalAmount)}</div>
            <div className="mt-1 truncate text-xs text-muted-foreground">{investor.investmentSummary.totalCount} khoản đầu tư đã ghi nhận</div>
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Activity className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-muted-foreground">Danh mục đang hoạt động</div>
            <div className="mt-1 truncate text-xl font-bold tracking-tight text-foreground">{investor.investmentSummary.activeCount} khoản</div>
            <div className="mt-1 truncate text-xs text-muted-foreground">Chờ xử lý, đã xác nhận hoặc đang hoạt động</div>
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><ShieldCheck className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-muted-foreground">Phân hạng & khẩu vị rủi ro</div>
            <div className="mt-1 truncate text-xl font-bold tracking-tight text-foreground">{tierLabel}</div>
            <div className="mt-1 truncate text-xs text-muted-foreground">Khẩu vị: {riskToleranceLabel}</div>
          </div>
        </div>
      </div>

      <nav aria-label="Mục chi tiết nhà đầu tư" role="tablist" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card px-3">
        <button role="tab" aria-selected={activeTab === "personal"} type="button" onClick={() => setActiveTab("personal")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "personal" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <User className="h-4 w-4" /> Thông tin cá nhân
          {activeTab === "personal" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "profile"} type="button" onClick={() => setActiveTab("profile")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "profile" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <Coins className="h-4 w-4" /> Đầu tư & Ngân hàng
          {activeTab === "profile" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "ekyc"} type="button" onClick={() => setActiveTab("ekyc")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "ekyc" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <ShieldCheck className="h-4 w-4" /> Xác thực eKYC
          {activeTab === "ekyc" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "investments"} type="button" onClick={() => setActiveTab("investments")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "investments" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <WalletCards className="h-4 w-4" /> Hoạt động đầu tư
          {activeTab === "investments" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "blockchain"} type="button" onClick={() => setActiveTab("blockchain")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "blockchain" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <Blocks className="h-4 w-4" /> Lịch sử Blockchain
          {activeTab === "blockchain" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
      </nav>

      <div className="space-y-4">
        {activeTab === "personal" ? (
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="border-b border-border/60 p-4">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <CardTitle className="text-base font-semibold">Thông tin cá nhân</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <DetailField label="Mã người dùng">
                  <CopyableId id={investor.user.id} label="mã nhà đầu tư" prefixLength={10} suffixLength={6} maxLength={20} className="text-base" />
                </DetailField>
                <DetailField label="Họ và tên">{investor.user.fullName || "—"}</DetailField>
                <DetailField label="Số điện thoại"><span className="select-all">{investor.user.phoneNumber || "—"}</span></DetailField>
                <DetailField label="Email"><span className="select-all">{investor.user.email || "—"}</span></DetailField>
                <DetailField label="Ngày sinh">{dateOfBirth ? formatDate(dateOfBirth) : "—"}</DetailField>
                <DetailField label="Giới tính">{genderLabel}</DetailField>
                <DetailField label="Quốc tịch">{nationality}</DetailField>
                <DetailField label="Vai trò">{statusLabel(investor.user.primaryRole)}</DetailField>
                <DetailField label="Số định danh (CCCD)">
                  {investor.ekyc?.citizenIdMasked ? <CopyableId id={investor.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono className="text-base" /> : "—"}
                </DetailField>
                <DetailField label="Ngày tham gia">{formatDate(investor.user.createdAt)}</DetailField>
                <DetailField label="Đăng nhập cuối">{formatDate(investor.user.lastLoginAt)}</DetailField>
                <DetailField label="Cập nhật tài khoản">{formatDate(investor.user.updatedAt)}</DetailField>
                <DetailField label="Tạo hồ sơ nhà đầu tư">{formatDate(investor.profile?.createdAt)}</DetailField>
                <DetailField label="Cập nhật hồ sơ nhà đầu tư">{formatDate(investor.profile?.updatedAt)}</DetailField>
                <DetailField label="Địa chỉ thường trú" className="sm:col-span-2 lg:col-span-3">{permanentAddress}</DetailField>
                <DetailField label="Địa chỉ hiện tại" className="sm:col-span-2 lg:col-span-3">{currentAddress}</DetailField>
              </dl>
            </CardContent>
          </Card>
        ) : null}

        {activeTab === "profile" ? (
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="border-b border-border/60 p-4">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-primary" />
                <CardTitle className="text-base font-semibold">Cấu hình đầu tư & Ngân hàng</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <DetailField label="Phân hạng đầu tư">{tierLabel}</DetailField>
                <DetailField label="Khẩu vị rủi ro">{riskToleranceLabel}</DetailField>
                <DetailField label="Thời điểm đánh giá rủi ro">{formatDate(investor.profile?.riskAssessmentAt)}</DetailField>
                <DetailField label="Ngân hàng liên kết">{investor.profile?.bankName || "Chưa thiết lập"}</DetailField>
                <DetailField label="Xác thực tài khoản ngân hàng">
                  {investor.profile?.bankVerifiedAt ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4 shrink-0" /> Đã xác thực · {formatDate(investor.profile.bankVerifiedAt)}
                    </span>
                  ) : "Chưa xác thực"}
                </DetailField>
                <DetailField label="Tạo hồ sơ đầu tư">{formatDate(investor.profile?.createdAt)}</DetailField>
                <DetailField label="Cập nhật hồ sơ đầu tư">{formatDate(investor.profile?.updatedAt)}</DetailField>
              </dl>
            </CardContent>
          </Card>
        ) : null}

        {activeTab === "ekyc" ? (
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="border-b border-border/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <CardTitle className="text-base font-semibold">Kết quả xác thực eKYC</CardTitle>
                </div>
                <Badge variant="outline" className={customerStatusBadgeClass(investor.ekyc?.status, "ekyc")}>
                  {statusLabel(investor.ekyc?.status ?? "NOT_STARTED")}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 p-4 text-sm sm:p-5">
              <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                <DetailField label="Loại giấy tờ">
                  {investor.ekyc?.documentType ? documentTypeLabels[investor.ekyc.documentType] ?? investor.ekyc.documentType : "—"}
                </DetailField>
                <DetailField label="Số định danh (CCCD)">
                  {investor.ekyc?.citizenIdMasked ? <CopyableId id={investor.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono className="text-base" /> : "—"}
                </DetailField>
                <DetailField label="Kiểm tra thực thể">
                  {investor.ekyc?.livenessResult == null ? "Chưa kiểm tra" : investor.ekyc.livenessResult ? "Đạt" : "Không đạt"}
                </DetailField>
                <DetailField label="Khớp khuôn mặt">{formatFaceMatch(investor.ekyc?.faceMatchScore)}</DetailField>
                <DetailField label="Số lần thực hiện">{investor.ekyc?.retryCount ?? 0} lần</DetailField>
                <DetailField label="Thời điểm nộp hồ sơ">{formatDate(investor.ekyc?.submittedAt)}</DetailField>
                <DetailField label="Thời điểm xem xét">{formatDate(investor.ekyc?.reviewedAt)}</DetailField>
                <DetailField label="Thời điểm phê duyệt">{formatDate(investor.ekyc?.approvedAt)}</DetailField>
              </dl>
              <div className="space-y-3 border-t border-border pt-4">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-semibold text-foreground">Thông tin bổ sung</h3>
                </div>
                <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                  <DetailField label="Mã eKYC">
                    {investor.ekyc?.id ? <CopyableId id={investor.ekyc.id} label="mã eKYC" maxLength={28} className="text-base" /> : "—"}
                  </DetailField>
                  <DetailField label="Họ và tên eKYC">{investor.ekyc?.fullName || "—"}</DetailField>
                  <DetailField label="Ngày sinh eKYC">{formatDate(investor.ekyc?.dateOfBirth)}</DetailField>
                  <DetailField label="Giới tính eKYC">
                    {investor.ekyc?.gender ? genderLabels[investor.ekyc.gender] ?? investor.ekyc.gender : "—"}
                  </DetailField>
                  <DetailField label="Quốc tịch eKYC">{nationality}</DetailField>
                  <DetailField label="Địa chỉ thường trú eKYC">{investor.ekyc?.permanentAddress || "—"}</DetailField>
                  <DetailField label="Địa chỉ hiện tại eKYC">{investor.ekyc?.currentAddress || "—"}</DetailField>
                  <DetailField label="Thời điểm hết hạn">{formatDate(investor.ekyc?.expiredAt)}</DetailField>
                  <DetailField label="Thời điểm tạo eKYC">{formatDate(investor.ekyc?.createdAt)}</DetailField>
                  <DetailField label="Thời điểm cập nhật eKYC">{formatDate(investor.ekyc?.updatedAt)}</DetailField>
                </dl>
              </div>
              <EkycImagesInline ekyc={investor.ekyc} />
            </CardContent>
          </Card>
        ) : null}
      </div>

      {activeTab === "investments" ? (
        <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-4 pb-3 border-b border-border/60">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <WalletCards className="h-4 w-4 text-primary" />
              <CardTitle className="text-base font-semibold">
                Hoạt động đầu tư ({filteredInvestments.length}/
                {recentInvestments.length})
              </CardTitle>
            </div>

            {/* Quick status summary counts */}
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => setInvestmentCategory("all")}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  investmentCategory === "all"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Tất cả ({recentInvestments.length})
              </button>
              <button
                type="button"
                onClick={() => setInvestmentCategory("active")}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  investmentCategory === "active"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Đang hoạt động ({counts.active})
              </button>
              <button
                type="button"
                onClick={() => setInvestmentCategory("completed")}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  investmentCategory === "completed"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Đã hoàn tất ({counts.completed})
              </button>
              {counts.cancelled > 0 && (
                <button
                  type="button"
                  onClick={() => setInvestmentCategory("cancelled")}
                  className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                    investmentCategory === "cancelled"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Đã hủy / chuyển nhượng ({counts.cancelled})
                </button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-3">
          {/* Search bar */}
          <div className="relative max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={investmentSearch}
              onChange={(e) => setInvestmentSearch(e.target.value)}
              placeholder="Tìm theo mã khoản đầu tư, mã khoản vay..."
              className="h-9 w-full rounded-md border border-border bg-background pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>

          {/* Table */}
          {filteredInvestments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground italic">
              Không có khoản đầu tư nào phù hợp với bộ lọc.
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border/80">
              <Table className="min-w-[700px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Khoản đầu tư</TableHead>
                    <TableHead>Khoản vay mục tiêu</TableHead>
                    <TableHead className="text-right">Số tiền đầu tư</TableHead>
                    <TableHead className="text-center">Trạng thái</TableHead>
                    <TableHead>Ngày đầu tư</TableHead>
                    <TableHead>Giao dịch Blockchain</TableHead>
                    <TableHead className="text-right">Thao tác</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredInvestments.slice(0, 10).map((investment) => (
                    <TableRow key={investment.id}>
                      <TableCell className="whitespace-nowrap">
                        <CopyableId
                          id={investment.id}
                          label="mã khoản đầu tư"
                          prefixLength={10}
                          suffixLength={5}
                        />
                      </TableCell>

                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <CopyableId
                            id={investment.loanId}
                            label="mã khoản vay"
                            prefixLength={8}
                            suffixLength={4}
                          />
                          <Link
                            href={`/loan-applications/${encodeURIComponent(
                              investment.loanId,
                            )}`}
                            className="text-primary transition-colors hover:text-primary/80"
                            title="Xem khoản vay mục tiêu"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
                        {formatMoney(investment.amount)}
                      </TableCell>

                      <TableCell className="whitespace-nowrap text-center">
                        <Badge
                          variant="outline"
                          className={customerStatusBadgeClass(
                            investment.status,
                            "investment",
                          )}
                        >
                          {INVESTMENT_STATUS_MAP[investment.status] ??
                            statusLabel(investment.status, "investments")}
                        </Badge>
                      </TableCell>

                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(investment.createdAt)}
                      </TableCell>

                      <TableCell className="whitespace-nowrap">
                        {investment.blockchainTxId ? (
                          <CopyableId
                            id={investment.blockchainTxId}
                            label="Tx Hash"
                            maxLength={16}
                            prefixLength={8}
                            suffixLength={4}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      <TableCell className="whitespace-nowrap text-right">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="group/btn h-8 gap-1.5 px-3 text-xs font-medium"
                        >
                          <Link
                            href={`/loan-applications/${encodeURIComponent(
                              investment.loanId,
                            )}`}
                          >
                            Chi tiết vay
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:text-primary" />
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {filteredInvestments.length > 10 && (
            <div className="flex items-center justify-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("investments")}
                className="h-9 text-sm font-medium gap-1.5"
              >
                <WalletCards className="h-3.5 w-3.5 text-primary" />
                Xem toàn bộ {investor.recentInvestments.length} khoản đầu tư
              </Button>
            </div>
          )}
        </CardContent>
        </Card>
      ) : null}

      {activeTab === "blockchain" ? (
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="border-b border-border/60 p-4">
            <div className="flex items-center gap-2"><Blocks className="h-4 w-4 text-primary" /><CardTitle className="text-base font-semibold">Lịch sử Blockchain</CardTitle></div>
          </CardHeader>
          <CardContent className="space-y-3 p-4">
            <p className="text-xs text-muted-foreground">Gồm các lần đầu tư, hợp đồng đã ký và phần trả nợ được phân bổ cho nhà đầu tư. Thông tin cá nhân được bảo mật tại PERA; hệ thống chỉ lưu dấu vết nghiệp vụ để kiểm chứng khi cần.</p>
            <BlockchainEventTimeline
              {...blockchainTimeline}
              events={blockchainEvents}
              loading={blockchainEventsLoading}
            />
          </CardContent>
        </Card>
      ) : null}

    </div>
  );
}
