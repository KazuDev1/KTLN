import { semanticBadgeClass } from "@/lib/status-badge";

export type DetailModal = "account" | "ekyc" | "loans" | "investments" | null;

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
    if (value === "APPROVED") return semanticBadgeClass(value, "success");
    if (value === "REJECTED" || value === "EXPIRED") return semanticBadgeClass(value, "danger");
    if (value && value !== "NOT_STARTED") return semanticBadgeClass(value, "warning");
    return semanticBadgeClass(value, "neutral");
  }
  if (kind === "investment") {
    if (["ACTIVE", "CONFIRMED", "COMPLETED", "REPAID", "SETTLED"].includes(value ?? "")) {
      return semanticBadgeClass(value, "success");
    }
    if (value === "PENDING" || value === "PROCESSING") {
      return semanticBadgeClass(value, "warning");
    }
    if (value === "CANCELLED" || value === "FAILED") {
      return semanticBadgeClass(value, "danger");
    }
    if (["TRANSFERRED", "REFUNDED", "REFUND_PENDING"].includes(value ?? "")) {
      return semanticBadgeClass(value, "info");
    }
    return semanticBadgeClass(value, "neutral");
  }
  return semanticBadgeClass(value);
}
