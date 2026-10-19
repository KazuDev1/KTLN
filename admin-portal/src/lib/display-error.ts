/** Translate errors at the UI boundary without changing transport error codes. */
export function displayError(message: string): string {
  if (/[À-ỹ]/.test(message)) return message;
  if (/401|unauthori[sz]ed|session|token.*expired/i.test(message)) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (/403|forbidden|permission|access denied/i.test(message)) return "Bạn không có quyền thực hiện thao tác này.";
  if (/conflict|409|version|stale/i.test(message)) return "Dữ liệu đã thay đổi. Tải lại hồ sơ trước khi tiếp tục.";
  if (/network|fetch|connect|timeout/i.test(message)) return "Không thể kết nối máy chủ. Vui lòng thử lại.";
  if (/reconcil|conflicting.*amount/i.test(message)) return "Dữ liệu giao dịch cần được đối soát trước khi tiếp tục.";
  if (/not found|404/i.test(message)) return "Không tìm thấy dữ liệu yêu cầu.";
  if (/invalid|validation|required|400/i.test(message)) return "Dữ liệu chưa hợp lệ. Kiểm tra thông tin đã nhập.";
  return "Không thể hoàn tất thao tác. Vui lòng thử lại hoặc kiểm tra nhật ký đối soát.";
}
