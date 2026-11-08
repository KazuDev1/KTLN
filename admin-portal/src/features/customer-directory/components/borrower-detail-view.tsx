"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Blocks,
  Coins,
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Layers,
  Search,
  Shield,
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
import type { BorrowerDetail } from "../types";
import { EkycImagesInline } from "./ekyc-images-inline";
import {
  type DetailModal,
  customerStatusBadgeClass as statusBadgeClass,
  documentTypeLabels,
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

type LoanBlockchainStatus = BorrowerDetail["recentLoans"][number]["blockchainStatus"];
const blockchainStatusLabels: Record<LoanBlockchainStatus, string> = {
  NOT_RECORDED: "Chưa ghi nhận",
  PENDING: "Đang chờ ghi nhận",
  CONFIRMED: "Đã ghi nhận",
  FAILED: "Ghi nhận thất bại",
  SKIPPED: "Đã bỏ qua ghi nhận",
};
const blockchainStatusClasses: Record<LoanBlockchainStatus, string> = {
  NOT_RECORDED: "border-border bg-muted text-muted-foreground",
  PENDING: "border-warning/30 bg-warning/10 text-warning",
  CONFIRMED: "border-success/30 bg-success/10 text-success",
  FAILED: "border-destructive/30 bg-destructive/10 text-destructive",
  SKIPPED: "border-border bg-muted text-muted-foreground",
};

const formatFaceMatch = (score: number | null | undefined) => {
  if (score == null) return "—";
  const percent = score <= 1 ? Math.round(score * 100) : Math.round(score);
  return `${percent}%`;
};

function CompactEmpty({ message }: { message: string }) {
  return <p className="rounded-[4px] border border-dashed border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">{message}</p>;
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
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-0.5 break-words text-base font-medium text-foreground">
        {children}
      </dd>
    </div>
  );
}

