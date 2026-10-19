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
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
  WalletCards,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyableId } from "@/components/ui/copyable-id";
import { formatDate, formatMoney, loanStatusLabel } from "@/lib/business-format";
import { statusLabel } from "@/lib/display-labels";
import { RelatedWorkspace } from "@/features/workspace/workspace-panel";
import type { BorrowerDetail } from "../types";
import {
  type DetailModal,
  customerStatusBadgeClass as statusBadgeClass,
  documentTypeLabels,
  fineractStatusLabels,
  genderLabels,
} from "./customer-directory-shared";

export type { DetailModal };

const employmentStatusLabels: Record<string, string> = {
  EMPLOYED: "Đang đi làm (Có hợp đồng)",
  SELF_EMPLOYED: "Kinh doanh tự do",
  BUSINESS_OWNER: "Chủ doanh nghiệp",
  UNEMPLOYED: "Chưa có việc làm",
  STUDENT: "Sinh viên",
  RETIRED: "Đã nghỉ hưu",
};

const creditRatingLabels: Record<string, string> = {
  POOR: "Yếu",
  BELOW_AVERAGE: "Dưới trung bình",
  FAIR: "Trung bình",
  AVERAGE: "Khá",
  GOOD: "Tốt",
  VERY_GOOD: "Rất tốt",
  EXCELLENT: "Xuất sắc",
};

const debtGroupLabels: Record<number, string> = {
  1: "Nhóm 1 (Đủ tiêu chuẩn)",
  2: "Nhóm 2 (Cần chú ý)",
  3: "Nhóm 3 (Dưới tiêu chuẩn)",
  4: "Nhóm 4 (Nghi ngờ)",
  5: "Nhóm 5 (Khả năng mất vốn)",
};

const formatFaceMatch = (score: number | null | undefined) => {
  if (score == null) return "—";
  const percent = score <= 1 ? Math.round(score * 100) : Math.round(score);
  return `${percent}%`;
};

