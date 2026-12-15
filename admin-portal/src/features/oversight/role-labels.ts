const roles: Record<string, [string, string]> = {
  ADMIN: [
    "Quản trị viên",
    "Vai trò quản trị với bộ quyền được cấu hình và lưu theo vai trò. Các quyền quản trị thiết yếu được bảo vệ.",
  ],
  EMPLOYEE: [
    "Nhân viên",
    "Vai trò nghiệp vụ với bộ quyền được cấu hình và lưu theo vai trò. Các giới hạn nghiệp vụ và quyền chỉ dành cho Admin vẫn được áp dụng.",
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
    "Xem khách hàng, eKYC và nhân viên",
    "Xem khách hàng và eKYC; danh sách nhân viên còn yêu cầu vai trò ADMIN.",
  ],
  EKYC_CITIZEN_ID_READ: [
    "Xem đầy đủ căn cước",
    "Xem số căn cước và ảnh giấy tờ gốc. Cần có quyền xem hồ sơ eKYC.",
  ],
  EKYC_DECIDE: [
    "Duyệt hoặc từ chối eKYC",
    "Nhận và xử lý hồ sơ định danh. Cần có quyền xem hồ sơ eKYC.",
  ],
  LOAN_DECIDE: [
    "Duyệt hoặc từ chối khoản vay",
    "Xử lý từng hồ sơ vay. Cần có quyền xem dữ liệu tài chính. Duyệt theo lô và giải ngân có quyền riêng.",
  ],
  USER_UPDATE: [
    "Cập nhật tài khoản nhân viên",
    "Endpoint đổi role và trạng thái yêu cầu permission USER_UPDATE cùng role ADMIN.",
  ],
  USER_MANAGE: [
    "Quản trị vai trò và phân quyền",
    "Xem và cập nhật quyền của vai trò; yêu cầu ADMIN và kiểm tra thẩm quyền cấp quyền tại backend.",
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
