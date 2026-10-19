export type DetailModal = "account" | "credit" | "ekyc" | "loans" | "investments" | null;

export const documentTypeLabels: Record<string, string> = {
  NATIONAL_ID: "Căn cước công dân (CCCD)",
  CITIZEN_CARD: "Căn cước công dân",
  PASSPORT: "Hộ chiếu",
  DRIVING_LICENSE: "Giấy phép lái xe",
};

export const genderLabels: Record<string, string> = {
  MALE: "Nam",
  FEMALE: "Nữ",
  OTHER: "Khác",
};

export const fineractStatusLabels: Record<string, string> = {
  ACTIVE: "Đang hoạt động",
  SUBMITTED_AND_PENDING_APPROVAL: "Chờ phê duyệt",
  APPROVED: "Đã phê duyệt",
  CLOSED: "Đã đóng",
  PENDING: "Đang chờ duyệt",
  REJECTED: "Bị từ chối",
  WITHDRAWN_BY_CLIENT: "Đã rút yêu cầu",
  TRANSFER_IN_PROGRESS: "Đang chuyển",
  TRANSFER_ON_HOLD: "Tạm giữ",
  TRANSFER_REJECTED: "Từ chối chuyển",
  PREMATURE_CLOSURE: "Đóng trước hạn",
};

export const riskToleranceLabels: Record<string, string> = {
  CONSERVATIVE: "Thận trọng",
  MODERATE: "Cân bằng",
  AGGRESSIVE: "Tăng trưởng / Chấp nhận rủi ro",
  VERY_CONSERVATIVE: "Rất thận trọng",
  VERY_AGGRESSIVE: "Đầu cơ / Rủi ro cao",
};

export const investmentTierLabels: Record<string, string> = {
  STANDARD: "Cơ bản (Standard)",
  SILVER: "Bạc (Silver)",
  GOLD: "Vàng (Gold)",
  PLATINUM: "Bạch kim (Platinum)",
  DIAMOND: "Kim cương (Diamond)",
  VIP: "VIP",
};

export function customerStatusBadgeClass(
  value: string | null | undefined,
  kind: "status" | "ekyc" | "investment" = "status",
): string {
  if (kind === "ekyc") {
    if (value === "APPROVED") return "border-success/30 bg-success/10 text-success";
    if (value === "REJECTED" || value === "EXPIRED") return "border-destructive/30 bg-destructive/10 text-destructive";
    if (value && value !== "NOT_STARTED") return "border-warning/30 bg-warning/10 text-warning";
    return "border-border bg-muted text-muted-foreground";
  }
  if (kind === "investment") {
    if (value === "ACTIVE" || value === "CONFIRMED" || value === "COMPLETED" || value === "REPAID" || value === "SETTLED")
      return "border-success/30 bg-success/10 text-success";
    if (value === "PENDING" || value === "PROCESSING") return "border-warning/30 bg-warning/10 text-warning";
    if (value === "CANCELLED" || value === "FAILED") return "border-destructive/30 bg-destructive/10 text-destructive";
    if (value === "TRANSFERRED" || value === "REFUNDED" || value === "REFUND_PENDING")
      return "border-info/30 bg-info/10 text-info";
    return "border-border bg-muted text-muted-foreground";
  }
  if (value === "ACTIVE" || value === "COMPLETED" || value === "APPROVED")
    return "border-success/30 bg-success/10 text-success";
  if (
    value === "REJECTED" ||
    value === "CANCELLED" ||
    value === "FAILED" ||
    value === "DISABLED" ||
    value === "SUSPENDED" ||
    value === "LOCKED"
  )
    return "border-destructive/30 bg-destructive/10 text-destructive";
  if (value === "PENDING" || value === "SUBMITTED" || value === "IN_PROGRESS" || value === "PENDING_REGISTRATION")
    return "border-warning/30 bg-warning/10 text-warning";
  return "border-border bg-muted text-muted-foreground";
}