export function BorrowerDetailView({
  borrower,
  onRefresh,
  isRefreshing = false,
  onOpenModal,
}: {
  borrower: BorrowerDetail;
  onRefresh: () => void;
  isRefreshing?: boolean;
  onOpenModal: (modal: DetailModal) => void;
}) {
  const [loanSearch, setLoanSearch] = useState("");
  const [loanCategory, setLoanCategory] = useState<
    "all" | "funding" | "inRepayment" | "settled" | "cancelled"
  >("all");

  const recentLoans = useMemo(
    () => borrower.recentLoans ?? [],
    [borrower.recentLoans],
  );

  // Group loan counts by actual statuses
  const counts = useMemo(() => {
    let funding = 0;
    let inRepayment = 0;
    let settled = 0;
    let cancelled = 0;

    for (const loan of recentLoans) {
      if (["FUNDING", "FUNDED", "DRAFT", "SUBMITTED", "APPROVED"].includes(loan.status)) {
        funding++;
      } else if (["ACTIVE", "DISBURSING", "OVERDUE", "DEFAULTED"].includes(loan.status)) {
        inRepayment++;
      } else if (["SETTLED", "REPAID", "CLOSED"].includes(loan.status)) {
        settled++;
      } else if (["CANCELLED", "REJECTED"].includes(loan.status)) {
        cancelled++;
      }
    }

    return { funding, inRepayment, settled, cancelled };
  }, [recentLoans]);

  // Filter and sort loans
  const filteredLoans = useMemo(() => {
    let list = [...recentLoans];

    // Filter by tab
    if (loanCategory === "funding") {
      list = list.filter((l) =>
        ["FUNDING", "FUNDED", "DRAFT", "SUBMITTED", "APPROVED"].includes(l.status)
      );
    } else if (loanCategory === "inRepayment") {
      list = list.filter((l) =>
        ["ACTIVE", "DISBURSING", "OVERDUE", "DEFAULTED"].includes(l.status)
      );
    } else if (loanCategory === "settled") {
      list = list.filter((l) => ["SETTLED", "REPAID", "CLOSED"].includes(l.status));
    } else if (loanCategory === "cancelled") {
      list = list.filter((l) => ["CANCELLED", "REJECTED"].includes(l.status));
    }

    // Filter by search
    if (loanSearch.trim()) {
      const q = loanSearch.trim().toLowerCase();
      list = list.filter(
        (l) =>
          l.id.toLowerCase().includes(q) ||
          (l.purpose && l.purpose.toLowerCase().includes(q))
      );
    }

    // Priority sort: Overdue -> Active/Disbursing -> Funded -> Funding -> Settled -> Cancelled
    const priority = (status: string) => {
      if (status === "OVERDUE" || status === "DEFAULTED") return 1;
      if (status === "ACTIVE" || status === "DISBURSING") return 2;
      if (status === "FUNDED") return 3;
      if (["FUNDING", "DRAFT", "SUBMITTED", "APPROVED"].includes(status)) return 4;
      if (["SETTLED", "REPAID", "CLOSED"].includes(status)) return 5;
      return 6;
    };

    list.sort((a, b) => {
      const prioA = priority(a.status);
      const prioB = priority(b.status);
      if (prioA !== prioB) return prioA - prioB;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return list;
  }, [recentLoans, loanCategory, loanSearch]);

  // Outstanding exposure logic
  const outstandingInfo = useMemo(() => {
    if (borrower.capacity?.outstandingExposure != null) {
      return {
        display: formatMoney(borrower.capacity.outstandingExposure),
        isVerified: true,
        subtext: "Số dư nợ thực tế đã đối soát từ Core Banking",
      };
    }
    const hasActiveLoans = counts.inRepayment > 0;
    if (hasActiveLoans) {
      return {
        display: "Chưa xác minh",
        isVerified: false,
        subtext: "Chưa có bằng chứng đồng bộ số dư từ hệ thống lõi",
      };
    }
    return {
      display: "0 đ",
      isVerified: true,
      subtext: "Không có khoản vay đang trả nợ",
    };
  }, [borrower.capacity, counts.inRepayment]);

  // Initials for avatar
  const initials = borrower.user.fullName
    ? borrower.user.fullName
        .split(" ")
        .map((p) => p[0])
        .filter(Boolean)
        .slice(-2)
        .join("")
        .toUpperCase()
    : "NV";

  // Resolved personal info
  const dateOfBirth = borrower.user.dateOfBirth || borrower.ekyc?.dateOfBirth;
  const rawGender = borrower.user.gender || borrower.ekyc?.gender;
  const genderLabel = rawGender ? (genderLabels[rawGender] ?? rawGender) : "Chưa cập nhật";
  const permanentAddress = borrower.ekyc?.permanentAddress || "Chưa cập nhật";
  const currentAddress = borrower.ekyc?.currentAddress || borrower.ekyc?.permanentAddress || "Chưa cập nhật";
  const nationality = borrower.ekyc?.nationality || "Việt Nam";

  return (
    <div className="space-y-4">
      {/* 1. Header / Navigation Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground w-fit"
        >
          <Link href="/borrowers">
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách người vay
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="h-8 gap-1.5 px-3 text-xs font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenModal("account")}
            className="h-8 gap-1.5 px-3 text-xs font-medium"
          >
            <Eye className="h-3.5 w-3.5 text-primary" />
            Xem hồ sơ tài khoản đầy đủ
          </Button>
        </div>
      </div>

      {/* Profile Summary Card */}
      <Card className="border-border/80 shadow-xs">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {/* Avatar circle */}
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary text-base">
              {initials}
            </div>

            {/* Profile Info */}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-foreground truncate">
                  {borrower.user.fullName}
                </h1>

                {/* Account Status */}
                <Badge
                  variant="outline"
                  className={statusBadgeClass(borrower.user.status, "status")}
                >
                  {statusLabel(borrower.user.status)}
                </Badge>

                {/* eKYC Status */}
                <Badge
                  variant="outline"
                  className={statusBadgeClass(borrower.ekyc?.status, "ekyc")}
                >
                  {borrower.ekyc?.status === "APPROVED" ? (
                    <ShieldCheck className="h-3 w-3 shrink-0 mr-1 text-emerald-500" />
                  ) : (
                    <ShieldAlert className="h-3 w-3 shrink-0 mr-1 text-amber-500" />
                  )}
                  {statusLabel(borrower.ekyc?.status ?? "NOT_STARTED")}
                </Badge>

                {/* Credit Rating Badge */}
                {borrower.credit.score != null && (
                  <Badge
                    variant="outline"
                    className="border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold"
                  >
                    Hạng {borrower.credit.rating ?? "—"}
                    {borrower.credit.rating && creditRatingLabels[borrower.credit.rating]
                      ? ` (${creditRatingLabels[borrower.credit.rating]})`
                      : ""}{" "}
                    · {borrower.credit.score} điểm
                  </Badge>
                )}
              </div>

              {/* Subtitle / Metadata items */}
              <div className="flex flex-wrap items-center gap-y-1.5 gap-x-4 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground/80">Mã KH:</span>
                  <CopyableId id={borrower.user.id} label="mã người vay" prefixLength={10} suffixLength={5} />
                </div>

                {borrower.user.phoneNumber && (
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                    <span className="font-medium text-foreground select-all">
                      {borrower.user.phoneNumber}
                    </span>
                  </div>
                )}

                {borrower.user.email && (
                  <div className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                    <span className="font-medium text-foreground select-all">
                      {borrower.user.email}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                  <span>Tham gia: {formatDate(borrower.user.createdAt)}</span>
                </div>

                {borrower.user.lastLoginAt && (
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                    <span>Đăng nhập cuối: {formatDate(borrower.user.lastLoginAt)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2. Tổng quan tài chính (4 KPI Cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Card 1: Tổng tiền vay lịch sử */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Tổng vốn vay lịch sử</span>
            <Landmark className="h-4 w-4 text-primary shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {formatMoney(borrower.loanSummary.totalAmount)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {borrower.loanSummary.totalCount} khoản vay đã đăng ký (trừ khoản hủy)
          </div>
        </div>

        {/* Card 2: Dư nợ hiện tại */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Dư nợ hiện tại</span>
            <Coins className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {outstandingInfo.isVerified ? (
              outstandingInfo.display
            ) : (
              <span className="text-amber-600 dark:text-amber-400 font-semibold text-lg">
                {outstandingInfo.display}
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate" title={outstandingInfo.subtext}>
            {outstandingInfo.subtext}
          </div>
        </div>

        {/* Card 3: Khoản vay đang hoạt động */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Khoản vay đang hoạt động</span>
            <Activity className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {borrower.loanSummary.activeCount} khoản
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {counts.funding} đang gọi vốn · {counts.inRepayment} đang trả nợ
          </div>
        </div>

        {/* Card 4: Hạn mức tín dụng */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 transition-shadow hover:shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Hạn mức tín dụng</span>
            <CreditCard className="h-4 w-4 text-blue-500 shrink-0" />
          </div>
          <div className="mt-2 text-xl font-bold tracking-tight text-foreground truncate">
            {borrower.credit.creditLimit ? (
              formatMoney(borrower.credit.creditLimit)
            ) : (
              <span className="text-muted-foreground text-sm font-normal">Chưa có hạn mức</span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground truncate">
            {borrower.credit.rating
              ? `Xếp hạng ${borrower.credit.rating}${
                  creditRatingLabels[borrower.credit.rating]
                    ? ` (${creditRatingLabels[borrower.credit.rating]})`
                    : ""
                } · Tối đa/khoản`
              : "Chưa phân hạng tín dụng"}
          </div>
        </div>
      </div>

      {/* 3. Hiển thị ĐẦY ĐỦ thông tin khách hàng (3 Cards phân cấp logic) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Card 1: Thông tin cá nhân & Cư trú */}
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Thông tin cá nhân & Liên hệ
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("account")}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <Eye className="h-3 w-3 text-muted-foreground" />
                Xem thêm
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs flex-1">
            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <dt className="text-muted-foreground text-[11px]">Họ và tên:</dt>
                <dd className="font-semibold text-foreground truncate" title={borrower.user.fullName}>
                  {borrower.user.fullName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Số điện thoại:</dt>
                <dd className="font-semibold text-foreground select-all">
                  {borrower.user.phoneNumber || "Chưa cập nhật"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Email:</dt>
                <dd className="font-semibold text-foreground truncate select-all" title={borrower.user.email ?? ""}>
                  {borrower.user.email || "Chưa cập nhật"}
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
                <dt className="text-muted-foreground text-[11px]">Số định danh (CCCD):</dt>
                <dd className="text-foreground">
                  {borrower.ekyc?.citizenIdMasked ? (
                    <CopyableId id={borrower.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono={true} />
                  ) : (
                    "Chưa cập nhật"
                  )}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Địa chỉ thường trú:</dt>
                <dd className="text-foreground truncate" title={permanentAddress}>
                  {permanentAddress}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Địa chỉ hiện tại:</dt>
                <dd className="text-foreground truncate" title={currentAddress}>
                  {currentAddress}
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
              <span>Ngày tạo tài khoản:</span>
              <span className="font-medium text-foreground">{formatDate(borrower.user.createdAt)}</span>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Hồ sơ tín dụng & Khả năng vay */}
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Hồ sơ tín dụng & Khả năng vay
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("credit")}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <Eye className="h-3 w-3 text-muted-foreground" />
                Chi tiết
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3.5 text-xs flex-1">
            <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-border/60 bg-muted/20 p-2.5">
              <div>
                <span className="text-muted-foreground block text-[11px]">Điểm tín dụng</span>
                <span className="text-base font-bold text-foreground">
                  {borrower.credit.score ?? "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Xếp hạng</span>
                <span className="text-base font-bold text-primary truncate block" title={borrower.credit.rating ?? ""}>
                  {borrower.credit.rating ? `Hạng ${borrower.credit.rating}` : "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Nhóm nợ</span>
                <span className="text-base font-bold text-foreground">
                  {borrower.credit.debtGroup ? `Nhóm ${borrower.credit.debtGroup}` : "Nhóm 1"}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div>
                <dt className="text-muted-foreground text-[11px]">Hạn mức tối đa/khoản:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.credit.creditLimit ? formatMoney(borrower.credit.creditLimit) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Thu nhập khai báo:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.profile?.monthlyIncome ? formatMoney(borrower.profile.monthlyIncome) : "Chưa khai báo"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Nơi làm việc:</dt>
                <dd className="text-foreground truncate" title={borrower.profile?.employerName ?? ""}>
                  {borrower.profile?.employerName || "Chưa cập nhật"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Tình trạng việc làm:</dt>
                <dd className="text-foreground">
                  {borrower.profile?.employmentStatus
                    ? (employmentStatusLabels[borrower.profile.employmentStatus] ?? borrower.profile.employmentStatus)
                    : "Chưa cập nhật"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Trạng thái phân hạng:</dt>
                <dd className="text-foreground">
                  {borrower.credit.rating
                    ? `${debtGroupLabels[borrower.credit.debtGroup ?? 1] ?? "Nhóm 1"} · ${creditRatingLabels[borrower.credit.rating] ?? borrower.credit.rating}`
                    : "Chưa có phân hạng"}
                </dd>
              </div>
            </dl>

            <div className="rounded-md border border-border/60 bg-muted/20 p-2 text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground">Khả năng vay: </span>
              {borrower.capacity ? (
                <span>Hạn mức còn lại: {formatMoney(borrower.capacity.availableBorrowingLimit)}</span>
              ) : (
                <span>Chưa xác minh từ hệ thống lõi. Directory API không kích hoạt ghi nhận đối soát để tránh phát sinh dữ liệu thừa.</span>
              )}
            </div>

            <div className="pt-2 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
              <span>Cập nhật điểm gần nhất:</span>
              <span className="font-medium text-foreground">
                {borrower.credit.updatedAt ? formatDate(borrower.credit.updatedAt) : "Chưa cập nhật"}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Xác thực danh tính (eKYC) */}
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold">
                  Xác thực danh tính (eKYC)
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("ekyc")}
                className="h-7 gap-1 px-2.5 text-xs font-medium"
              >
                <Eye className="h-3 w-3 text-muted-foreground" />
                Xem ảnh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3.5 text-xs flex-1 flex flex-col justify-between">
            <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-border/60 bg-muted/20 p-2.5">
              <div>
                <span className="text-muted-foreground block text-[11px]">Trạng thái eKYC</span>
                <Badge
                  variant="outline"
                  className={`mt-0.5 text-[11px] ${statusBadgeClass(borrower.ekyc?.status, "ekyc")}`}
                >
                  {statusLabel(borrower.ekyc?.status ?? "NOT_STARTED")}
                </Badge>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Kiểm tra thực thể</span>
                <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-foreground">
                  {borrower.ekyc?.livenessResult == null ? (
                    <span className="text-muted-foreground font-normal">Chưa kiểm tra</span>
                  ) : borrower.ekyc.livenessResult ? (
                    <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Đạt
                    </span>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5" /> Không đạt
                    </span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Khớp khuôn mặt</span>
                <span className="text-base font-bold text-foreground">
                  {formatFaceMatch(borrower.ekyc?.faceMatchScore)}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="col-span-2">
                <dt className="text-muted-foreground text-[11px]">Loại giấy tờ:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.ekyc?.documentType
                    ? (documentTypeLabels[borrower.ekyc.documentType] ?? borrower.ekyc.documentType)
                    : "Căn cước công dân (CCCD)"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Số định danh (CCCD):</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.ekyc?.citizenIdMasked ? (
                    <CopyableId id={borrower.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono={true} />
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Số lần thực hiện:</dt>
                <dd className="text-foreground">{borrower.ekyc?.retryCount ?? 0} lần</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Thời điểm nộp hồ sơ:</dt>
                <dd className="text-foreground">
                  {borrower.ekyc?.submittedAt ? formatDate(borrower.ekyc.submittedAt) : "Chưa nộp"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-[11px]">Thời điểm phê duyệt:</dt>
                <dd className="text-foreground">
                  {borrower.ekyc?.approvedAt ? formatDate(borrower.ekyc.approvedAt) : "Chưa duyệt"}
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

      {/* 4. Hoạt động khoản vay (Loan Activity Section) */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="p-4 pb-3 border-b border-border/60">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <WalletCards className="h-4 w-4 text-primary" />
              <CardTitle className="text-sm font-semibold">
                Hoạt động khoản vay ({filteredLoans.length}/{recentLoans.length})
              </CardTitle>
            </div>

            {/* Quick status summary counts */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setLoanCategory("all")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  loanCategory === "all"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Tất cả ({recentLoans.length})
              </button>
              <button
                type="button"
                onClick={() => setLoanCategory("funding")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  loanCategory === "funding"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Đang gọi vốn ({counts.funding})
              </button>
              <button
                type="button"
                onClick={() => setLoanCategory("inRepayment")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  loanCategory === "inRepayment"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Đang trả nợ ({counts.inRepayment})
              </button>
              <button
                type="button"
                onClick={() => setLoanCategory("settled")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  loanCategory === "settled"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                Đã tất toán ({counts.settled})
              </button>
              {counts.cancelled > 0 && (
                <button
                  type="button"
                  onClick={() => setLoanCategory("cancelled")}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    loanCategory === "cancelled"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Đã hủy / từ chối ({counts.cancelled})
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
              value={loanSearch}
              onChange={(e) => setLoanSearch(e.target.value)}
              placeholder="Tìm theo mã khoản vay, mục đích..."
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>

          {/* Table */}
          {filteredLoans.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground italic">
              Không có khoản vay nào phù hợp với bộ lọc.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/80">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="border-b border-border bg-muted/40 font-semibold text-muted-foreground text-[11px] uppercase tracking-wide">
                  <tr>
                    <th className="py-2.5 px-3">Khoản vay</th>
                    <th className="py-2.5 px-3">Số tiền vay</th>
                    <th className="py-2.5 px-3">Dư nợ gốc</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái</th>
                    <th className="py-2.5 px-3">Ngày tạo / Mốc thời gian</th>
                    <th className="py-2.5 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredLoans.slice(0, 10).map((loan) => {
                    const isSettled = ["REPAID", "SETTLED", "CLOSED"].includes(loan.status);
                    const isFunding = ["FUNDING", "FUNDED", "DRAFT", "SUBMITTED", "APPROVED"].includes(loan.status);
                    const isCancelled = ["CANCELLED", "REJECTED"].includes(loan.status);

                    const outstandingDisplay = isSettled ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">0 đ (Đã tất toán)</span>
                    ) : isFunding ? (
                      <span className="text-muted-foreground italic">Chưa giải ngân</span>
                    ) : isCancelled ? (
                      <span className="text-muted-foreground">—</span>
                    ) : loan.outstandingPrincipal > 0 ? (
                      <span className="font-semibold text-foreground">{formatMoney(loan.outstandingPrincipal)}</span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">Chưa xác minh</span>
                    );

                    return (
                      <tr key={loan.id} className="transition-colors hover:bg-muted/30">
                        {/* Col 1: Khoản vay */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <CopyableId id={loan.id} label="mã khoản vay" prefixLength={10} suffixLength={5} />
                          {loan.purpose && (
                            <div className="text-[11px] text-muted-foreground truncate max-w-[190px]" title={loan.purpose}>
                              {loan.purpose}
                            </div>
                          )}
                        </td>

                        {/* Col 2: Số tiền vay */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-foreground">
                            {formatMoney(loan.amount)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Kỳ hạn: {loan.termMonths} tháng
                          </div>
                        </td>

                        {/* Col 3: Dư nợ gốc */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {outstandingDisplay}
                        </td>

                        {/* Col 4: Trạng thái */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={statusBadgeClass(loan.status, "status")}
                          >
                            {loanStatusLabel(loan.status)}
                          </Badge>
                        </td>

                        {/* Col 5: Mốc thời gian */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {loan.actualDisbursementDate ? (
                            <div>
                              <div className="text-foreground">{formatDate(loan.actualDisbursementDate)}</div>
                              <div className="text-[10px] text-muted-foreground">Ngày giải ngân</div>
                            </div>
                          ) : (
                            <div>
                              <div className="text-foreground">{formatDate(loan.createdAt)}</div>
                              <div className="text-[10px] text-muted-foreground">Ngày tạo hồ sơ</div>
                            </div>
                          )}
                        </td>

                        {/* Col 6: Thao tác */}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="group/btn h-7.5 gap-1.5 px-3 text-xs font-medium hover:bg-primary/10 hover:text-primary hover:border-primary/40 transition-all duration-150 shadow-2xs"
                          >
                            <Link href={`/loan-applications/${encodeURIComponent(loan.id)}`}>
                              Chi tiết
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

          {filteredLoans.length > 10 && (
            <div className="flex items-center justify-center pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenModal("loans")}
                className="h-8 text-xs font-medium gap-1.5"
              >
                <WalletCards className="h-3.5 w-3.5 text-primary" />
                Xem toàn bộ {borrower.recentLoans.length} khoản vay
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5. Phân tách thông tin kỹ thuật & Hệ thống (Collapsible Section) */}
      <details className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-xs">
        <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/30 transition-colors flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-primary" />
            <span>Thông tin kỹ thuật & Hệ thống liên kết (Core Banking, Fineract & Metadata)</span>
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
                <span className="text-muted-foreground block text-[11px]">Mã người dùng (User ID):</span>
                <CopyableId id={borrower.user.id} maxLength={50} label="User ID" />
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Vai trò chính:</span>
                <span className="font-medium text-foreground">{borrower.user.primaryRole}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Tất cả vai trò:</span>
                <span className="font-medium text-foreground">{borrower.user.roles.join(", ")}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Mã hồ sơ eKYC:</span>
                {borrower.ekyc?.id ? (
                  <CopyableId id={borrower.ekyc.id} maxLength={50} label="eKYC ID" />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Mã hồ sơ người vay:</span>
                {borrower.profile?.userId ? (
                  <CopyableId id={borrower.profile.userId} maxLength={50} label="Profile ID" />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Cập nhật bản ghi lần cuối:</span>
                <span className="text-foreground">{formatDate(borrower.user.updatedAt)}</span>
              </div>
            </div>
          </div>

          {/* Section B: Fineract Core Banking */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5" /> Đồng bộ Fineract Core Banking
            </h3>
            {borrower.fineract.client ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-lg border border-border/60 bg-card p-3 mb-3">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Fineract Client ID:</span>
                  <CopyableId id={borrower.fineract.client.clientId} maxLength={50} label="Client ID" />
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Số tài khoản Fineract:</span>
                  {borrower.fineract.client.accountNo ? (
                    <CopyableId id={borrower.fineract.client.accountNo} maxLength={50} label="Account No" />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Trạng thái Core:</span>
                  <span className="font-medium text-foreground">
                    {fineractStatusLabels[borrower.fineract.client.status] ?? borrower.fineract.client.status}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Đồng bộ lần cuối:</span>
                  <span className="text-foreground">{formatDate(borrower.fineract.client.lastSyncedAt)}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-3 text-muted-foreground italic mb-3">
                Chưa có thông tin khách hàng Core Banking (Fineract).
              </div>
            )}

            {/* Savings accounts list */}
            {borrower.fineract.savingsAccounts.length > 0 && (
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
                    {borrower.fineract.savingsAccounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-muted/20">
                        <td className="py-2 px-3 font-mono">
                          {acc.accountNo ? (
                            <CopyableId id={acc.accountNo} label="số tài khoản" maxLength={20} />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px]">
                          <CopyableId id={acc.fineractSavingsAccountId} label="savings ID" maxLength={20} />
                        </td>
                        <td className="py-2 px-3 text-foreground">{acc.bankName || acc.provider || "—"}</td>
                        <td className="py-2 px-3">{acc.currency || "VND"}</td>
                        <td className="py-2 px-3 text-center">
                          {acc.isDefault ? (
                            <span className="text-emerald-500 font-semibold">✓</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <Badge variant="outline" className={statusBadgeClass(acc.status)}>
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
      <RelatedWorkspace entity="customer" id={borrower.user.id} kind="borrower" />
    </div>
  );
}
