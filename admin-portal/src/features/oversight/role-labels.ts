const roles: Record<string, [string, string]> = {
  ADMIN: [
    "Quản trị viên",
    "Vai trò quản trị nhân viên, được cấp ma trận quyền cố định và các endpoint có guard ADMIN.",
  ],
  EMPLOYEE: [
    "Nhân viên",
    "Vai trò nghiệp vụ nhân viên, được cấp ma trận quyền cố định và một số endpoint kiểm tra trực tiếp role.",
  ],
  BORROWER: ["Người vay", "Người dùng ứng dụng di động gửi hồ sơ vay vốn."],
  INVESTOR: [
    "Nhà đầu tư",
    "Người dùng ứng dụng di động góp vốn cho các khoản vay.",
  ],
  LENDER: [
    "Bên cho vay",
    "Vai trò bên cho vay được giữ lại để xác định phạm vi hợp đồng theo cơ chế cũ.",
  ],
};
const permissions: Record<string, [string, string]> = {
  SUPPORT_MANAGE: [
    "Quản lý hỗ trợ",
    "Quản lý hồ sơ hỗ trợ, không thực hiện giao dịch tài chính.",
  ],
  USER_CREATE: [
    "Tạo tài khoản nhân viên",
    "Endpoint yêu cầu permission USER_CREATE cùng role ADMIN.",
  ],
  USER_READ: [
    "Xem tài khoản nhân viên",
    "Endpoint yêu cầu permission USER_READ cùng role ADMIN.",
  ],
  USER_UPDATE: [
    "Cập nhật tài khoản nhân viên",
    "Endpoint đổi role và trạng thái yêu cầu permission USER_UPDATE cùng role ADMIN.",
  ],
  USER_MANAGE: [
    "Xem danh mục vai trò",
    "Danh mục role cố định; cập nhật tài khoản vẫn cần role ADMIN.",
  ],
  FINANCIAL_DATA_READ: [
    "Xem dữ liệu tài chính",
    "Đọc dữ liệu tài chính, phân tích và báo cáo có permission guard.",
  ],
  SYSTEM_CONFIG_MANAGE: [
    "Quản lý cấu hình hệ thống",
    "Quản lý cấu hình, lưu trữ và phân tích được bảo vệ bằng permission guard.",
  ],
  DISBURSEMENT_APPROVE: [
    "Phê duyệt giải ngân",
    "Phê duyệt giải ngân khoản vay thủ công.",
  ],
  DISBURSEMENT_RETRY: [
    "Thử lại giải ngân",
    "Thử lại các giao dịch giải ngân thất bại.",
  ],
  FINANCIAL_ORCHESTRATION: [
    "Điều phối tài chính",
    "Quyền điều phối tài chính được cấp theo vai trò nhân viên.",
  ],
  FUNDING_RETRY: [
    "Thử lại xử lý gọi vốn",
    "Quyền thử lại xử lý gọi vốn được cấp theo vai trò nhân viên.",
  ],
  FUNDING_REFUND_RETRY: [
    "Thử lại hoàn tiền gọi vốn",
    "Thử lại các đợt hoàn tiền gọi vốn thất bại.",
  ],
  INVESTMENT_REFUND: [
    "Hoàn tiền đầu tư",
    "Quyền hoàn tiền đầu tư được cấp theo vai trò nhân viên.",
  ],
  INVESTOR_RETURN_RECONCILE: [
    "Đối soát chi trả nhà đầu tư",
    "Quyền đối soát chi trả nhà đầu tư được cấp theo vai trò nhân viên.",
  ],
};

export function roleLabel(code: string, locale: string) {
  return locale === "vi" ? (roles[code]?.[0] ?? code) : code;
}
export function roleDescription(
  code: string,
  fallback: string,
  locale: string,
) {
  return locale === "vi" ? (roles[code]?.[1] ?? fallback) : fallback;
}
export function permissionLabel(code: string, locale: string) {
  return locale === "vi" ? (permissions[code]?.[0] ?? code) : code;
}
export function permissionDescription(
  code: string,
  fallback: string,
  locale: string,
) {
  return locale === "vi" ? (permissions[code]?.[1] ?? fallback) : fallback;
}