export function BorrowerDetailView({
  borrower,
  onOpenModal,
}: {
  borrower: BorrowerDetail;
  onOpenModal: (modal: DetailModal) => void;
}) {
  const [loanSearch, setLoanSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"personal" | "ekyc" | "credit" | "activity" | "loans" | "blockchain">("personal");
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

  // Resolved personal info
  const dateOfBirth = borrower.user.dateOfBirth || borrower.ekyc?.dateOfBirth;
  const rawGender = borrower.user.gender || borrower.ekyc?.gender;
  const genderLabel = rawGender ? (genderLabels[rawGender] ?? rawGender) : "Chưa cập nhật";
  const permanentAddress = borrower.ekyc?.permanentAddress || "Chưa cập nhật";
  const currentAddress = borrower.ekyc?.currentAddress || borrower.ekyc?.permanentAddress || "Chưa cập nhật";
  const nationalityCode = borrower.ekyc?.nationality?.trim();
  const nationality = !nationalityCode
    ? "Việt Nam"
    : nationalityCode.toUpperCase() === "VIETNAMESE"
      ? "Việt Nam"
      : nationalityCode;
  const ekycNationality = !nationalityCode
    ? "—"
    : nationalityCode.toUpperCase() === "VIETNAMESE"
      ? "Việt Nam"
      : nationalityCode;
  type ActivityEntry = { title: string; detail: string; at: string };
  const recentActivity: ActivityEntry[] = (
    [
    borrower.user.lastLoginAt
      ? { title: "Đăng nhập hệ thống", detail: "Lần đăng nhập gần nhất", at: borrower.user.lastLoginAt }
      : null,
    borrower.ekyc?.approvedAt
      ? { title: "Phê duyệt eKYC", detail: "Hồ sơ eKYC được phê duyệt", at: borrower.ekyc.approvedAt }
      : null,
    borrower.user.updatedAt
      ? { title: "Cập nhật hồ sơ", detail: "Thời điểm cập nhật thông tin tài khoản", at: borrower.user.updatedAt }
      : null,
    borrower.user.createdAt
      ? { title: "Tạo tài khoản", detail: "Tài khoản người vay được tạo", at: borrower.user.createdAt }
      : null,
    ] as Array<ActivityEntry | null>
  )
    .filter((activity): activity is ActivityEntry => activity !== null)
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 4);

  return (
    <div className="space-y-4">
      {/* 2. Tổng quan tài chính (4 KPI Cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Card 1: Tổng tiền vay lịch sử */}
        <div className="flex min-w-0 items-start gap-3 rounded-[6px] border border-border bg-card p-3.5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Landmark className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted-foreground">Tổng vốn vay lịch sử</div>
            <div className="mt-1 text-xl font-bold tracking-tight text-foreground truncate">{formatMoney(borrower.loanSummary.totalAmount)}</div>
            <div className="mt-1 text-[11px] text-muted-foreground truncate">{borrower.loanSummary.totalCount} khoản vay đã đăng ký (trừ khoản hủy)</div>
          </div>
        </div>

        {/* Card 2: Dư nợ hiện tại */}
        <div className="flex min-w-0 items-start gap-3 rounded-[6px] border border-border bg-card p-3.5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Coins className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted-foreground">Dư nợ hiện tại</div>
            <div className="mt-1 text-xl font-bold tracking-tight text-foreground truncate">
            {outstandingInfo.isVerified ? (
              outstandingInfo.display
            ) : (
              <span className="text-amber-600 dark:text-amber-400 font-semibold text-lg">
                {outstandingInfo.display}
              </span>
            )}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground truncate" title={outstandingInfo.subtext}>{outstandingInfo.subtext}</div>
          </div>
        </div>

        {/* Card 3: Khoản vay đang hoạt động */}
        <div className="flex min-w-0 items-start gap-3 rounded-[6px] border border-border bg-card p-3.5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><Layers className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted-foreground">Khoản vay đang hoạt động</div>
            <div className="mt-1 text-xl font-bold tracking-tight text-foreground truncate">{borrower.loanSummary.activeCount} khoản</div>
            <div className="mt-1 text-[11px] text-muted-foreground truncate">{counts.funding} đang gọi vốn · {counts.inRepayment} đang trả nợ</div>
          </div>
        </div>

        {/* Card 4: Hạn mức tín dụng */}
        <div className="flex min-w-0 items-start gap-3 rounded-[6px] border border-border bg-card p-3.5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10"><CreditCard className="h-5 w-5 text-primary" /></div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted-foreground">Hạn mức tín dụng</div>
            <div className="mt-1 text-xl font-bold tracking-tight text-foreground truncate">
            {borrower.credit.creditLimit ? (
              formatMoney(borrower.credit.creditLimit)
            ) : (
              <span className="text-muted-foreground text-sm font-normal">Chưa có hạn mức</span>
            )}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground truncate">{borrower.credit.rating
              ? `Xếp hạng ${creditRatingLabels[borrower.credit.rating] ?? borrower.credit.rating} · Tối đa/khoản`
              : "Chưa phân hạng tín dụng"}
            </div>
          </div>
        </div>
      </div>

      <nav aria-label="Mục chi tiết người vay" role="tablist" className="flex gap-2 overflow-x-auto rounded-[6px] border border-border bg-card px-3">
        <button role="tab" aria-selected={activeTab === "personal"} type="button" onClick={() => setActiveTab("personal")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "personal" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <User className="h-4 w-4" /> Thông tin cá nhân
          {activeTab === "personal" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "ekyc"} type="button" onClick={() => setActiveTab("ekyc")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "ekyc" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <UserCheck className="h-4 w-4" /> Kết quả xác thực từ hệ thống eKYC
          {activeTab === "ekyc" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "credit"} type="button" onClick={() => setActiveTab("credit")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "credit" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <Shield className="h-4 w-4" /> Hồ sơ tín dụng & Khả năng vay
          {activeTab === "credit" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "activity"} type="button" onClick={() => setActiveTab("activity")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "activity" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <Clock className="h-4 w-4" /> Hoạt động gần đây
          {activeTab === "activity" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "loans"} type="button" onClick={() => setActiveTab("loans")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "loans" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <WalletCards className="h-4 w-4" /> Khoản vay
          {activeTab === "loans" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
        <button role="tab" aria-selected={activeTab === "blockchain"} type="button" onClick={() => setActiveTab("blockchain")} className={`relative flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-base font-semibold transition-colors ${activeTab === "blockchain" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          <Blocks className="h-4 w-4" /> Lịch sử Blockchain
          {activeTab === "blockchain" ? <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[3px] bg-primary" /> : null}
        </button>
      </nav>

      <div className="space-y-4">
        {activeTab === "personal" ? (
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-primary" />
                <CardTitle className="text-base font-semibold">
                  Thông tin cá nhân
                </CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-sm flex-1">
            <dl className="grid grid-cols-1 gap-x-3 gap-y-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <DetailField label="Mã người dùng">
                <CopyableId id={borrower.user.id} label="mã người dùng" prefixLength={10} suffixLength={6} maxLength={20} className="text-base" />
              </DetailField>
              <DetailField label="Họ và tên">
                <span className="block truncate" title={borrower.user.fullName}>
                  {borrower.user.fullName}
                </span>
              </DetailField>
              <DetailField label="Số điện thoại">
                <span className="select-all">{borrower.user.phoneNumber || "—"}</span>
              </DetailField>
              <DetailField label="Email">
                <span className="select-all">{borrower.user.email || "—"}</span>
              </DetailField>
              <DetailField label="Ngày sinh">
                {dateOfBirth ? formatDate(dateOfBirth) : "—"}
              </DetailField>
              <DetailField label="Giới tính">{genderLabel}</DetailField>
              <DetailField label="Quốc tịch">{nationality}</DetailField>
              <DetailField label="Vai trò">
                {statusLabel(borrower.user.primaryRole)}
              </DetailField>
              <DetailField label="Số định danh (CCCD)">
                {borrower.ekyc?.citizenIdMasked ? (
                    <CopyableId id={borrower.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono={true} />
                  ) : (
                    "—"
                  )}
              </DetailField>
              <DetailField label="Ngày tham gia">
                {formatDate(borrower.user.createdAt)}
              </DetailField>
              <DetailField label="Đăng nhập cuối">
                {formatDate(borrower.user.lastLoginAt)}
              </DetailField>
              <DetailField label="Cập nhật tài khoản">
                {formatDate(borrower.user.updatedAt)}
              </DetailField>
              <DetailField label="Tạo hồ sơ người vay">
                {formatDate(borrower.profile?.createdAt)}
              </DetailField>
              <DetailField label="Cập nhật hồ sơ người vay">
                {formatDate(borrower.profile?.updatedAt)}
              </DetailField>
              <DetailField label="Địa chỉ thường trú" className="sm:col-span-2 lg:col-span-3">
                <span className="block truncate" title={permanentAddress}>{permanentAddress}</span>
              </DetailField>
              <DetailField label="Địa chỉ hiện tại" className="sm:col-span-2 lg:col-span-3">
                <span className="block truncate" title={currentAddress}>{currentAddress}</span>
              </DetailField>
            </dl>

          </CardContent>
        </Card>
        ) : null}

        {activeTab === "credit" ? (
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" />
              <CardTitle className="text-base font-semibold">
                Hồ sơ tín dụng & Khả năng vay
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3.5 text-sm flex-1">
            <dl className="grid grid-cols-1 gap-x-3 gap-y-2.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Điểm tín dụng</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {borrower.credit.score ?? "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Xếp hạng</dt>
                <dd className="mt-0.5 truncate font-semibold text-primary" title={borrower.credit.rating ?? ""}>
                  {borrower.credit.rating ? creditRatingLabels[borrower.credit.rating] ?? borrower.credit.rating : "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Nhóm nợ</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {borrower.credit.debtGroup ? `Nhóm ${borrower.credit.debtGroup}` : "Nhóm 1"}
                </dd>
              </div>
            </dl>

            <dl className="grid grid-cols-1 gap-x-3 gap-y-2.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Hạn mức tối đa/khoản:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.credit.creditLimit ? formatMoney(borrower.credit.creditLimit) : "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Thu nhập khai báo:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.profile?.monthlyIncome ? formatMoney(borrower.profile.monthlyIncome) : "Chưa khai báo"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Nơi làm việc:</dt>
                <dd className="text-foreground truncate" title={borrower.profile?.employerName ?? ""}>
                  {borrower.profile?.employerName || "Chưa cập nhật"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Tình trạng việc làm:</dt>
                <dd className="text-foreground">
                  {borrower.profile?.employmentStatus
                    ? employmentStatusLabels[borrower.profile.employmentStatus] ?? borrower.profile.employmentStatus
                    : "Chưa cập nhật"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Trạng thái phân hạng:</dt>
                <dd className="text-foreground">
                  {borrower.credit.rating
                    ? `${debtGroupLabels[borrower.credit.debtGroup ?? 1] ?? "Nhóm 1"} · ${creditRatingLabels[borrower.credit.rating] ?? borrower.credit.rating}`
                    : "Chưa có phân hạng"}
                </dd>
              </div>
            </dl>

            <div className="rounded-md border border-border/60 bg-muted/20 p-2 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Khả năng vay: </span>
              {borrower.capacity ? (
                <span>Hạn mức còn lại: {formatMoney(borrower.capacity.availableBorrowingLimit)}</span>
              ) : (
                <span>Chưa xác minh từ hệ thống lõi. Directory API không kích hoạt ghi nhận đối soát để tránh phát sinh dữ liệu thừa.</span>
              )}
            </div>

            <div className="pt-2 border-t border-border/50 text-sm text-muted-foreground flex items-center justify-between">
              <span>Cập nhật điểm gần nhất:</span>
              <span className="font-medium text-foreground">
                {borrower.credit.updatedAt ? formatDate(borrower.credit.updatedAt) : "Chưa cập nhật"}
              </span>
            </div>
          </CardContent>
        </Card>
        ) : null}

        {activeTab === "ekyc" ? (
        <Card className="border-border/80 shadow-xs flex flex-col justify-between">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary" />
              <CardTitle className="text-base font-semibold">
                Kết quả xác thực từ hệ thống eKYC
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-4 text-sm flex-1 flex flex-col justify-start">
            <dl className="grid grid-cols-1 gap-x-3 gap-y-2.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Trạng thái eKYC</dt>
                <dd className="mt-0.5">
                  <Badge
                    variant="outline"
                    className={`text-sm ${statusBadgeClass(borrower.ekyc?.status, "ekyc")}`}
                  >
                    {statusLabel(borrower.ekyc?.status ?? "NOT_STARTED")}
                  </Badge>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Kiểm tra thực thể</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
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
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Khớp khuôn mặt</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {formatFaceMatch(borrower.ekyc?.faceMatchScore)}
                </dd>
              </div>
            </dl>

            <dl className="grid grid-cols-1 gap-x-3 gap-y-2.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Loại giấy tờ:</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.ekyc?.documentType
                    ? (documentTypeLabels[borrower.ekyc.documentType] ?? borrower.ekyc.documentType)
                    : "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Số định danh (CCCD):</dt>
                <dd className="font-semibold text-foreground">
                  {borrower.ekyc?.citizenIdMasked ? (
                    <CopyableId id={borrower.ekyc.citizenIdMasked} label="số CCCD" maxLength={20} mono={true} />
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Số lần thực hiện:</dt>
                <dd className="text-foreground">{borrower.ekyc?.retryCount ?? 0} lần</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground text-sm">Thời điểm nộp hồ sơ:</dt>
                <dd className="text-foreground">
                  {borrower.ekyc?.submittedAt ? formatDate(borrower.ekyc.submittedAt) : "Chưa nộp"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">Thời điểm phê duyệt:</dt>
                <dd className="text-foreground">
                  {borrower.ekyc?.approvedAt ? formatDate(borrower.ekyc.approvedAt) : "Chưa duyệt"}
                </dd>
              </div>
            </dl>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <h3 className="text-base font-semibold text-foreground">Thông tin bổ sung</h3>
              </div>
              <dl className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                <DetailField label="Mã eKYC">
                  {borrower.ekyc?.id ? <CopyableId id={borrower.ekyc.id} label="mã eKYC" maxLength={28} /> : "—"}
                </DetailField>
                <DetailField label="Họ và tên eKYC">{borrower.ekyc?.fullName || "—"}</DetailField>
                <DetailField label="Ngày sinh eKYC">
                  {borrower.ekyc?.dateOfBirth ? formatDate(borrower.ekyc.dateOfBirth) : "—"}
                </DetailField>
                <DetailField label="Giới tính eKYC">
                  {borrower.ekyc?.gender
                    ? genderLabels[borrower.ekyc.gender] ?? borrower.ekyc.gender
                    : "—"}
                </DetailField>
                <DetailField label="Quốc tịch eKYC">{ekycNationality}</DetailField>
                <DetailField label="Địa chỉ thường trú eKYC">{borrower.ekyc?.permanentAddress || "—"}</DetailField>
                <DetailField label="Địa chỉ hiện tại eKYC">{borrower.ekyc?.currentAddress || "—"}</DetailField>
                <DetailField label="Thời điểm xem xét">
                  {borrower.ekyc?.reviewedAt ? formatDate(borrower.ekyc.reviewedAt) : "—"}
                </DetailField>
                <DetailField label="Thời điểm hết hạn">
                  {borrower.ekyc?.expiredAt ? formatDate(borrower.ekyc.expiredAt) : "—"}
                </DetailField>
                <DetailField label="Thời điểm tạo eKYC">
                  {borrower.ekyc?.createdAt ? formatDate(borrower.ekyc.createdAt) : "—"}
                </DetailField>
                <DetailField label="Thời điểm cập nhật eKYC">
                  {borrower.ekyc?.updatedAt ? formatDate(borrower.ekyc.updatedAt) : "—"}
                </DetailField>
              </dl>
            </div>

            <EkycImagesInline ekyc={borrower.ekyc} />
          </CardContent>
        </Card>
        ) : null}

        {activeTab === "activity" ? (
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="border-b border-border/60 px-4 py-3">
            <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /><CardTitle className="text-base font-semibold">Hoạt động gần đây</CardTitle></div>
          </CardHeader>
          <CardContent className="p-4">
            {recentActivity.length ? (
              <ol className="space-y-3">
                {recentActivity.map((activity, index) => (
                  <li className="flex gap-3" key={`${activity.title}-${activity.at}`}>
                    <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${index === 0 ? "bg-primary" : "bg-slate-400"}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <p className="text-base font-semibold text-foreground">{activity.title}</p>
                        <time className="text-sm text-muted-foreground">{formatDate(activity.at)}</time>
                      </div>
                      <p className="text-sm text-muted-foreground">{activity.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : <CompactEmpty message="Chưa có hoạt động để hiển thị." />}
          </CardContent>
        </Card>
        ) : null}
      </div>

      {/* 4. Hoạt động khoản vay (Loan Activity Section) */}
      {activeTab === "loans" ? (
        <>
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
        </>
      ) : null}

      {activeTab === "blockchain" ? (
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="p-4 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <Blocks className="h-4 w-4 text-primary" />
              <CardTitle className="text-sm font-semibold">Lịch sử Blockchain</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              Bằng chứng ghi nhận theo tối đa 20 khoản vay gần nhất. Trạng thái được lưu tại PERA, chưa phải kết quả đối chiếu trực tiếp với ledger.
            </p>
            {recentLoans.length === 0 ? (
              <CompactEmpty message="Chưa có khoản vay để hiển thị lịch sử Blockchain." />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border/80">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Khoản vay</th>
                      <th className="px-3 py-2.5">Trạng thái ghi nhận</th>
                      <th className="px-3 py-2.5">Mã sự kiện</th>
                      <th className="px-3 py-2.5">Mã giao dịch</th>
                      <th className="px-3 py-2.5">Block</th>
                      <th className="px-3 py-2.5">Thời điểm ghi nhận</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {recentLoans.map((loan) => (
                      <tr className="transition-colors hover:bg-muted/30" key={loan.id}>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <CopyableId id={loan.id} label="mã khoản vay" prefixLength={10} suffixLength={5} />
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <Badge variant="outline" className={blockchainStatusClasses[loan.blockchainStatus]}>
                            {blockchainStatusLabels[loan.blockchainStatus]}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {loan.blockchainEventId ? (
                            <CopyableId id={loan.blockchainEventId} label="mã sự kiện Blockchain" prefixLength={10} suffixLength={6} maxLength={20} />
                          ) : "—"}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {loan.blockchainTxId ? (
                            <CopyableId id={loan.blockchainTxId} label="mã giao dịch Blockchain" prefixLength={10} suffixLength={6} maxLength={20} />
                          ) : "—"}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{loan.blockchainBlockNumber ?? "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {loan.blockchainRecordedAt ? formatDate(loan.blockchainRecordedAt) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

    </div>
  );
}
