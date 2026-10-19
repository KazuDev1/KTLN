"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  ExternalLink,
  Eye,
  FileText,
  Landmark,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  User,
  UserCheck,
  WalletCards,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyableId } from "@/components/ui/copyable-id";
import { formatDate, formatMoney } from "@/lib/business-format";
import { statusLabel } from "@/lib/display-labels";
import { RelatedWorkspace } from "@/features/workspace/workspace-panel";
import type { InvestorDetail } from "../types";
import {
  type DetailModal,
  customerStatusBadgeClass,
  documentTypeLabels,
  fineractStatusLabels,
  genderLabels,
  investmentTierLabels,
  riskToleranceLabels,
} from "./customer-directory-shared";

export interface InvestorDetailViewProps {
  investor: InvestorDetail;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenModal: (modal: DetailModal) => void;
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
  onRefresh,
  isRefreshing,
  onOpenModal,
}: InvestorDetailViewProps) {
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
    let activeAmount = 0;

    for (const inv of recentInvestments) {
      if (["ACTIVE", "CONFIRMED", "PENDING"].includes(inv.status)) {
        active++;
        activeAmount += inv.amount || 0;
      } else if (["COMPLETED", "REPAID", "SETTLED"].includes(inv.status)) {
        completed++;
      } else if (
        ["CANCELLED", "FAILED", "TRANSFERRED", "REFUNDED"].includes(inv.status)
      ) {
        cancelled++;
      }
    }

    return { active, completed, cancelled, activeAmount };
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

  // Initials for avatar
  const initials = investor.user.fullName
    ? investor.user.fullName
        .split(" ")
        .map((p) => p[0])
        .filter(Boolean)
        .slice(-2)
        .join("")
        .toUpperCase()
    : "NDT";

  // Resolved personal info
  const dateOfBirth = investor.user.dateOfBirth || investor.ekyc?.dateOfBirth;
  const rawGender = investor.user.gender || investor.ekyc?.gender;
  const genderLabel = rawGender ? genderLabels[rawGender] ?? rawGender : "Chưa cập nhật";
  const permanentAddress = investor.ekyc?.permanentAddress || "Chưa cập nhật";
  const currentAddress =
    investor.ekyc?.currentAddress ||
    investor.ekyc?.permanentAddress ||
    "Chưa cập nhật";
  const nationality = investor.ekyc?.nationality || "Việt Nam";

  // Risk & Tier labels
  const riskTolerance = investor.profile?.riskTolerance;
  const riskToleranceLabel = riskTolerance
    ? riskToleranceLabels[riskTolerance] ?? riskTolerance
    : "Chưa đánh giá";

  const rawTier = investor.profile?.investmentTier || "STANDARD";
  const tierLabel = investmentTierLabels[rawTier] ?? rawTier;

  return (
    <div className="space-y-4">
      {/* 1. Header Profile Banner */}
      <Card className="overflow-hidden border-border/80 bg-gradient-to-r from-card via-card to-primary-soft/10 shadow-xs">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            {/* Left: Avatar + Identity + Contact */}
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="relative flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 via-primary/10 to-primary/5 border border-primary/25 text-primary font-bold text-base shadow-xs">
                {initials}
                <div
                  className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-background border border-border shadow-xs"
                  title="Nhà đầu tư xác thực"
                >
                  <UserCheck className="h-2.5 w-2.5 text-primary" />
                </div>
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-foreground truncate sm:text-xl">
                    {investor.user.fullName || "Nhà đầu tư"}
                  </h1>

                  {/* Copyable User ID */}
                  <CopyableId
                    id={investor.user.id}
                    label="mã nhà đầu tư"
                    prefixLength={10}
                    suffixLength={5}
                  />

                  {/* Account Status Badge */}
                  <Badge
                    variant="outline"
                    className={customerStatusBadgeClass(
                      investor.user.status,
                      "status",
                    )}
                  >
                    {statusLabel(investor.user.status)}
                  </Badge>

                  {/* eKYC Status Badge */}
                  <Badge
                    variant="outline"
                    className={customerStatusBadgeClass(
                      investor.user.ekycStatus,
                      "ekyc",
                    )}
                  >
                    {investor.user.ekycStatus === "APPROVED"
                      ? "Đã xác thực eKYC"
                      : investor.user.ekycStatus === "REJECTED"
                      ? "eKYC bị từ chối"
                      : "eKYC chờ duyệt"}
                  </Badge>

                  {/* Investment Tier Badge */}
                  <Badge
                    variant="outline"
                    className="border-primary/40 bg-primary/10 text-primary font-semibold text-[10px] uppercase tracking-wider"
                  >
                    {tierLabel}
                  </Badge>
                </div>

                {/* Contact & Timeline Info */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {investor.user.phoneNumber && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                      <span className="font-medium text-foreground select-all">
                        {investor.user.phoneNumber}
                      </span>
                    </div>
                  )}

                  {investor.user.email && (
                    <div className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                      <span className="font-medium text-foreground select-all">
                        {investor.user.email}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                    <span>Tham gia: {formatDate(investor.user.createdAt)}</span>
                  </div>

                  {investor.user.lastLoginAt && (
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                      <span>
                        Đăng nhập cuối: {formatDate(investor.user.lastLoginAt)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-2 self-start md:self-center shrink-0">
              <Button
                variant="outline"
                size="sm"
                asChild
                className="h-8 gap-1.5 text-xs font-medium"
              >
                <Link href="/investors">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Danh sách
                </Link>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={isRefreshing}
                className="h-8 gap-1.5 text-xs font-medium"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                />
                Làm mới
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Tổng quan tài chính (4 KPI Cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Card 1: Tổng vốn đầu tư lịch sử */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tổng vốn đầu tư lịch sử</span>
            <Landmark className="h-4 w-4 text-primary shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {formatMoney(investor.investmentSummary.totalAmount)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {investor.investmentSummary.totalCount} khoản đầu tư đã ghi nhận
          </div>
        </div>

        {/* Card 2: Khoản đầu tư đang hoạt động */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Danh mục đang hoạt động</span>
            <Activity className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {investor.investmentSummary.activeCount} khoản
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {counts.activeAmount > 0
              ? `Vốn đang sinh lời: ${formatMoney(counts.activeAmount)}`
              : "Thu hồi vốn và nhận lãi theo kỳ hạn"}
          </div>
        </div>

        {/* Card 3: Phân hạng & Khẩu vị rủi ro */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Phân hạng & Khẩu vị</span>
            <ShieldCheck className="h-4 w-4 text-blue-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {tierLabel}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            Khẩu vị: {riskToleranceLabel}
          </div>
        </div>

        {/* Card 4: Tài khoản Core Banking (Fineract) */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tài khoản Core Banking</span>
            <WalletCards className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {investor.fineract.savingsAccounts.length > 0 ? (
              `${investor.fineract.savingsAccounts.length} tài khoản`
            ) : (
              <span className="text-sm font-normal text-muted-foreground">
                Chưa liên kết
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {investor.fineract.client?.status ? (
              <span>
                Core:{" "}
                {fineractStatusLabels[investor.fineract.client.status] ??
                  investor.fineract.client.status}
              </span>
            ) : (
              "Chưa có bằng chứng đồng bộ số dư"
            )}
          </div>
        </div>
      </div>

      {/* 3. Hồ sơ nhà đầu tư (3 Profile Cards) */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        {/* Card A: Thông tin cá nhân & Liên hệ */}
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="p-4 pb-2 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Thông tin cá nhân & Liên hệ
                </CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenModal("account")}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Chi tiết
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <dt className="text-muted-foreground text-[11px]">Họ và tên:</dt>
                <dd className="font-semibold text-foreground">
                  {investor.user.fullName || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Ngày sinh:</dt>
                <dd className="text-foreground">
                  {dateOfBirth ? formatDate(dateOfBirth) : "Chưa cập nhật"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Giới tính:</dt>
                <dd className="text-foreground">{genderLabel}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Quốc tịch:</dt>
                <dd className="text-foreground">{nationality}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Số điện thoại:</dt>
                <dd className="font-semibold text-foreground select-all">
                  {investor.user.phoneNumber || "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Email:</dt>
                <dd className="font-medium text-foreground select-all truncate">
                  {investor.user.email || "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">
                  Địa chỉ thường trú (theo CCCD):
                </dt>
                <dd className="text-foreground text-[11px] line-clamp-2">
                  {permanentAddress}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Địa chỉ hiện tại:</dt>
                <dd className="text-foreground text-[11px] line-clamp-2">
                  {currentAddress}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Card B: Cấu hình đầu tư & Ngân hàng liên kết */}
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="p-4 pb-2 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-emerald-500" />
                <CardTitle className="text-sm font-semibold">
                  Cấu hình đầu tư & Ngân hàng
                </CardTitle>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenModal("account")}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Chi tiết
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">
                  Ngân hàng liên kết:
                </dt>
                <dd className="font-semibold text-foreground">
                  {investor.profile?.bankName || "Chưa thiết lập"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">
                  Xác thực tài khoản ngân hàng:
                </dt>
                <dd className="text-foreground">
                  {investor.profile?.bankVerifiedAt ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Đã xác thực ({formatDate(investor.profile.bankVerifiedAt)})
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Chưa xác thực</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Khẩu vị rủi ro:
                </dt>
                <dd className="font-semibold text-foreground">
                  {riskToleranceLabel}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Thời điểm đánh giá:
                </dt>
                <dd className="text-foreground">
                  {investor.profile?.riskAssessmentAt
                    ? formatDate(investor.profile.riskAssessmentAt)
                    : "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">
                  Bảo mật giao dịch:
                </dt>
                <dd className="text-foreground flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                  Smart OTP & Mã PIN (Đã kích hoạt trên Mobile)
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">
                  Cập nhật hồ sơ lần cuối:
                </dt>
                <dd className="text-foreground">
                  {investor.profile?.updatedAt
                    ? formatDate(investor.profile.updatedAt)
                    : "—"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {/* Card C: Xác thực định danh eKYC */}
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="p-4 pb-2 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Xác thực định danh eKYC
                </CardTitle>
              </div>
              <Badge
                variant="outline"
                className={customerStatusBadgeClass(
                  investor.ekyc?.status,
                  "ekyc",
                )}
              >
                {investor.ekyc?.status === "APPROVED"
                  ? "Đã duyệt"
                  : investor.ekyc?.status === "REJECTED"
                  ? "Bị từ chối"
                  : "Chờ duyệt"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-2.5">
            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Loại giấy tờ:</dt>
                <dd className="font-semibold text-foreground">
                  {investor.ekyc?.documentType
                    ? documentTypeLabels[investor.ekyc.documentType] ??
                      investor.ekyc.documentType
                    : "Căn cước công dân (CCCD)"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Số định danh (CCCD):
                </dt>
                <dd className="font-semibold text-foreground">
                  {investor.ekyc?.citizenIdMasked ? (
                    <CopyableId
                      id={investor.ekyc.citizenIdMasked}
                      label="số CCCD"
                      maxLength={20}
                      mono={true}
                    />
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Số lần thực hiện:
                </dt>
                <dd className="text-foreground">
                  {investor.ekyc?.retryCount ?? 0} lần
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Thời điểm nộp hồ sơ:
                </dt>
                <dd className="text-foreground">
                  {investor.ekyc?.submittedAt
                    ? formatDate(investor.ekyc.submittedAt)
                    : "Chưa nộp"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">
                  Thời điểm phê duyệt:
                </dt>
                <dd className="text-foreground">
                  {investor.ekyc?.approvedAt
                    ? formatDate(investor.ekyc.approvedAt)
                    : "Chưa duyệt"}
                </dd>
              </div>
            </dl>

            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenModal("ekyc")}
              className="w-full text-xs gap-1.5 h-8 mt-1 border-dashed"
            >
              <Eye className="h-3.5 w-3.5 text-primary" />
              Mở hình ảnh giấy tờ & hồ sơ eKYC chi tiết
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* 4. Hoạt động đầu tư (Investment Activity Section) */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-4 pb-3 border-b border-border/60">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <WalletCards className="h-4 w-4 text-primary" />
              <CardTitle className="text-sm font-semibold">
                Hoạt động đầu tư ({filteredInvestments.length}/
                {recentInvestments.length})
              </CardTitle>
            </div>

            {/* Quick status summary counts */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setInvestmentCategory("all")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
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
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>

          {/* Table */}
          {filteredInvestments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground italic">
              Không có khoản đầu tư nào phù hợp với bộ lọc.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/80">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">
                  <tr>
                    <th className="py-2.5 px-3">Khoản đầu tư</th>
                    <th className="py-2.5 px-3">Khoản vay mục tiêu</th>
                    <th className="py-2.5 px-3">Số tiền đầu tư</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái</th>
                    <th className="py-2.5 px-3">Ngày đầu tư</th>
                    <th className="py-2.5 px-3">Giao dịch Blockchain</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredInvestments.slice(0, 10).map((investment) => {
                    return (
                      <tr
                        key={investment.id}
                        className="transition-colors hover:bg-muted/30"
                      >
                        {/* Col 1: Mã đầu tư */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <CopyableId
                            id={investment.id}
                            label="mã khoản đầu tư"
                            prefixLength={10}
                            suffixLength={5}
                          />
                        </td>

                        {/* Col 2: Khoản vay mục tiêu */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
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
                              className="text-primary hover:text-primary/80 transition-colors"
                              title="Xem khoản vay mục tiêu"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        </td>

                        {/* Col 3: Số tiền đầu tư */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-foreground">
                            {formatMoney(investment.amount)}
                          </div>
                        </td>

                        {/* Col 4: Trạng thái */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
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
                        </td>

                        {/* Col 5: Ngày đầu tư */}
                        <td className="py-2.5 px-3 whitespace-nowrap text-muted-foreground">
                          {formatDate(investment.createdAt)}
                        </td>

                        {/* Col 6: Blockchain Tx */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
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
                        </td>

                        {/* Col 7: Thao tác */}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="group/btn h-7.5 gap-1.5 px-3 text-xs font-medium hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150 shadow-2xs"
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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filteredInvestments.length > 10 && (
            <div className="flex items-center justify-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("investments")}
                className="h-8 text-xs font-medium gap-1.5"
              >
                <WalletCards className="h-3.5 w-3.5 text-primary" />
                Xem toàn bộ {investor.recentInvestments.length} khoản đầu tư
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5. Phân tách thông tin kỹ thuật & Core Banking (Collapsible Section) */}
      <details className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-xs">
        <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-primary" />
            <span>
              Thông tin kỹ thuật & Hệ thống liên kết (Core Banking, Fineract & Metadata)
            </span>
          </div>
          <span className="text-[11px] font-normal text-muted-foreground/80">
            Mặc định thu gọn · Nhấn để tra cứu mã ID hệ thống
          </span>
        </summary>

        <div className="border-t border-border/60 p-4 space-y-4 bg-muted/10 text-xs">
          {/* Section A: Internal IDs */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" /> Định danh hệ thống & Dữ liệu nội bộ
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-lg border border-border/60 bg-card p-3">
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Mã người dùng (User ID):
                </span>
                <CopyableId
                  id={investor.user.id}
                  maxLength={50}
                  label="User ID"
                />
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Vai trò chính:
                </span>
                <span className="font-medium text-foreground">
                  {investor.user.primaryRole}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Tất cả vai trò:
                </span>
                <span className="font-medium text-foreground">
                  {investor.user.roles.join(", ")}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Mã hồ sơ eKYC:
                </span>
                {investor.ekyc?.id ? (
                  <CopyableId
                    id={investor.ekyc.id}
                    maxLength={50}
                    label="eKYC ID"
                  />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Mã hồ sơ nhà đầu tư:
                </span>
                {investor.profile?.userId ? (
                  <CopyableId
                    id={investor.profile.userId}
                    maxLength={50}
                    label="Profile ID"
                  />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  Cập nhật bản ghi lần cuối:
                </span>
                <span className="text-foreground">
                  {formatDate(investor.user.updatedAt)}
                </span>
              </div>
            </div>
          </div>

          {/* Section B: Fineract Core Banking */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" /> Đồng bộ Fineract Core Banking
            </h3>
            {investor.fineract.client ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border border-border/60 bg-card p-3 mb-3">
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Fineract Client ID:
                  </span>
                  <CopyableId
                    id={investor.fineract.client.clientId}
                    maxLength={50}
                    label="Client ID"
                  />
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Số tài khoản Fineract:
                  </span>
                  {investor.fineract.client.accountNo ? (
                    <CopyableId
                      id={investor.fineract.client.accountNo}
                      maxLength={50}
                      label="Account No"
                    />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Trạng thái Core:
                  </span>
                  <span className="font-medium text-foreground">
                    {fineractStatusLabels[investor.fineract.client.status] ??
                      investor.fineract.client.status}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Đồng bộ lần cuối:
                  </span>
                  <span className="text-foreground">
                    {formatDate(investor.fineract.client.lastSyncedAt)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-3 text-muted-foreground italic mb-3">
                Chưa có thông tin khách hàng Core Banking (Fineract).
              </div>
            )}

            {/* Savings accounts list */}
            {investor.fineract.savingsAccounts.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-border/80">
                <table className="w-full text-left text-xs min-w-[650px]">
                  <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">
                    <tr>
                      <th className="py-2 px-3">Số tài khoản</th>
                      <th className="py-2 px-3">Fineract Savings ID</th>
                      <th className="py-2 px-3">Ngân hàng / Cổng</th>
                      <th className="py-2 px-3">Tiền tệ</th>
                      <th className="py-2 px-3 text-center">Mặc định</th>
                      <th className="py-2 px-3">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 bg-card">
                    {investor.fineract.savingsAccounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-muted/20">
                        <td className="py-2 px-3 font-mono">
                          {acc.accountNo ? (
                            <CopyableId
                              id={acc.accountNo}
                              label="số tài khoản"
                              maxLength={20}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px]">
                          <CopyableId
                            id={acc.fineractSavingsAccountId}
                            label="savings ID"
                            maxLength={20}
                          />
                        </td>
                        <td className="py-2 px-3 text-foreground">
                          {acc.bankName || acc.provider || "—"}
                        </td>
                        <td className="py-2 px-3">{acc.currency || "VND"}</td>
                        <td className="py-2 px-3 text-center">
                          {acc.isDefault ? (
                            <span className="text-emerald-500 font-semibold">
                              ✓
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <Badge
                            variant="outline"
                            className={customerStatusBadgeClass(acc.status)}
                          >
                            {fineractStatusLabels[acc.status] ?? acc.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </details>

      {/* 6. Hồ sơ khách hàng 360° (Customer 360 Workspace) */}
      <RelatedWorkspace
        entity="customer"
        id={investor.user.id}
        kind="investor"
      />
    </div>
  );
}
