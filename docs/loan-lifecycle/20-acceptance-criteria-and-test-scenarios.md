# Điều kiện nghiệm thu và Kịch bản kiểm thử (Acceptance Criteria and Test Scenarios)

| Mã ID | Tình huống đầu vào (Given) | Hành động (When) | Kết quả mong đợi (Then) |
|---|---|---|---|
| `AC-001` | Người vay đủ điều kiện | Mở luồng đăng ký vay | Hiển thị danh sách các sản phẩm vay phù hợp |
| `AC-002` | Người vay chưa được duyệt eKYC | Bắt đầu hoặc nộp hồ sơ vay | Bị hệ thống chặn lại |
| `AC-003` | Người vay chưa cài đặt mã PIN | Bắt đầu hoặc nộp hồ sơ vay | Bị hệ thống chặn lại |
| `AC-004` | Người vay thuộc Nhóm nợ 3 trở lên | Bắt đầu hoặc nộp hồ sơ vay | Bị hệ thống chặn lại |
| `AC-005` | P2P Credit Score 403–454 (hạn mức 0) | Bắt đầu hoặc nộp hồ sơ vay | Bị hệ thống chặn lại |
| `AC-006` | Sản phẩm vay không hoạt động/không hợp lệ | Xem trước hoặc nộp hồ sơ | Bị hệ thống từ chối |
| `AC-007` | Số tiền hoặc kỳ hạn vượt quá giới hạn | Xem trước hoặc nộp hồ sơ | Báo lỗi thông tin trường dữ liệu |
| `AC-008` | Bản nháp hợp lệ | Yêu cầu xem trước lịch trả nợ | Hiển thị bản dự kiến lịch trả nợ |
| `AC-009` | Hồ sơ đã có báo giá và các điều khoản | Sản phẩm vay bị cấu hình lại sau đó | Bản ghi tĩnh (snapshot) của hồ sơ đã nộp không bị thay đổi |
| `AC-010` | Báo giá hợp lệ và đã được xác nhận | Bấm Nộp hồ sơ (Submit) | Tạo ra một Khoản vay duy nhất và một nhiệm vụ gửi cho AI |
| `AC-011` | Cùng một khóa idempotency | Bấm thử lại (retry) thao tác nộp hồ sơ | Chỉ trả về kết quả của Khoản vay gốc, không tạo trùng lặp |
| `AC-012` | Dịch vụ AI trả về kết quả hợp lệ | Quá trình chấm điểm hoàn tất | Kết quả AI được lưu lại và hồ sơ chuyển sang bước thẩm định |
| `AC-013` | Dịch vụ AI quá hạn kết nối (timeout) | Trong quá trình chấm điểm | Khoản vay được giữ lại ở trạng thái chờ/thử lại (`pending`/`retry`) |
| `AC-014` | Khoản vay chưa đủ vốn | Nhà đầu tư góp vốn | Trạng thái `FUNDING`, hiển thị số tiền còn thiếu |
| `AC-015` | Khoản vay được góp đúng phần vốn còn thiếu cuối cùng | Nhà đầu tư góp vốn | Chuyển trạng thái sang `FUNDED` (Đã đủ vốn) |
| `AC-016` | Khoản vay đã có nhà đầu tư "đặt chỗ" tiền | Khoản vay bị từ chối | Tiền đặt chỗ của nhà đầu tư tự động được giải phóng |
| `AC-017` | Người thẩm định có quyền hợp lệ | Thực hiện phê duyệt | Hồ sơ chuyển trạng thái và được lưu vết kiểm toán |
| `AC-018` | Fineract báo lỗi tạo tài khoản hoặc giải ngân | Hệ thống thực thi lệnh | Tuyệt đối không chuyển trạng thái khoản vay thành ảo (`false ACTIVE`) |
| `AC-019` | Fineract xác nhận đã giải ngân thành công | Hệ thống đồng bộ | Trạng thái chuyển thành `ACTIVE`, cập nhật dữ liệu mô hình đọc (read model) |
| `AC-020` | Lưu vết Blockchain bị lỗi sau khi đã giải ngân | Hệ thống ghi kiểm toán | Kết quả tài chính vẫn giữ nguyên; sự kiện kiểm toán sẽ được thử ghi lại sau |
