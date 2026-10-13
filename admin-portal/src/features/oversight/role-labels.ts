const roles: Record<string, [string, string]> = {
  ADMIN: ["Quản trị viên", "Quản trị toàn bộ nền tảng: tài khoản nhân viên, cấu hình hệ thống, dữ liệu tài chính và xét duyệt hồ sơ."],
  EMPLOYEE: ["Nhân viên", "Tra cứu khách hàng, xét duyệt khoản vay và eKYC, xem dữ liệu tài chính và thử lại hoàn tiền gọi vốn."],
  BORROWER: ["Người vay", "Người dùng ứng dụng di động gửi hồ sơ vay vốn."],
  INVESTOR: ["Nhà đầu tư", "Người dùng ứng dụng di động góp vốn cho các khoản vay."],
  LENDER: ["Bên cho vay", "Vai trò bên cho vay được giữ lại để xác định phạm vi hợp đồng theo cơ chế cũ."],
};
const permissions: Record<string, [string, string]> = {
  SUPPORT_MANAGE: ["Quản lý hỗ trợ", "Quản lý hồ sơ hỗ trợ, không thực hiện giao dịch tài chính."],
  USER_CREATE: ["Tạo tài khoản nhân viên", "Tạo mới tài khoản nhân viên."],
  USER_READ: ["Xem tài khoản nhân viên", "Tra cứu tài khoản nhân viên."],
  USER_UPDATE: ["Chỉnh sửa tài khoản nhân viên", "Cập nhật thông tin tài khoản nhân viên."],
  USER_MANAGE: ["Quản lý vai trò và tài khoản", "Quản lý vai trò và trạng thái tài khoản nhân viên."],
  FINANCIAL_DATA_READ: ["Xem dữ liệu tài chính", "Xem dữ liệu tài chính từ Fineract."],
  SYSTEM_CONFIG_MANAGE: ["Quản lý cấu hình hệ thống", "Quản lý kho lưu trữ và cấu hình kiểm toán hệ thống."],
  DISBURSEMENT_APPROVE: ["Phê duyệt giải ngân", "Phê duyệt giải ngân khoản vay thủ công."],
  DISBURSEMENT_RETRY: ["Thử lại giải ngân", "Thử lại các giao dịch giải ngân thất bại."],
  FINANCIAL_ORCHESTRATION: ["Điều phối tài chính", "Quyền điều phối tài chính được cấp theo vai trò nhân viên."],
  FUNDING_RETRY: ["Thử lại xử lý gọi vốn", "Quyền thử lại xử lý gọi vốn được cấp theo vai trò nhân viên."],
  FUNDING_REFUND_RETRY: ["Thử lại hoàn tiền gọi vốn", "Thử lại các đợt hoàn tiền gọi vốn thất bại."],
  INVESTMENT_REFUND: ["Hoàn tiền đầu tư", "Quyền hoàn tiền đầu tư được cấp theo vai trò nhân viên."],
  INVESTOR_RETURN_RECONCILE: ["Đối soát chi trả nhà đầu tư", "Quyền đối soát chi trả nhà đầu tư được cấp theo vai trò nhân viên."],
};

export function roleLabel(code: string, locale: string) {
  return locale === "vi" ? roles[code]?.[0] ?? code : code;
}
export function roleDescription(code: string, fallback: string, locale: string) {
  return locale === "vi" ? roles[code]?.[1] ?? fallback : fallback;
}
export function permissionLabel(code: string, locale: string) {
  return locale === "vi" ? permissions[code]?.[0] ?? code : code;
}
export function permissionDescription(code: string, fallback: string, locale: string) {
  return locale === "vi" ? permissions[code]?.[1] ?? fallback : fallback;
}
