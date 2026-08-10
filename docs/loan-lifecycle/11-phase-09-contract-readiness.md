# Giai đoạn 9 — Chuẩn bị Hợp đồng (Contract Readiness)

## Mục tiêu
Đảm bảo các điều khoản vay là bất biến (immutable) và tất cả các bên liên quan đã sẵn sàng để ký kết một Hợp đồng vay (Loan Contract) có giá trị pháp lý thực thi.

## Điều kiện trước khi thực hiện, Dữ liệu và Quy tắc nghiệp vụ
Giai đoạn này yêu cầu hồ sơ vay đã được phê duyệt, thông tin định danh của Người vay đã được xác minh, bản ghi tĩnh của hồ sơ (snapshot), bảng kê chi tiết về lãi suất/kỳ hạn/lịch trả nợ (disclosure), trạng thái chữ ký số, và các phân bổ đầu tư liên quan từ Nhà đầu tư (nếu chính sách có yêu cầu). 

Hợp đồng phải tham chiếu trực tiếp đến các phiên bản bản ghi tĩnh (versions), tuyệt đối không được lấy dữ liệu trực tiếp từ các trường cấu hình trực tiếp (live fields) của Sản phẩm vay tại thời điểm hiện tại. Đặc biệt, hợp đồng không được phép âm thầm thay đổi bất kỳ điều khoản nào đã được phê duyệt trước đó.

## Trạng thái và Hệ thống chịu trách nhiệm
Tính sẵn sàng của hợp đồng được thiết kế như một trạng thái đọc độc lập (read state): `CONTRACT_PENDING`, `SIGNED` (Đã ký) hoặc `FAILED` (Thất bại). Đây là một đề xuất tạm thời (PROPOSED) cho đến khi mô hình trạng thái tổng thể được mở rộng chính thức. 

Dịch vụ cung cấp hợp đồng hoặc nền tảng P2P sẽ chịu trách nhiệm quản lý siêu dữ liệu chữ ký (signature metadata). Fineract là hệ thống chịu trách nhiệm quản lý Tài khoản tài chính. Blockchain có thể được dùng để lưu trữ mã băm (hash) của tài liệu hợp đồng.

## Các trường hợp lỗi, Cơ chế khôi phục và Trách nhiệm hệ thống
Nếu quá trình ký kết bị quá thời gian (timeout) hoặc bị từ chối, khoản vay sẽ quay trở lại trạng thái trước giải ngân (pre-disbursement); nếu người dùng bấm thử lại (retry), hệ thống sẽ tạo ra một yêu cầu ký mới nhưng vẫn phải giữ nguyên lịch sử của lần ký thất bại trước đó. 

Backend có trách nhiệm kiểm tra phiên bản hợp đồng và xác thực danh tính của người ký; Mobile có nhiệm vụ hiển thị các điều khoản (disclosure) và trạng thái của quá trình ký.

## Thông báo, Nhật ký kiểm toán, Bảo mật và Điều kiện nghiệm thu
- Gửi thông báo khi hợp đồng đã sẵn sàng, khi đã ký thành công hoặc khi ký thất bại.
- Lưu vết kiểm toán (audit) về mã băm của tài liệu, danh tính người ký, thời gian thực hiện và mã tham chiếu từ nhà cung cấp dịch vụ hợp đồng.
- **Điều kiện nghiệm thu:** Tuyệt đối không được phép tiến hành giải ngân nếu hợp đồng chưa thu thập đủ các chữ ký bắt buộc.

## Các vấn đề cần quyết định (Open Questions)
Thời điểm khởi tạo hợp đồng và thời điểm yêu cầu ký, danh sách các bên bắt buộc phải ký, lựa chọn nhà cung cấp dịch vụ chữ ký điện tử (e-sign provider), và thứ tự ưu tiên giữa việc phê duyệt/ký hợp đồng so với việc gọi vốn hiện vẫn đang là những Vấn đề cần quyết định.
